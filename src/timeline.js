// Deterministic seekable playback for AI review, scrubbing and movie export.
// Uses the same compiled scene and timing code as the interactive player.
async function createTimeline(input=project,options={}){
  const mediaMode=options.mediaMode??'auto'
  if(!['auto','all','poster'].includes(mediaMode))throw Error('媒体模式须为 auto、all 或 poster')
  for(const v of [options.hold,options.clickDelay])if(v!=null&&(!Number.isFinite(v)||v<0||v>600000))throw Error('停留时间与单击间隔须为 0 至 600000 毫秒')
  const p=copyTree(input)
  await prepareFonts(p)
  ensureValid(p)
  enforceDelivery(p,'video',options)
  const width=Math.round(clamp(options.width||1280,160,3840))
  const canvas=canvasOf(width,width*H/W)
  const hold=clamp(options.hold??1700,0,600000)
  const clickDelay=clamp(options.clickDelay??600,0,600000)
  const scenes=[],tracks=[],modelCache=new Map()
  let duration=0,hasMedia=false,manual=0
  for(let i=0;i<p.slides.length;i++){
    const s=p.slides[i],page=pageAt(p,i)
    const [images,media]=await Promise.all([readyImages(page.layers),automaticMedia(page,mediaMode)])
    images.players=new Map()
    walk(page.layers,l=>{if(l.type==='media') hasMedia=true})
    const {cues,ordered,steps}=timeline(page)
    const transition=i&&s.transition&&s.transition!=='none'?(s.duration||700):0
    const offsets=[0],lengths=Array(steps+1).fill(0)
    for(const cue of ordered) lengths[cue.step]=Math.max(lengths[cue.step],cue.end)
    for(const clip of media){
      tracks.push({...clip,start:duration+transition+clip.delay})
    }
    lengths[0]=Math.max(lengths[0],...media.map(t=>t.end))
    for(let j=1;j<=steps;j++) offsets.push(offsets[j-1]+lengths[j-1]+clickDelay)
    const elapsed=transition+offsets[steps]+lengths[steps]
    const total=Math.max(1,elapsed+(s.advance??hold))
    const state={page,images,media,index:i,start:duration,end:duration+total,transition,kind:s.transition,direction:directionOf(s),offsets,cues,elapsed}
    if(transition&&s.transition==='morph')state.turns=await openTurns(scenes.at(-1)?.page,page,modelCache)
    state.frameLayers=cueLayers(page.layers,cues,steps,Infinity)
    scenes.push(state)
    manual+=steps
    duration+=total
  }
  let last=-1,prior
  function draw(ms){
    if(!Number.isFinite(ms)) throw Error('时间必须是毫秒数')
    const time=clamp(ms,0,duration)
    const next=scenes.find(s=>time<s.end)||scenes.at(-1)
    const local=time-next.start
    const elapsed=Math.max(0,local-next.transition)
    let step=next.offsets.length-1
    while(step>0&&next.offsets[step]>elapsed) step--
    const layers=cueLayers(next.page.layers,next.cues,step,elapsed-next.offsets[step])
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
    const t=clamp(ms,0,duration)
    const scene=scenes.find(s=>t<s.end)||scenes.at(-1)
    if(t-scene.start<scene.transition&&scene.index>0){
      const prev=scenes[scene.index-1]
      await sampleVideo(prev,prev.elapsed)
    }
    await sampleVideo(scene,t-scene.start-scene.transition)
    for(const clip of tracks)clip.attached=false
    return draw(ms)
  }
  function pause(){
    for(const {el} of tracks) if(!el.paused) el.pause()
  }
  function playAt(ms,audible=true){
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
    disposeTurns(modelCache)
    for(const t of tracks) releasePlayer(t.el)
    for(const s of scenes)s.images.players.clear()
  }
  return {duration,manual,hasMedia,draw,seek,playAt,pause,dispose,tracks,canvas,chapters:scenes.map(({index,start,end,transition,elapsed,offsets})=>({index,title:p.slides[index].title||("第 "+(index+1)+" 页"),start,end,transition,elapsed,offsets})),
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
  await scene.seek(0)
  const stream=scene.canvas.captureStream(fps)
  const chunks=[]
  let sound,destination,sounds=[]
  try{
    if(scene.tracks.length&&options.audio!==false){
      sounds=await soundBuffers(scene.tracks)
      if(sounds.length){
        sound=new AudioContext()
        if(sound.state==='suspended') await sound.resume()
        destination=sound.createMediaStreamDestination()
        stream.addTrack(destination.stream.getAudioTracks()[0])
      }
    }
    const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:9e6})
    const done=new Promise((resolve,reject)=>{
      recorder.ondataavailable=e=>{if(e.data.size) chunks.push(e.data)}
      recorder.onerror=e=>reject(e.error)
      recorder.onstop=()=>resolve(new Blob(chunks,{type:'video/webm'}))
    })
    recorder.start(1000)
    if(sound) scheduleSound(sound,destination,sounds,sound.currentTime)
    const started=performance.now()
    await new Promise(resolve=>{
      function step(now){
        const ms=Math.min(scene.duration,Math.max(now-started,0))
        scene.playAt(ms,false)
        options.progress?.(ms,scene.duration)
        if(ms>=scene.duration||options.signal?.aborted||recorder.state==='inactive'){resolve();return}
        requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    })
    if(recorder.state!=='inactive') recorder.stop()
    const blob=await done
    if(options.signal?.aborted) throw Error('已取消视频导出')
    return blob
  }finally{
    for(const track of stream.getTracks()) track.stop()
    scene.dispose()
    if(sound) await sound.close()
  }
}
