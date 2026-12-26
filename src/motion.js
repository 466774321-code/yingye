// Animation order is independent of the stacking order. Single-effect
// projects keep the original animation field. All consumers share this clock.
const motionLabels={appear:'出现',fade:'淡入',left:'从左移入',rise:'向上移入',zoom:'缩放入场',wipe:'擦除进入',
  move:'运动路径',spin:'旋转',scale:'放大或缩小',fadeOut:'淡出',wipeOut:'擦除退出',hide:'消失'}
const directionNames=Object.freeze({right:'向右',left:'向左',up:'向上',down:'向下'})
function directionOf(value){
  return value.direction||(value.transition==='push'||value.type==='wipeOut'?'left':'right')
}
// Visible strip, measured in local coordinates, shared with click testing.
function wipeBounds(w,h,fraction,direction){
  switch(direction){
    case 'up':return [0,h*(1-fraction),w,h*fraction]
    case 'down':return [0,0,w,h*fraction]
    case 'left':return [w*(1-fraction),0,w*fraction,h]
    default:return [0,0,w*fraction,h]
  }
}
const easingLabels={linear:'匀速',easeIn:'渐快',easeOut:'渐慢',easeInOut:'先加速再减速'}
const entryMotion=k=>['appear','fade','left','rise','zoom','wipe'].includes(k)
const exitMotion=k=>['fadeOut','wipeOut','hide'].includes(k)
const layerEffects=l=>l.animations||(l.animation?[l.animation]:[])
function storeEffects(l,list){
  delete l.animations;delete l.animation
  if(list.length===1) l.animation=list[0]
  else if(list.length) l.animations=list
}
function motionList(layers){
  const items=[]
  walk(layers,l=>{
    layerEffects(l).forEach((effect,index)=>items.push({layer:l,index,effect,order:effect.order??items.length}))
  })
  return items.sort((a,b)=>a.order-b.order)
}
const repeatable=type=>['move','scale','spin'].includes(type)
function cycleLength(a){
  return Math.round(a.duration??500)
}
function effectDuration(a){
  return cycleLength(a)*(a.repeat??1)*(a.autoReverse?2:1)
}
function motionPhase(a,fraction){
  if(fraction>=1)return a.autoReverse?0:1
  const phase=fraction*(a.repeat??1)*(a.autoReverse?2:1)
  return a.autoReverse&&phase%2>=1?1-phase%1:phase%1
}
function repeatXML(a){
  return (a.repeat>1?' repeatCount="'+a.repeat*1000+'"':'')+(a.autoReverse?' autoRev="1"':'')
}
function checkMotionRefs(ordered){
  const names=new Map(),closed=new Set()
  for(const item of ordered){
    const {effect:a,layer}=item
    if(a.key!==undefined){
      if(!triggerKey(a.key)||names.has(a.key))throw Error('动效名称无效或重复 '+a.key+' · '+layer.id)
      names.set(a.key,item)
    }
    if(a.at!==undefined&&(!Number.isSafeInteger(a.at)||a.at<0||a.at>2147483647||a.delay||a.relativeTo!==undefined))
      throw Error('at 是本步骤的起点毫秒数，不能同时设置延迟或依赖 '+layer.id)
    if(a.relativeTo!==undefined&&(!triggerKey(a.relativeTo)||!['with','after'].includes(a.trigger)))
      throw Error('相对动效需要 with 或 after 以及参照名称 '+layer.id)
  }
  for(const item of ordered){
    let curr=item
    const visiting=new Set()
    while(curr&&!closed.has(curr)){
      if(visiting.has(curr))throw Error('动效循环依赖 '+[...visiting,curr].map(i=>i.effect.key||i.layer.id).join(' → '))
      visiting.add(curr)
      const ref=curr.effect.relativeTo
      if(ref===undefined)break
      if(!names.has(ref))throw Error('找不到参照动效 '+ref+' · '+curr.layer.id)
      curr=names.get(ref)
    }
    for(const value of visiting)closed.add(value)
  }
  return names
}
function timeline(page){
  const cues=new Map(),ordered=motionList(page.layers)
  const names=checkMotionRefs(ordered)
  let step=0,time=0,start=0
  for(const item of ordered){
    const {layer:l,effect:a}=item
    const click=!a.trigger||a.trigger==='click'
    if(click){step++;time=start=0}
    const ref=names.get(a.relativeTo)
    if(ref&&ref.step===undefined)throw Error('参照动效应排在当前动效之前 '+a.relativeTo+' · '+l.id)
    if(ref&&ref.step!==step)throw Error('不能跨单击步骤引用动效 '+a.relativeTo+' · '+l.id)
    const base=a.trigger==='after'?(ref?.end??time):(ref?.start??start)
    start=a.at??base+Math.round(a.delay||0)
    const duration=effectDuration(a)
    const end=start+duration
    if(end>2147483647)throw Error('动效结束时间超出范围 '+l.id)
    Object.assign(item,{step,start,end,duration,click})
    if(!cues.has(l.id)) cues.set(l.id,[])
    cues.get(l.id).push(item)
    time=Math.max(time,end)
  }
  for(const items of cues.values())items.sort((a,b)=>a.step-b.step||a.start-b.start)
  return {cues,ordered,steps:step}
}
function motionSummary(p,index=0){
  const page=pageAt(p,index)
  if(page.issues.length) throw Error(page.issues.join('\n'))
  return timeline(page).ordered.map(({layer:l,effect,index,step,start,end})=>({
    id:l.id,name:layerTitle(l),index,step,start,end,
    ...(effect.key?{key:effect.key}:{}),...(effect.relativeTo?{relativeTo:effect.relativeTo}:{}),...(effect.at!=null?{at:effect.at}:{}),...(['wipe','wipeOut'].includes(effect.type)?{direction:directionOf(effect)}:{}),repeat:effect.repeat??1,autoReverse:!!effect.autoReverse,type:effect.type,trigger:effect.trigger||'click',easing:effect.easing||'linear'
  }))
}
function easedTime(t,easing){
  if(easing==='easeIn') return t*t
  if(easing==='easeOut') return 1-(1-t)**2
  if(easing==='easeInOut') return t<.5?2*t*t:1-2*(1-t)**2
  return t
}
function easingXML(a){
  return ({easeIn:' accel="100000"',easeOut:' decel="100000"',easeInOut:' accel="50000" decel="50000"'})[a.easing]||''
}
// One canonical curve is used for motion preview and PresentationML. Path
// coordinates describe displacement from the object's position in slide px.
const trajectoryCache=new Map()
function trajectory(a){
  if(!a.path){
    const dx=a.dx??120,dy=a.dy||0
    return {d:'M0 0 L'+dx+' '+dy,commands:[['M',0,0],['L',dx,dy]],point:t=>({x:dx*t,y:dy*t})}
  }
  if(trajectoryCache.has(a.path)) return trajectoryCache.get(a.path)
  const parts=pathCommands(a.path)
  if(parts.length<2||parts[0][0]!=='M'||parts.slice(1).some(v=>v[0]==='M')) throw Error('运动路径须由 M 开始且保持连续')
  let x=0,y=0
  const commands=parts.map(p=>{
    let [k,a,b,c,d]=p
    if(k==='Z') p=['L',...parts[0].slice(1)]
    if(k==='Q') p=['C',(x+2*a)/3,(y+2*b)/3,(c+2*a)/3,(d+2*b)/3,c,d]
    x=p.at(-2);y=p.at(-1)
    return p
  })
  const d=commands.map(c=>c.join(' ')).join(' ')
  const el=document.createElementNS(svgNS,'path')
  el.setAttribute('d',d)
  const length=el.getTotalLength()
  if(!(length>0&&Number.isFinite(length))) throw Error('请绘制有效的运动路径')
  const result={d,commands,point:t=>el.getPointAtLength(clamp(t)*length)}
  if(trajectoryCache.size>=300) trajectoryCache.delete(trajectoryCache.keys().next().value)
  trajectoryCache.set(a.path,result)
  return result
}
function motionPathXML(a){
  return trajectory(a).commands.map(([k,...pts])=>k+' '+pts.map((v,i)=>Number((v/(i%2?H:W)).toFixed(8))).join(' ')).join(' ')+' E'
}
function readMotionPath(path){
  const parts=pathCommands(path.replace(/\s*[Ee]\s*$/,''))
  if(parts[0][0]!=='M') return
  const raw=parts.map(([k,...pts])=>[k,...pts.map((v,i)=>Number((v*(i%2?H:W)).toFixed(3)))])
  const end=raw.at(-1)
  if(raw.length===2&&end[0]==='L'&&!raw[0][1]&&!raw[0][2]) return {dx:end[1],dy:end[2]}
  return {path:raw.map(s=>s.join(' ')).join(' ')}
}
// PresentationML timing is attached to object IDs, not layer positions.
// Morph uses named matches and a standard fade for older readers.
function transitionXML(s){
  const t=s.transition
  const advance=(s.advanceOnClick===false?' advClick="0"':'')+(s.advance!=null?' advTm="'+Math.round(s.advance)+'"':'')
  if(!t||t==='none') return advance?'<p:transition'+advance+'/>':''
  const duration=Math.round(s.duration??700)
  const speed=duration<500?'fast':duration>950?'slow':'med'
  const start='<p:transition spd="'+speed+'"'+advance+' xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" p14:dur="'+duration+'">'
  const dir=directionOf(s)[0]
  const fallback='<p:transition spd="'+speed+'"'+advance+'><p:fade/></p:transition>'
  if(t==='morph'){
    return '<mc:AlternateContent xmlns:mc="'+mcNS+'" xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main"><mc:Choice Requires="p159">'+start+
      '<p159:morph option="byObject"/></p:transition></mc:Choice><mc:Fallback>'+fallback+'</mc:Fallback></mc:AlternateContent>'
  }
  return '<mc:AlternateContent xmlns:mc="'+mcNS+'" xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main"><mc:Choice Requires="p14">'+start+
    (t==='fade'?'<p:fade/>':'<p:'+t+' dir="'+dir+'"/>')+'</p:transition></mc:Choice><mc:Fallback><p:transition spd="'+speed+'"'+advance+'>'+
    (t==='fade'?'<p:fade/>':'<p:'+t+' dir="'+dir+'"/>')+'</p:transition></mc:Fallback></mc:AlternateContent>'
}
function timingXML(layers,ids,interactions=[]){
  const effects=timeline({layers}).ordered,media=[]
  walk(layers,l=>{
    const id=ids.get(l.id)
    if(l.type==='media') media.push({id,type:l.src.startsWith('data:audio')?'audio':'video',volume:l.volume??.8,auto:l.autoplay,delay:l.mediaDelay||0})
  })
  if(!effects.length&&!media.length&&!interactions.length) return ''
  let number=2
  const next=()=>++number
  const target=id=>'<p:tgtEl><p:spTgt spid="'+id+'"/></p:tgtEl>'
  const when=delay=>'<p:stCondLst><p:cond delay="'+delay+'"/></p:stCondLst>'
  const prop=name=>'<p:attrNameLst><p:attrName>'+name+'</p:attrName></p:attrNameLst>'
  function writeEffect({layer,effect:a,click,start:delay,duration:dur}){
    const preset={appear:1,fade:10,left:2,rise:2,zoom:23,move:0,spin:8,scale:6,wipe:22,fadeOut:10,wipeOut:22,hide:1}[a.type]
    const cls=a.type==='move'?'path':entryMotion(a.type)?'entr':exitMotion(a.type)?'exit':'emph'
    const direction=directionOf(a)
    const subtype=a.type==='rise'?4:a.type==='left'?8:a.type==='wipe'||a.type==='wipeOut'?({up:1,right:2,down:4,left:8})[direction]:a.type==='zoom'?16:0
    const nt=click?'clickEffect':a.trigger==='after'?'afterEffect':'withEffect'
    const id=next(),to=target(ids.get(layer.id))
    const visible='<p:set><p:cBhvr><p:cTn id="'+next()+'" dur="1" fill="hold">'+when(0)+'</p:cTn>'+to+prop('style.visibility')+
      '</p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>'
    const hidden='<p:set><p:cBhvr><p:cTn id="'+next()+'" dur="1" fill="hold">'+when(a.type==='hide'?0:dur-1)+'</p:cTn>'+to+prop('style.visibility')+
      '</p:cBhvr><p:to><p:strVal val="hidden"/></p:to></p:set>'
    const behavior='<p:cBhvr><p:cTn id="'+next()+'" dur="'+cycleLength(a)+'" fill="hold"'+repeatXML(a)+easingXML(a)+'/>'+to
    let effect=''
    if(a.type==='fade') effect='<p:animEffect transition="in" filter="fade">'+behavior+'</p:cBhvr></p:animEffect>'
    if(a.type==='wipe') effect='<p:animEffect transition="in" filter="wipe('+direction+')">'+behavior+'</p:cBhvr></p:animEffect>'
    if(a.type==='fadeOut') effect='<p:animEffect transition="out" filter="fade">'+behavior+'</p:cBhvr></p:animEffect>'
    if(a.type==='wipeOut') effect='<p:animEffect transition="out" filter="wipe('+direction+')">'+behavior+'</p:cBhvr></p:animEffect>'
    if(a.type==='scale'){
      const f=Math.round((a.factor??1.3)*100000)
      effect='<p:animScale zoomContents="1">'+behavior+'</p:cBhvr><p:by x="'+f+'" y="'+f+'"/></p:animScale>'
    }
    if(a.type==='spin') effect='<p:animRot by="'+Math.round((a.degrees??360)*60000)+'">'+behavior+prop('r')+'</p:cBhvr></p:animRot>'
    if(a.type==='move'){
      effect='<p:animMotion origin="layout" path="'+motionPathXML(a)+'" pathEditMode="relative">'+behavior+
        '<p:attrNameLst><p:attrName>ppt_x</p:attrName><p:attrName>ppt_y</p:attrName></p:attrNameLst></p:cBhvr></p:animMotion>'
    }
    if(a.type==='zoom') effect='<p:animScale zoomContents="1">'+behavior+'</p:cBhvr><p:from x="70000" y="70000"/><p:to x="100000" y="100000"/></p:animScale>'
    if(['rise','left'].includes(a.type)){
      const axis=a.type==='rise'?'ppt_y':'ppt_x'
      const off=a.type==='rise'?'+0.12':'-0.12'
      effect='<p:anim calcmode="lin" valueType="num">'+behavior+prop(axis)+'</p:cBhvr><p:tavLst>'+
        '<p:tav tm="0"><p:val><p:strVal val="#'+axis+off+'"/></p:val></p:tav>'+
        '<p:tav tm="100000"><p:val><p:strVal val="#'+axis+'"/></p:val></p:tav></p:tavLst></p:anim>'
    }
    return '<p:par><p:cTn id="'+id+'" dur="'+dur+'" presetID="'+preset+'" presetClass="'+cls+'" presetSubtype="'+subtype+'" fill="hold" nodeType="'+nt+'">'+
      when(delay)+'<p:childTnLst>'+(cls==='entr'?visible:'')+effect+(cls==='exit'?hidden:'')+'</p:childTnLst></p:cTn></p:par>'
  }
  const steps=[]
  for(const item of effects){
    if(!steps.length||item.click)steps.push({click:item.click,items:[]})
    steps.at(-1).items.push(writeEffect(item))
  }
  const calls=media.filter(m=>m.auto)
  if(calls.length&&(!steps.length||steps[0].click)) steps.unshift({click:false,items:[]})
  for(const m of calls){
    const cmd='<p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr><p:cTn id="'+next()+'" dur="1" fill="hold"/>'+target(m.id)+'</p:cBhvr></p:cmd>'
    steps[0].items.unshift('<p:par><p:cTn id="'+next()+'" presetID="1" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="withEffect">'+
      when(Math.round(m.delay))+'<p:childTnLst>'+cmd+'</p:childTnLst></p:cTn></p:par>')
  }
  const batchXML=group=>'<p:par><p:cTn id="'+next()+'" fill="hold">'+when(group.click?'indefinite':0)+
    '<p:childTnLst><p:par><p:cTn id="'+next()+'" fill="hold">'+when(0)+'<p:childTnLst>'+group.items.join('')+'</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>'
  const seq=steps.map(batchXML).join('')
  const event=key=>'<p:'+key+'CondLst><p:cond evt="on'+(key==='prev'?'Prev':'Next')+'" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:'+key+'CondLst>'
  const main=seq||interactions.length?'<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq">'+
    (seq?'<p:childTnLst>'+seq+'</p:childTnLst>':'')+'</p:cTn>'+event('prev')+event('next')+'</p:seq>':''
  const triggers=interactions.map(a=>{
    const source=ids.get(a.on.sourceId)
    if(!source||a.effects.some(e=>!ids.has(e.targetId)))throw Error('交互对象在导出时丢失，请检查转图设置')
    const condition='<p:cond evt="onClick" delay="0">'+target(source)+'</p:cond>'
    const items=a.effects.map((effect,i)=>writeEffect({
      layer:{id:effect.targetId},effect,click:i===0,start:Math.round(effect.delay||0),
      duration:['appear','hide'].includes(effect.type)?1:cycleLength(effect)
    }))
    return '<p:seq concurrent="1" nextAc="seek"><p:cTn id="'+next()+'" restart="never" fill="hold" evtFilter="cancelBubble" nodeType="interactiveSeq">'+
      '<p:stCondLst>'+condition+'</p:stCondLst><p:endSync evt="end" delay="0"><p:rtn val="all"/></p:endSync>'+
      '<p:childTnLst>'+batchXML({click:false,items})+'</p:childTnLst></p:cTn>'+
      '<p:nextCondLst>'+condition+'</p:nextCondLst></p:seq>'
  }).join('')
  const playback=media.map(m=>'<p:'+m.type+'><p:cMediaNode vol="'+pct(m.volume)+'"><p:cTn id="'+next()+'" fill="hold" display="0">'+when('indefinite')+'</p:cTn>'+target(m.id)+'</p:cMediaNode></p:'+m.type+'>').join('')
  return '<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>'+
    main+triggers+playback+'</p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>'
}

