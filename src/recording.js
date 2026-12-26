// A take stores only deliberate presentation actions. It never captures
// pointer coordinates, keystrokes, web content or the desktop.
function recordingActions(p,actions=[]){
  if(!Array.isArray(actions)||actions.length>50000)throw Error('动作记录应为最多 50000 个事件的数组')
  const pages=new Map(p.slides.map(s=>[s.id,[]]))
  for(const [i,e] of actions.entries()){
    const line='动作记录第 '+(i+1)+' 项'
    if(!e||typeof e!=='object'||Array.isArray(e)||!pages.has(e.slideId))throw Error(line+'的页面 ID 不存在')
    if(!Number.isSafeInteger(e.at)||e.at<0||e.at>3600000)throw Error(line+'的时间须为 0 至 3600000 整数毫秒')
    const action=e.action??'click'
    if(!['click','next','end'].includes(action)||(action==='click'?typeof e.sourceId!=='string'||!e.sourceId:e.sourceId!==undefined)||
      Object.keys(e).some(k=>!['slideId','at','action','sourceId'].includes(k)))throw Error(line+'只支持对象单击、主动画下一步或结束本页')
    const list=pages.get(e.slideId)
    if(list.length&&list.at(-1).at>e.at)throw Error(line+'的时间早于本页上一动作')
    if(list.at(-1)?.action==='end')throw Error(line+'出现在本页结束之后')
    list.push({...e,action})
  }
  return pages
}
// All slide-local times start AFTER the incoming transition. An explicit
// end is a real cut, including any in-flight cue and media on the page.
function recordedTiming(page,media,events,options,warnings,index){
  const {clickDelay,hold,missing}=options
  const {cues,ordered,steps}=timeline(page)
  const triggers=interactionCues(page.interactions)
  const clicked=new Map(),offsets=[0],lengths=Array(steps+1).fill(0)
  const pageName='第 '+(index+1)+' 页'
  for(const cue of ordered)lengths[cue.step]=Math.max(lengths[cue.step],cue.end)
  for(const clip of media)lengths[0]=Math.max(lengths[0],clip.end)
  let latest=0,cut
  for(const e of events){
    if(e.action==='end'){
      if(e.at<1)throw Error(pageName+'至少须保留 1 毫秒')
      cut=e.at
    }else if(e.action==='next'){
      if(offsets.length>steps)throw Error(pageName+'主序列没有更多单击步骤')
      offsets.push(e.at)
    }else{
      const source=triggers.sources.get(e.sourceId)
      if(!source)throw Error(pageName+'找不到点击源 '+e.sourceId)
      if(clicked.has(e.sourceId))throw Error(pageName+'的点击源 '+e.sourceId+' 只允许触发一次')
      clicked.set(e.sourceId,e.at)
      latest=Math.max(latest,e.at+source.end)
    }
  }
  const omitted=[...triggers.sources.keys()].filter(id=>!clicked.has(id))
  if(omitted.length){
    warnings.push({code:'UNRECORDED_CLICK',index,sourceIds:omitted,message:pageName+'有 '+omitted.length+' 个点击源未录制，目标保留'+(missing==='final'?'结束':'初始')+'状态。'})
    if(missing==='final')for(const id of omitted)clicked.set(id,-triggers.sources.get(id).end)
  }
  if(cut==null)while(offsets.length<=steps){
    const j=offsets.length
    offsets.push(offsets[j-1]+lengths[j-1]+clickDelay)
  }
  let last=offsets.length-1
  const active=Math.max(latest,offsets[last]+lengths[last],...media.map(t=>t.end))
  const length=cut??Math.max(1,active+hold)
  return {triggers,cues,clicked,offsets,steps,active:Math.min(length,active),length}
}
function recordedLayers(scene,elapsed){
  let step=scene.offsets.length-1
  while(step>0&&scene.offsets[step]>elapsed)step--
  const base=cueLayers(scene.page.layers,scene.cues,step,elapsed-scene.offsets[step])
  return interactionFrame(base,scene.triggers,scene.clicked,elapsed)
}
// Notes become captions only when requested. Explicit cues replace the notes
// of the corresponding page and are never silently moved onto another slide.
function captionCues(p,chapters,{captions=[],useNotes=true}={}){
  if(!Array.isArray(captions)||captions.length>50000||typeof useNotes!=='boolean')throw Error('字幕应为数组，useNotes 须为布尔值')
  const pages=new Map(chapters.map(c=>[c.slideId,[]]))
  for(const [i,cue] of captions.entries()){
    const line='第 '+(i+1)+' 条字幕'
    if(!cue||!pages.has(cue.slideId))throw Error(line+'的页面 ID 不存在')
    if(typeof cue.text!=='string'||!cue.text.trim()||cue.text.length>8000||Object.keys(cue).some(k=>!['slideId','start','end','text'].includes(k)))throw Error(line+'须包含文字、起止时间和页面 ID')
    const list=pages.get(cue.slideId)
    if(!Number.isSafeInteger(cue.start)||!Number.isSafeInteger(cue.end)||cue.start<0||cue.start>=cue.end||cue.start<(list.at(-1)?.end||0))throw Error(line+'的起止毫秒无效或与上一条重叠')
    list.push(cue)
  }
  const result=[]
  const clean=text=>text.replace(/\r\n?/g,'\n').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').split('\n').map(v=>v.trim()).filter(Boolean).join('\n')
  for(const {index,slideId,start,end,transition} of chapters){
    const first=Math.round(start+transition),length=Math.round(end)-first
    const list=pages.get(slideId)
    if(list.length){
      for(const c of list){
        if(c.end>length)throw Error('第 '+(index+1)+' 页字幕超出本页时长 '+length+' 毫秒')
        const text=clean(c.text)
        if(!text)throw Error('字幕不能为空')
        result.push({slideId,start:first+c.start,end:first+c.end,text})
      }
    }else if(useNotes){
      const notes=clean(p.slides[index].notes||'')
      if(!notes||!length)continue
      const lines=notes.split('\n').flatMap(line=>{
        const phrases=line.split(/(?<=[。！？；!?])|(?<=\.)(?=\s)/u).filter(Boolean)
        const parts=[]
        for(const phrase of phrases){
          if(parts.length&&letters(parts.at(-1)).length+letters(phrase).length<=24)parts[parts.length-1]+=phrase
          else parts.push(phrase)
        }
        return parts
      })
      const max=Math.max(1,Math.floor(length/800))
      const pieces=[]
      for(let i=0;i<lines.length;i++){
        const k=Math.floor(i*Math.min(max,lines.length)/lines.length)
        ;(pieces[k]??=[]).push(lines[i])
      }
      const sizes=pieces.map(chunk=>letters(chunk.join('')).length)
      const total=sizes.reduce((a,b)=>a+b,0)
      let offset=0,weight=0
      pieces.forEach((chunk,i)=>{
        weight+=sizes[i]
        const next=clamp(Math.round(length*weight/total),offset+1,length-pieces.length+i+1)
        result.push({slideId,start:first+offset,end:first+next,text:chunk.join('\n')})
        offset=next
      })
    }
  }
  return result
}
function captionFile(cues,format='srt'){
  if(!['srt','vtt'].includes(format))throw Error('字幕格式请选择 srt 或 vtt')
  const vtt=format==='vtt',pad=(n,d=2)=>String(n).padStart(d,'0')
  const stamp=ms=>pad(Math.floor(ms/3600000))+':'+pad(Math.floor(ms/60000)%60)+':'+pad(Math.floor(ms/1000)%60)+(vtt?'.':',')+pad(ms%1000,3)
  const text=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  return (vtt?'WEBVTT\n\n':'')+cues.map(({start,end,text:body},i)=>
    (vtt?'':(i+1)+'\n')+stamp(start)+' --> '+stamp(end)+'\n'+text(body)+'\n\n').join('')
}
async function exportCaptions(input=project,format='srt',options={}){
  const reel=await createTimeline(input,options)
  try{return reel.captions(format)}finally{reel.dispose()}
}
