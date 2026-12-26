// Deterministic seekable playback for AI review, scrubbing and movie export.
// Uses the same compiled scene and timing code as the interactive player.
async function createTimeline(input=project,options={}){
  const p=prepareProject(input)
  const saved=Object.fromEntries(['actions','captions','useNotes','missing','narration','mediaMode','hold','clickDelay']
    .filter(k=>Object.hasOwn(p.playback||{},k)).map(k=>[k,p.playback[k]]))
  options={...saved,...options}
  const mediaMode=options.mediaMode??'auto',missing=options.missing??'initial'
  if(!['auto','all','poster'].includes(mediaMode))throw Error('媒体模式须为 auto、all 或 poster')
  if(!['initial','final'].includes(missing))throw Error('未录制的交互须选择 initial 或 final')
  for(const v of [options.hold,options.clickDelay])if(v!=null&&(!Number.isFinite(v)||v<0||v>600000))throw Error('停留时间与单击间隔须为 0 至 600000 毫秒')
  const actions=recordingActions(p,options.actions)
  await prepareFonts(p)
  enforceDelivery(p,'video',options)
  const width=Math.round(clamp(options.width||1280,160,3840))
  const canvas=canvasOf(width,width*H/W)
  const hold=options.hold??1700,clickDelay=options.clickDelay??600
  const scenes=[],tracks=[],warnings=[],modelCache=new Map()
  let duration=0,hasMedia=false,manual=0,disposed=false,chapters,subtitles
  function check(t){
    if(disposed)throw Error('时间轴已释放')
    if(!Number.isFinite(t))throw Error('时间必须是毫秒数')
    if(options.signal?.aborted)throw Error('已取消视频导出')
    return clamp(t,0,duration)
  }
  try{
    for(let i=0;i<p.slides.length;i++){
      check(0)
      const s=p.slides[i],page=pageAt(p,i)
      const [images,media]=await readyScene(page,mediaMode)
      images.players=new Map()
      const transition=i&&s.transition&&s.transition!=='none'?(s.duration||700):0
      const clips=media.map(m=>({...m,start:duration+transition+m.delay}))
      tracks.push(...clips)
      walk(page.layers,l=>{
        if(l.type==='media')hasMedia=true
        if(l.type==='webview')warnings.push({code:'WEB_POSTER',index:i,objectId:l.id,message:'第 '+(i+1)+' 页的网页仅显示封面。'})
      })
      const events=actions.get(s.id)
      const timing=recordedTiming(page,media,events,{missing,clickDelay,hold:s.advance??hold},warnings,i)
      const end=duration+transition+timing.length
      for(const clip of clips)clip.duration=clamp(end-clip.start,0,clip.duration)
      const state={page,images,media,index:i,start:duration,end,transition,kind:s.transition,direction:directionOf(s),
        ...timing,events,elapsed:transition+timing.active}
      if(transition&&s.transition==='morph')state.turns=await openTurns(scenes.at(-1)?.page,page,modelCache)
      state.frameLayers=recordedLayers(state,timing.length)
      scenes.push(state)
      manual+=timing.steps
      duration=end
    }
    if(options.narration!=null){
      const track=await narrationTrack(options.narration)
      tracks.push(track)
      const last=scenes.at(-1)
      const limit=track.start+track.duration
      if(duration<limit){
        warnings.push({code:'NARRATION_HOLD',index:last.index,message:'旁白超出原时长，片尾定格 '+(limit-duration)+' 毫秒。'})
        duration=last.end=limit
      }
    }
    chapters=scenes.map(({index,start,end,transition,elapsed,offsets,events})=>({index,slideId:p.slides[index].id,
      title:p.slides[index].title||('第 '+(index+1)+' 页'),start,end,transition,elapsed,offsets:[...offsets],actions:events.map(e=>({...e}))}))
    subtitles=captionCues(p,chapters,options)
    check(0)
  }catch(e){dispose();throw e}
  let last=-1,prior
  function draw(ms){
    const time=check(ms)
    const next=scenes.find(s=>time<s.end)||scenes.at(-1)
    const local=time-next.start
    const elapsed=clamp(local-next.transition,0,next.length)
    const layers=recordedLayers(next,elapsed)
    if(local<next.transition){
      const prev=scenes[next.index-1]
      if(next.kind!=='morph'&&last!==prev.index){
        prior=paintPage(canvasOf(canvas.width,canvas.height),{...prev.page,layers:prev.frameLayers},prev.images)
        last=prev.index
      }
      blendPages(canvas.getContext('2d'),next,{...prev,frame:prior},layers,local/next.transition,next.kind)
    }else paintPage(canvas,{...next.page,layers},next.images)
    return canvas
  }
  async function seek(ms){
    const t=check(ms)
    const scene=scenes.find(s=>t<s.end)||scenes.at(-1)
    if(t-scene.start<scene.transition&&scene.index>0){
      const prev=scenes[scene.index-1]
      await sampleVideo(prev,prev.length)
    }
    await sampleVideo(scene,Math.min(scene.length,t-scene.start-scene.transition))
    for(const clip of tracks)clip.attached=false
    return draw(ms)
  }
  function pause(){
    for(const {el} of tracks) if(!el.paused) el.pause()
  }
  function playAt(ms,audible=true){
    ms=check(ms)
    for(const clip of tracks){
      const {el,start,duration,video,layer}=clip
      const t=ms-start
      if(t<0||t>=duration||!audible&&!video){
        if(!el.paused)el.pause()
        if(t<0)clip.attached=false
        continue
      }
      if(video&&!clip.attached){
        const current=scenes.find(s=>s.media.some(m=>m.el===el))
        current.images.players.set(layer.id,el)
        clip.attached=true
      }
      el.muted=!audible
      if(Math.abs(el.currentTime-t/1000)>.2||el.paused&&!el.seeking) el.currentTime=t/1000
      if(el.paused&&!el.ended)el.play().catch(()=>{})
    }
    return draw(ms)
  }
  function dispose(){
    if(disposed)return
    disposed=true
    disposeTurns(modelCache)
    for(const t of tracks) releasePlayer(t.el)
    for(const s of scenes)s.images.players.clear()
  }
  return {duration,manual,hasMedia,draw,seek,playAt,pause,dispose,tracks,canvas,chapters,warnings,subtitles,
    captions:(format='srt')=>captionFile(subtitles,format),
    render:(ms,type='image/png',quality=.96)=>draw(ms).toDataURL(type,quality),
    frame:async(ms,type='image/png',quality=.96)=>(await seek(ms)).toDataURL(type,quality)}
}
async function renderFrame(input,ms,options){
  const reel=await createTimeline(input,options)
  try{return await reel.frame(ms)}finally{reel.dispose()}
}
async function exportMovie(input=project,options={}){
  if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream) throw Error('本机浏览器不支持视频导出')
  const mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(s=>MediaRecorder.isTypeSupported(s))
  if(!mime) throw Error('本机浏览器不支持 WebM 编码')
  const scene=await createTimeline(input,options)
  const fps=clamp(options.fps||30,1,60)
  const chunks=[]
  let sound,destination,sounds=[],stream,recorder
  try{
    await scene.seek(0)
    stream=scene.canvas.captureStream(fps)
    if(scene.tracks.length&&options.audio!==false){
      sounds=await soundBuffers(scene.tracks)
      if(sounds.length){
        sound=new AudioContext()
        if(sound.state==='suspended') await sound.resume()
        destination=sound.createMediaStreamDestination()
        stream.addTrack(destination.stream.getAudioTracks()[0])
      }
    }
    recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:9e6})
    let recordError
    const done=new Promise(resolve=>{
      recorder.ondataavailable=e=>{if(e.data.size) chunks.push(e.data)}
      recorder.onerror=e=>{recordError=e.error||Error('浏览器录制失败')}
      recorder.onstop=()=>resolve(new Blob(chunks,{type:'video/webm'}))
    })
    recorder.start(1000)
    try{
      if(sound) scheduleSound(sound,destination,sounds,sound.currentTime)
      const started=performance.now()
      await new Promise((resolve,reject)=>{
        function step(now){
          try{
            if(options.signal?.aborted||recorder.state==='inactive'){resolve();return}
            const ms=Math.min(scene.duration,Math.max(now-started,0))
            scene.playAt(ms,false)
            options.progress?.(ms,scene.duration)
            if(ms>=scene.duration){resolve();return}
            requestAnimationFrame(step)
          }catch(e){reject(e)}
        }
        requestAnimationFrame(step)
      })
    }finally{
      if(recorder.state!=='inactive')recorder.stop()
    }
    const blob=await done
    if(recordError)throw recordError
    if(options.signal?.aborted) throw Error('已取消视频导出')
    return blob
  }finally{
    for(const track of stream?.getTracks()||[]) track.stop()
    scene.dispose()
    if(sound) await sound.close()
  }
}