// PowerPoint stores each effect's actual start, relative to its click step.
// Restore authoring dependencies only if the native schedule still agrees.
function scheduleShape({layer,step,start,end,effect:a}){
  return [layer.id,a.type,a.trigger||'click',step,start,end]
}
function labelSchedule(marker,layers){
  const {ordered}=timeline({layers})
  if(!ordered.some(({effect:a})=>a.key||a.relativeTo||a.at!==undefined))return
  const record=ordered.map(item=>{
    const a=item.effect
    return [scheduleShape(item),a.key??null,a.relativeTo??null,a.at??null,Math.round(a.delay||0)]
  })
  const data=JSON.stringify(record)
  if(data.length>1024*1024)throw Error('动效依赖表过大，请减少单页的命名动效')
  marker.setAttribute('schedule',data)
}
function readSchedule(marker,layers,warn){
  const raw=attr(marker,'schedule')
  if(!raw)return
  try{
    if(raw.length>1024*1024)throw Error()
    const rows=JSON.parse(raw),copy=copyTree(layers),items=timeline({layers:copy}).ordered
    if(!Array.isArray(rows)||items.length!==rows.length)throw Error()
    const same=(item,i)=>JSON.stringify(scheduleShape(item))===JSON.stringify(rows[i][0])
    if(!items.every(same))throw Error()
    for(const [i,item] of items.entries()){
      const [,name,ref,at,delay]=rows[i],a=item.effect
      if(!Number.isSafeInteger(delay)||delay<0)throw Error()
      delete a.at;delete a.delay
      if(name!==null)a.key=name
      if(ref!==null)a.relativeTo=ref
      if(at!==null)a.at=at
      if(delay)a.delay=delay
    }
    if(!timeline({layers:copy}).ordered.every(same))throw Error()
    const actual=motionList(layers)
    for(const [i,{effect}] of actual.entries()){
      delete effect.at;delete effect.delay
      Object.assign(effect,items[i].effect)
    }
  }catch{warn('主动画顺序或时间已改变，沿用文件中的实际时间，未恢复旧参照关系。')}
}
function motionGraph(input=project,index=0){
  const p=prepareProject(input),s=p.slides[index],scene=pageAt(p,index)
  const schedule=timeline(scene)
  const batches=Array.from({length:schedule.steps+1},(_,step)=>({step,duration:0,starts:new Map(),marks:new Set([0])}))
  for(const item of schedule.ordered){
    const b=batches[item.step]
    b.duration=Math.max(b.duration,item.end)
    b.marks.add(item.start);b.marks.add(item.end)
    if(!b.starts.has(item.start))b.starts.set(item.start,[])
    b.starts.get(item.start).push({objectId:item.layer.id,index:item.index,type:item.effect.type,end:item.end,
      ...(item.effect.key?{key:item.effect.key}:{}),...(item.effect.relativeTo?{relativeTo:item.effect.relativeTo}:{})})
  }
  const steps=batches.map(b=>({step:b.step,duration:b.duration,frames:[...b.marks].sort((a,b)=>a-b),
    groups:[...b.starts].sort(([a],[b])=>a-b).map(([at,items])=>({at,items}))}))
  const morph=[]
  if(index>0&&s.transition==='morph'){
    function pairs(page){
      const map=new Map()
      walk(page.layers,(l,parent)=>{if(l.morph)map.set(l.morph,{id:l.id,type:l.type,nested:!!parent})})
      return map
    }
    const from=pairs(pageAt(p,index-1)),to=pairs(scene)
    for(const key of new Set([...from.keys(),...to.keys()])){
      const a=from.get(key),b=to.get(key)
      const status=!a?'enter':!b?'exit':a.type!==b.type?'typeMismatch':a.nested||b.nested?'nested':'matched'
      morph.push({key,fromId:a?.id??null,toId:b?.id??null,status})
    }
  }
  return {version:1,slideId:s.id,stepCount:schedule.steps,steps,morph,host:'HOST_NOT_RUN'}
}
