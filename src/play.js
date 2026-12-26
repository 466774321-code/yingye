let showState=null,playFrame,hideTimer,advanceTimer
const viewer=$('presentation'),screenCanvas=$('screen')
function cueLayers(layers,cues,step,time){
  return layers.map(l=>{
    const list=cues.get(l.id)
    if(l.children) l={...l,children:cueLayers(l.children,cues,step,time)}
    if(!list) return l
    const original=l
    const first=list.find(item=>entryMotion(item.effect.type)||exitMotion(item.effect.type))
    if(first&&entryMotion(first.effect.type)) l={...l,opacity:0}
    for(const cue of list){
      if(cue.step>step||cue.step===step&&time<cue.start) continue
      const a=cue.effect
      const phase=cue.step<step?1:clamp((time-cue.start)/cue.duration)
      const t=easedTime(motionPhase(a,phase),a.easing)
      if(entryMotion(a.type)) l={...l,opacity:original.opacity,reveal:1}
      switch(a.type){
        case 'move':{
          const p=trajectory(a).point(t)
          l={...l,x:l.x+p.x,y:l.y+p.y}
          break
        }
        case 'spin':l={...l,rotate:l.rotate+t*(a.degrees??360)};break
        case 'scale':l=scalePose(l,1+t*((a.factor??1.3)-1));break
        case 'wipe':l.reveal=t;l.revealFrom=directionOf(a);break
        case 'fade':l.opacity*=t;break
        case 'rise':l.y+=H*.12*(1-t);break
        case 'left':l.x-=W*.12*(1-t);break
        case 'zoom':l=scalePose(l,.7+t*.3);break
        case 'fadeOut':l={...l,opacity:l.opacity*(1-t)};break
        case 'wipeOut':l={...l,reveal:1-t,revealFrom:({left:'right',right:'left',up:'down',down:'up'})[directionOf(a)],opacity:t===1?0:l.opacity};break
        case 'hide':l={...l,opacity:0};break
      }
    }
    return l
  })
}
function scalePose(l,k){
  if(k===1) return l
  const m=new DOMMatrix(l.matrix).scaleSelf(k)
  return {...l,matrix:m.is2D?[m.a,m.b,m.c,m.d,m.e,m.f]:Array.from(m.toFloat64Array())}
}
function morphLayer(a,l,eased,previousImages,nextImages){
  const item={...l,viewW:l.viewW||l.w,viewH:l.viewH||l.h}
  for(const key of ['x','y','w','h','rotate','opacity']) item[key]=a[key]+eased*(l[key]-a[key])
  // blendPages already dissolves between the two painted slides. Don't
  // borrow opacity for a hidden endpoint, which can expose an answer
  // before its click or bring back the object that just exited.
  if(a.opacity===0||l.opacity===0)item.opacity=l.opacity
  if(l.type==='image'&&a.resolved===l.resolved&&(l.crop||a.crop||l.fit!==a.fit||l.focusX!==a.focusX||l.focusY!==a.focusY)){
    const src=l.resolved
    const from=imageGeometry(a,previousImages.get(src)),to=imageGeometry(l,nextImages.get(src))
    item.crop={}
    for(const key of ['top','right','bottom','left']) item.crop[key]=from[key]+eased*(to[key]-from[key])
    for(const [key,k] of [['x','dx'],['y','dy']]) item[key]+=from[k]+eased*(to[k]-from[k])
    for(const [key,k] of [['w','dw'],['h','dh']]) item[key]=from[k]+eased*(to[k]-from[k])
    item.fit='fill'
  }
  if(['text','formula','table','chart'].includes(l.type)&&(item.w!==l.w||item.h!==l.h)){
    const m=new DOMMatrix(l.matrix).scaleSelf(item.w/l.w,item.h/l.h)
    item.matrix=m.is2D?[m.a,m.b,m.c,m.d,m.e,m.f]:Array.from(m.toFloat64Array())
    item.x+=(item.w-l.w)/2;item.y+=(item.h-l.h)/2
    item.w=l.w;item.h=l.h
  }
  return item
}
function blendPages(c,next,prev,layers,t,transition){
  const canvas=c.canvas
  const {width,height}=canvas
  if(transition==='morph'){
    const eased=t*t*(3-2*t)
    const previous=prev.frameLayers||prev.page.layers
    // Keep the z-order of BOTH scenes. Painting old captions before an
    // opaque matched background made them disappear at the first frame.
    const origin=new Map(previous.filter(l=>l.morph).map(l=>[l.morph,l]))
    const from=new Map()
    const to=layers.map(l=>{
      const a=origin.get(l.morph)
      if(!a||l.type!==a.type)return l
      const old=morphLayer(l,a,1-eased,next.images,prev.images)
      const current=morphLayer(a,l,eased,prev.images,next.images)
      if(eased>0&&eased<1&&next.turns?.has(l.morph))old.turn=current.turn=next.turns.get(l.morph)(eased)
      from.set(a,old)
      return current
    })
    paintPage(canvas,{...prev.page,layers:previous.map(l=>from.get(l)||l)},prev.images)
    const incoming=paintPage(canvasOf(width,height),{...next.page,layers:to},next.images)
    c.save();c.globalAlpha=t;c.drawImage(incoming,0,0)
    c.restore()
    return
  }
  const frame=paintPage(canvasOf(width,height),{...next.page,layers},next.images)
  c.save()
  if(transition==='push'){
    const [x,y]=({left:[-width,0],right:[width,0],up:[0,-height],down:[0,height]})[next.direction||'left']
    const dx=Math.round(x*t),dy=Math.round(y*t)
    c.drawImage(prev.frame,dx,dy)
    c.drawImage(frame,dx-x,dy-y)
  }else{
    c.drawImage(prev.frame,0,0)
    if(transition==='wipe'){c.beginPath();c.rect(...wipeBounds(width,height,t,next.direction));c.clip()}
    else c.globalAlpha=t
    c.drawImage(frame,0,0)
  }
  c.restore()
}
function animateShow(prev,resume=false){
  clearTimeout(advanceTimer)
  cancelAnimationFrame(playFrame)
  const state=showState
  const {page,images,step,index,cues}=state
  const slide=project.slides[index]
  const transition=slide.transition
  const dur=prev&&transition&&transition!=='none'?(slide.duration||700):0
  const total=Math.max(0,...(step===0?state.media.map(t=>t.end):[]),...state.ordered.filter(a=>a.step===step).map(a=>a.end))
  const start=performance.now()
  if(!resume)state.stepStart=start+dur
  state.beganAt??=start+dur
  const finish=Math.max(state.stepStart+total,...state.media.map(t=>state.beganAt+t.end),...Array.from(state.clicked,([key,at])=>at+state.triggers.sources.get(key).end))
  function tick(now){
    // rAF is stamped at the beginning of a rendering interval, sometimes
    // earlier than performance.now() when presentation began in that interval.
    if(showState!==state)return
    const elapsed=Math.max(0,now-start)
    const base=cueLayers(page.layers,cues,step,Math.max(0,now-state.stepStart))
    const layers=interactionFrame(base,state.triggers,state.clicked,Math.max(start,now))
    state.frameLayers=layers
    state.transitioning=elapsed<dur
    if(state.web&&!state.transitioning)state.web.update(webItems({layers}))
    if(state.hasMedia){
      if(!state.transitioning){
        for(const clip of state.media){
          if(!clip.started&&now-state.beganAt>=clip.delay){
            clip.started=true
            togglePlayback(clip.layer,true)
          }
        }
      }
      const visible=visibleMedia(state)
      $('showMedia').hidden=!!taking||!visible.length
      for(const [id,player] of images.players){
        if(!player.paused&&!visible.some(n=>n.layer.id===id)) player.pause()
      }
    }
    if(elapsed<dur) blendPages(screenCanvas.getContext('2d'),state,prev,layers,elapsed/dur,transition)
    else{
      prev=null
      paintPage(screenCanvas,{...page,layers},images)
    }
    if(now<finish) playFrame=requestAnimationFrame(tick)
    else if(slide.advance!=null&&!state.holdForModel&&!state.holdForWeb&&state.step===state.steps) advanceTimer=setTimeout(()=>{
      if(state===showState&&viewer.open) playback(1)
    },slide.advance)
  }
  tick(start)
}
// Use the same painter for posters and video frames so crops, masks, group
// transforms and foreground graphics remain in place while the clip plays.
function visibleMedia(state){
  if(!state?.hasMedia||state.transitioning) return []
  const masks=new Set()
  return nodesOf({layers:state.frameLayers}).filter(n=>{
    if(n.layer.opacity<=0||masks.has(n.parentId)){masks.add(n.layer.id);return false}
    return n.layer.type==='media'
  })
}
function actionUnder(e){
  const state=showState
  if(!state||state.transitioning||!state.hasModel&&!state.hasMedia&&!state.hasReferences&&!state.links.size&&!state.triggers.sources.size)return
  const b=screenCanvas.getBoundingClientRect()
  const x=(e.clientX-b.left)*W/b.width,y=(e.clientY-b.top)*H/b.height
  const nodes=nodesOf({layers:state.frameLayers}),hidden=excludedAt(nodes,x,y)
  for(const {layer:l,matrix} of nodes.reverse()){
    if(hidden.has(l.id)||!l.jump&&!l.href&&!state.triggers.sources.has(l.id)&&l.type!=='media'&&l.type!=='model3d')continue
    if(layerHit(l,matrix,x,y,false,state.images))return l
  }
}
function followSlide(id){
  const index=project.slides.findIndex(s=>s.id===id)
  if(index!==-1)present(index)
}
function stopPlayback(keepPoses=false){
  showState?.web?.dispose()
  $('stopWeb').hidden=true
  const players=new Set(showState?.images.players.values())
  for(const t of showState?.media||[]) players.add(t.el)
  for(const player of players) releasePlayer(player)
  showState?.images.players.clear()
  disposeTurns(showState?.modelCache)
  if(!keepPoses)showState?.images.poses?.clear()
  screenCanvas.style.cursor=''
  screenCanvas.title=''
}
function togglePlayback(layer,automatic=false){
  const state=showState
  if(!layer||!state) return
  const players=state.images.players
  state.lastMedia=layer.id
  if(!automatic) for(const [id,player] of players) if(id!==layer.id) player.pause()
  let player=players.get(layer.id)
  if(!player){
    const video=layer.src.startsWith('data:video')
    const clip=state.media.find(t=>t.layer.id===layer.id)
    if(clip) clip.started=true
    player=clip?.el||mediaElement(layer)
    players.set(layer.id,player)
    const refresh=()=>{
      if(state!==showState||state.transitioning) return
      paintPage(screenCanvas,{...state.page,layers:state.frameLayers},state.images)
    }
    function frame(){
      if(state!==showState||player.paused||player.ended) return
      refresh()
      if(player.requestVideoFrameCallback) player.requestVideoFrameCallback(frame)
      else requestAnimationFrame(frame)
    }
    player.onplaying=()=>{
      if(state!==showState) return
      $('showMedia').textContent='暂停媒体'
      if(video) frame()
    }
    player.onpause=player.onended=()=>{
      if(state!==showState||state.lastMedia!==layer.id) return
      $('showMedia').textContent=player.ended?'重播媒体':'播放媒体'
      if(video) refresh()
    }
    if(!clip) player.src=layer.src
  }
  if(player.paused) player.play().catch(e=>{
    if(state!==showState||e.name==='AbortError') return
    $('showMedia').textContent='无法播放，请检查编码'
    viewer.onpointermove()
  })
  else player.pause()
}
function playCurrentMedia(){
  const list=visibleMedia(showState)
  togglePlayback((list.find(n=>n.layer.id===showState.lastMedia)||list[0])?.layer)
}
let showGeneration=0
async function present(index=0,back=false){
  clearTimeout(advanceTimer)
  const gen=++showGeneration
  try{
    await prepareFonts(project)
    const page=pageAt(project,index)
    if(page.issues.length) throw Error(page.issues[0])
    const [images,media]=await readyScene(page,taking?movieOptions().mediaMode:undefined)
    if(gen!==showGeneration){media.forEach(t=>releasePlayer(t.el));return}
    const prev=showState
    if(prev&&!back){
      prev.frame=canvasOf(screenCanvas.width,screenCanvas.height)
      prev.frame.getContext('2d').drawImage(screenCanvas,0,0)
    }
    const seq=timeline(page),modelCache=new Map()
    const turns=project.slides[index].transition==='morph'&&!back?await openTurns(prev?.page,page,modelCache,prev?.angles):null
    if(gen!==showGeneration){media.forEach(t=>releasePlayer(t.el));disposeTurns(modelCache);return}
    // Morph redraws the old scene, including any model the presenter rotated.
    stopPlayback(!!turns)
    images.players=new Map()
    $('showMedia').hidden=true
    $('showMedia').textContent='播放媒体'
    const nodes=nodesOf(page),links=new Set(nodes.map(n=>n.layer.jump).filter(Boolean))
    const hasMedia=nodes.some(n=>n.layer.type==='media')
    const hasReferences=nodes.some(n=>n.layer.href)
    const choices=$('showLinks')
    choices.hidden=!!taking||!links.size
    choices.replaceChildren(new Option('跳转…',''))
    for(const [i,other] of project.slides.entries())if(links.has(other.id)){
      choices.add(new Option((i+1)+' · '+(other.title||'幻灯片'),other.id))
    }
    const hasModel=nodes.some(n=>n.layer.type==='model3d')
    images.poses=new Map()
    $('resetView').hidden=true
    screenCanvas.style.touchAction=hasModel?'none':'auto'
    showState={images,media,page,index,...seq,triggers:interactionCues(page.interactions),clicked:new Map(),step:back?seq.steps:0,hasMedia,hasModel,hasReferences,links,modelCache,turns,direction:directionOf(project.slides[index])}
    if(!taking&&nodes.some(n=>n.layer.type==='webview')){
      showState.web=webRuntime.mount($('showWeb'),W,H,{onStart:()=>{
        clearTimeout(advanceTimer)
        showState.holdForWeb=true
        $('stopWeb').hidden=false
      }})
    }
    $('counter').textContent=index+1+' / '+project.slides.length
    if(!viewer.open){
      // The fullscreen root joins the top layer too. Show the modal last
      // so the editor can never paint above a running slide.
      if(!document.fullscreenElement&&document.documentElement.requestFullscreen)
        await document.documentElement.requestFullscreen().catch(()=>{})
      if(gen!==showGeneration)return
      viewer.showModal()
      viewer.focus()
    }
    animateShow(back?null:prev)
    if(taking)takeNote()
  }catch(e){
    if(taking){taking.error=e.message;if(viewer.open)viewer.close();else finishTake()}
    else notify(e)
  }
}
function playback(delta){
  const s=showState
  if(!s)return
  if(taking){
    if(delta<=0||s.transitioning||s.cut)return
    if(s.step<s.steps)saveTakeEvent(s,'next')
    else{s.cut=true;saveTakeEvent(s,'end')}
  }
  if(s.step+delta>=0&&s.step+delta<=s.steps){
    s.step+=delta
    animateShow(null)
  }else if(project.slides[s.index+delta]) present(s.index+delta,delta<0)
  else if(delta>0) viewer.close()
}
viewer.onclose=()=>{
  showGeneration++;cancelAnimationFrame(playFrame);clearTimeout(advanceTimer)
  stopPlayback()
  showState=null
  if(document.fullscreenElement) document.exitFullscreen().catch(()=>{})
  if(taking)finishTake()
}
viewer.onpointermove=()=>{
  viewer.classList.add('awake');clearTimeout(hideTimer)
  hideTimer=setTimeout(()=>viewer.classList.remove('awake'),1800)
}
$('showLinks').onchange=e=>{if(e.target.value)followSlide(e.target.value);viewer.focus()}
viewer.onkeydown=e=>{
  if(e.target.tagName==='SELECT')return
  if(e.key.toLowerCase()==='r'&&showState?.hasModel){e.preventDefault();resetShowModel();return}
  if(!taking&&e.key.toLowerCase()==='m'){e.preventDefault();playCurrentMedia();return}
  if(e.target.tagName==='BUTTON'&&['Enter',' '].includes(e.key)) return
  if(['ArrowRight','ArrowDown','PageDown','Enter',' '].includes(e.key)){e.preventDefault();playback(1)}
  if(['ArrowLeft','ArrowUp','PageUp'].includes(e.key)){e.preventDefault();playback(-1)}
  if(e.key==='Escape') viewer.close()
}
$('showNext').onclick=()=>playback(1)
$('showMedia').onclick=playCurrentMedia
$('stopWeb').onclick=()=>{
  const state=showState
  if(state?.web){
    state.web.update([])
    state.web.update(webItems({layers:state.frameLayers}))
    $('stopWeb').hidden=true
    viewer.focus()
  }
}
function repaintModels(state){
  if(state===showState&&!state.transitioning){
    paintPage(screenCanvas,{...state.page,layers:state.frameLayers},state.images)
  }
}
function resetShowModel(){
  const state=showState
  if(!state)return
  state.images.poses.clear()
  state.angles=new Map()
  state.drag=null
  $('resetView').hidden=true
  repaintModels(state)
}
screenCanvas.onpointerdown=e=>{
  const s=showState
  if(!s||s.transitioning||!e.isPrimary||e.button!==0)return
  s.suppress=false
  if(!s.hasModel||taking)return
  const l=actionUnder(e)
  if(l?.type!=='model3d'||l.jump||l.href)return
  s.angles??=new Map()
  s.drag={l,x:e.clientX,y:e.clientY,start:s.angles.get(l.id)||modelAngles(modelInfo(l).rotation)}
  screenCanvas.setPointerCapture(e.pointerId)
}
function endOrbit(e){
  const s=showState,drag=s?.drag
  if(!e.isPrimary||!drag)return
  s.drag=null
  if(drag.rotation&&drag.size>900)updateOrbit(s,drag)
}
screenCanvas.onpointerup=endOrbit
screenCanvas.onpointercancel=endOrbit
screenCanvas.onlostpointercapture=endOrbit
function updateOrbit(s,drag){
  const {l,rotation}=drag
  // GLB decoding may finish after another gesture, reset or page change.
  if(s!==showState||s.angles.get(l.id)!==rotation)return
  const model=modelInfo(l)
  const v=s.modelCache.get(model.data)
  if(!v)return
  v.setLighting(model.lighting)
  const frame=drawPose(v,rotation)
  function copy(src){
    let dest=s.images.poses.get(l.id)
    if(!dest||dest.width!==src.width)dest=canvasOf(src.width,src.height)
    const c=dest.getContext('2d')
    c.clearRect(0,0,dest.width,dest.height)
    c.drawImage(src,0,0)
    s.images.poses.set(l.id,dest)
  }
  if(drag!==s.drag&&drag.size>frame.width){
    try{v.atResolution(drag.size,copy)}
    catch(e){
      console.warn('3D 放映保留交互分辨率',e.message)
      if(!v.canvas.getContext('webgl2')?.isContextLost())copy(frame)
    }
  }else copy(frame)
  $('resetView').hidden=false
  repaintModels(s)
}
screenCanvas.onpointermove=e=>{
  if(!e.isPrimary)return
  const s=showState,drag=s?.drag
  if(!drag){
    const l=actionUnder(e)
    screenCanvas.title=l?.href||''
    screenCanvas.style.cursor=l?.type==='model3d'&&!l.jump&&!l.href?'grab':l?'pointer':''
    return
  }
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(!s.suppress&&Math.hypot(dx,dy)<4)return
  s.suppress=true
  s.holdForModel=true
  clearTimeout(advanceTimer)
  screenCanvas.style.cursor='grabbing'
  const scale=480/screenCanvas.getBoundingClientRect().width
  drag.rotation={x:drag.start.x+dy*scale,y:drag.start.y+dx*scale,z:drag.start.z}
  s.angles.set(drag.l.id,drag.rotation)
  const m=modelInfo(drag.l)
  drag.size??=modelImageSize(s.images.get(m.poster))
  if(s.modelCache.has(m.data))updateOrbit(s,drag)
  else if(!drag.loading){
    drag.loading=true
    modelViewer(m).then(v=>{
      if(s!==showState||s.modelCache.has(m.data))v.dispose()
      else s.modelCache.set(m.data,v)
      updateOrbit(s,drag)
    }).catch(e=>{console.warn('3D 预览无法旋转',e.message);drag.loading=false;notify('无法启用 WebGL，已保留模型静态预览')})
  }
}
$('resetView').onclick=resetShowModel
screenCanvas.onclick=e=>{
  if(taking&&(showState?.transitioning||showState?.cut))return
  if(showState?.suppress){showState.suppress=false;return}
  const layer=actionUnder(e)
  if(layer&&showState.triggers.sources.has(layer.id)){
    if(!showState.clicked.has(layer.id)){
      const at=performance.now()
      showState.clicked.set(layer.id,at)
      if(taking)saveTakeEvent(showState,'click',layer.id,at)
      animateShow(null,true)
    }
    return
  }
  if(taking&&layer)return
  if(layer?.href&&sourceLink(layer.href))window.open(layer.href,'_blank','noopener,noreferrer')
  else if(layer?.jump)followSlide(layer.jump)
  else if(layer?.type==='media')togglePlayback(layer)
  else if(showState&&(showState.step<showState.steps||project.slides[showState.index].advanceOnClick!==false))playback(1)
}
$('showPrev').onclick=()=>playback(-1)
$('exitShow').onclick=()=>viewer.close()
$('present').onclick=()=>present(current)

let filmId=0,filmRecord,activeReel,filmRequest=0
const chapterMovie=$('chapterMovie'),holdMovie=$('holdMovie'),mediaMovie=$('mediaMovie')
function movieOptions(){return {...movieDraft,hold:Math.round(holdMovie.valueAsNumber*1000),mediaMode:mediaMovie.value}}
function movieBusy(value){
  holdMovie.disabled=value
  mediaMovie.disabled=value||!activeReel?.hasMedia
  takeBusy(value)
  for(const id of ['chapterMovie','seekMovie','toggleMovie'])$(id).disabled=value
}
const movieDialog=$('movieDialog')
movieDialog.onclose=()=>{
  filmRequest++
  movieDraft=takeView=null
  takeIndex=-1
  takeRows.replaceChildren();cueRows.replaceChildren()
  clearTakeEdit()
  chapterMovie.onchange=holdMovie.onchange=mediaMovie.onchange=null
  cancelAnimationFrame(filmId);activeReel?.dispose();activeReel=null;filmRecord?.abort();$('movieFrame').replaceChildren();$('seekMovie').oninput=$('toggleMovie').onclick=null}
$('closeMovie').onclick=()=>movieDialog.close()
$('webm').onclick=()=>startTakeEditor()
async function openTimeline(index=0){
  try{
    const request=++filmRequest
    cancelAnimationFrame(filmId)
    activeReel?.pause()
    movieBusy(true)
    const options=movieOptions()
    const reel=await createTimeline(project,options)
    if(filmRequest!==request){reel.dispose();return}
    activeReel?.dispose()
    activeReel=reel
    clearTakeEdit()
    movieBusy(false)
    const slider=$('seekMovie'),button=$('toggleMovie'),status=$('movieStatus')
    $('movieFrame').replaceChildren(reel.canvas)
    slider.max=reel.duration
    chapterMovie.replaceChildren(...reel.chapters.map(c=>new Option((c.index+1)+'　'+c.title,c.index)))
    const modeTip={all:'所有音视频进入时间轴。',auto:'单击媒体仅显示封面。',poster:'仅显示音视频封面。'}
    status.textContent=takeStatus(reel)+(reel.hasMedia?modeTip[options.mediaMode]:'')+'录制 WebM 时保持标签页在前台。'
    $('recordStatus').textContent=''
    let playing=false,seeking=false,requested=null
    const preview=async ms=>{
      requested=ms
      if(seeking)return
      seeking=true
      try{
        while(requested!==null&&!playing&&activeReel===reel){
          const next=requested
          requested=null
          await reel.seek(next)
        }
      }catch(e){if(activeReel===reel) status.textContent=e.message}
      finally{seeking=false}
    }
    const show=ms=>{
      if(playing) reel.playAt(ms)
      else if(reel.tracks.length) preview(ms)
      else reel.draw(ms)
      const chapter=reel.chapters.findIndex(c=>c.end>ms)
      chapterMovie.selectedIndex=chapter<0?reel.chapters.length-1:chapter
      updateTakeView(reel,ms)
      slider.value=ms
      $('movieTime').textContent=(ms/1000).toFixed(2)+' / '+(reel.duration/1000).toFixed(2)+' s'
    }
    function halt(){cancelAnimationFrame(filmId);reel.pause();playing=false;button.textContent='播放'}
    chapterMovie.onchange=()=>{
      halt()
      const c=reel.chapters[chapterMovie.selectedIndex]
      show(Math.min(c.end-1,c.start+c.transition))
    }
    holdMovie.onchange=mediaMovie.onchange=async()=>{
      halt()
      if(!holdMovie.validity.valid||!Number.isFinite(holdMovie.valueAsNumber)){
        holdMovie.value=options.hold/1000
        status.textContent='请填写 0 至 600 秒，精确至十分之一秒。'
        return
      }
      $('renderWebm').disabled=true
      await openTimeline(chapterMovie.selectedIndex)
      $('renderWebm').disabled=false
      if(activeReel===reel){
        holdMovie.value=options.hold/1000
        mediaMovie.value=options.mediaMode
      }
    }
    show(reel.chapters[index]?.start||0)
    halt()
    slider.oninput=()=>{halt();show(+slider.value)}
    button.onclick=()=>{
      if(playing){halt();return}
      playing=true
      button.textContent='暂停'
      const base=performance.now()-(+slider.value>=reel.duration?0:+slider.value)
      function run(now){
        show(clamp(now-base,0,reel.duration))
        if(now-base<reel.duration) filmId=requestAnimationFrame(run)
        else halt()
      }
      filmId=requestAnimationFrame(run)
    }
    if(!movieDialog.open)movieDialog.showModal()
    return true
  }catch(e){
    movieBusy(false)
    if(movieDialog.open)$('movieStatus').textContent=e.message
    else notify(e)
    return false
  }
}
$('renderWebm').onclick=async()=>{
  const b=$('renderWebm'),result=$('recordStatus')
  if(filmRecord){filmRecord.abort();return}
  if($('toggleMovie').textContent==='暂停')$('toggleMovie').click()
  movieBusy(true)
  filmRecord=new AbortController()
  try{
    b.textContent='取消导出'
    result.textContent='准备录制…'
    const blob=await exportMovie(project,{...movieOptions(),signal:filmRecord.signal,progress:(t,d)=>result.textContent='录制中 '+Math.floor(t/d*100)+'%'})
    save(blob,project.name+'.webm');result.textContent='已生成动效预览'
  }catch(e){result.textContent=e.message}
  finally{b.textContent='导出 WebM';filmRecord=null;movieBusy(false)}
}
