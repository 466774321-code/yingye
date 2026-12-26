// An object click owns a separate clock. It never consumes a main-sequence
// step. Use stable layer keys until the PowerPoint writer assigns shape IDs.
const objectEffectNames=Object.freeze({appear:'出现',fade:'淡入',wipe:'擦入',hide:'消失',fadeOut:'淡出',wipeOut:'擦出',
  move:'运动路径',spin:'旋转',scale:'缩放'})
function clickDuration(effect){
  return ['appear','hide'].includes(effect.type)?1:effectDuration(effect)
}
function clickEffectKeys(type){
  const keys=['type','targetId','duration','delay','easing']
  if(type==='wipe'||type==='wipeOut')keys.push('direction')
  if(repeatable(type))keys.push('repeat','autoReverse')
  if(type==='move')keys.push('path','dx','dy')
  if(type==='spin')keys.push('degrees')
  if(type==='scale')keys.push('factor')
  return keys
}
function validClickEffect(effect){
  if(!effect||!Object.hasOwn(objectEffectNames,effect.type))return false
  const keys=clickEffectKeys(effect.type)
  if(Object.keys(effect).some(k=>!keys.includes(k)))return false
  if(effect.path!==undefined&&(typeof effect.path!=='string'||!effect.path.trim()))return false
  try{
    return checkMotion({animation:effect})&&(effect.duration??500)>=1&&(effect.duration??500)<=3600000&&
      Math.round(effect.delay||0)+clickDuration(effect)<=2147483647
  }catch{return false}
}
const actionIds=action=>[action.on.sourceId,...action.effects.map(e=>e.targetId)]
const triggerKey=v=>typeof v==='string'&&!!v.trim()&&v.length<=512&&!/[\u0000-\u001f]/.test(v)
function interactionErrors(page,actions,mode){
  if(actions===undefined)return []
  if(!Array.isArray(actions)||actions.length>256)return ['interactions 需要至多 256 个对象动作']
  if(!actions.length)return []
  const errors=[],ids=new Set(),owners=new Set(),targets=new Set()
  const layers=new Map(),parents=new Map(),policies=objectPolicies(page.layers,mode)
  walk(page.layers,(l,parent)=>{layers.set(l.id,l);parents.set(l,parent)})
  function check(id,label,source){
    const l=layers.get(id)
    if(!triggerKey(id)||!l){errors.push(label+' 不存在或已隐藏');return}
    const bad=x=>x.master||x.opacity===0||['webview','model3d','media'].includes(x.type)
    for(let a=l;a;a=parents.get(a)){
      if(bad(a)){errors.push(label+' 不能指向母版、透明对象、网页、媒体或模型');return}
      if(source&&(a.jump||a.href)){errors.push(label+' 不能同时设置跳转或外部链接');return}
      if(layerEffects(a).length){errors.push(label+' 已参与主动画，请选择独立对象');return}
    }
    if(l.children)walk(l.children,c=>{
      if(bad(c)||layerEffects(c).length||source&&(c.jump||c.href))errors.push(label+' 的子对象已有其他行为或不可用')
    })
    if(policies.get(id)?.kind==='raster')errors.push(label+' 将被转图，请先选择保留可编辑对象')
  }
  for(const [i,a] of actions.entries()){
    const label='交互 '+(i+1)
    if(!triggerKey(a?.id)||ids.has(a.id)){errors.push(label+' 的动作 ID 无效或重复');continue}
    ids.add(a.id)
    if(a.on?.event!=='click'||a.mode!=='once'||Object.keys(a).some(k=>!['id','on','mode','effects'].includes(k))||
      Object.keys(a.on).some(k=>!['event','sourceId'].includes(k))||!Array.isArray(a.effects)||!a.effects.length||a.effects.length>128){
      errors.push(label+' 需要 click、once 和 1 至 128 个目标效果');continue
    }
    const src=a.on.sourceId
    check(src,label+' 的触发源 '+src,true)
    if(owners.has(src))errors.push(label+' 的触发源重复，请合并到同一个动作')
    owners.add(src)
    for(const effect of a.effects){
      const id=effect?.targetId
      if(!validClickEffect(effect)){
        errors.push(label+' 的目标效果或时间参数无效');continue
      }
      check(id,label+' 的目标 '+id,false)
      if(targets.has(id))errors.push(label+' 的目标 '+id+' 不能被重复控制')
      targets.add(id)
    }
  }
  for(const id of [...owners,...targets]){
    if(targets.has(id)&&owners.has(id))errors.push('对象 '+id+' 不能同时作为触发源和目标')
    for(let a=parents.get(layers.get(id));a;a=parents.get(a)){
      if(owners.has(a.id)||targets.has(a.id)){errors.push('交互对象 '+id+' 与外层组合不能同时参与交互');break}
    }
  }
  return [...new Set(errors)]
}
function withInteractions(page,s,p){
  if(!page.issues.length)timeline(page)
  if(s.interactions===undefined)return page
  page={...page,layers:retainClickObjects(page.layers,s.interactions)}
  const errors=interactionErrors(page,s.interactions,p.mode)
  return {...page,issues:page.issues.concat(errors),interactions:errors.length?[]:s.interactions}
}
function interactionCues(actions){
  const sources=new Map(),cues=new Map()
  for(const action of actions||[]){
    const {sourceId}=action.on
    let end=0
    for(const effect of action.effects){
      const start=Math.round(effect.delay||0)
      const duration=clickDuration(effect)
      end=Math.max(end,start+duration)
      cues.set(effect.targetId,{sourceId,effect,start,duration})
    }
    sources.set(sourceId,{id:action.id,end})
  }
  return {sources,cues}
}
// Both the slideshow and random-access video rendering use this sampler.
function interactionFrame(layers,plan,starts,now){
  if(!plan?.cues.size)return layers
  const cues=new Map()
  for(const [id,item] of plan.cues){
    const t=starts.get(item.sourceId)
    cues.set(id,[{...item,step:0,start:t===undefined?Infinity:t+item.start}])
  }
  return cueLayers(layers,cues,0,now)
}
function copiedInteractions(actions,remap){
  return (actions||[]).filter(a=>actionIds(a).every(k=>remap.has(k))).map(a=>({
    ...a,id:uid(),on:{...a.on,sourceId:remap.get(a.on.sourceId)},
    effects:a.effects.map(e=>({...e,targetId:remap.get(e.targetId)}))
  }))
}
function usedInInteraction(s,layers,deep=true){
  const ids=new Set()
  if(deep)walk(layers,l=>{
    ids.add(l.id)
    if(l.type==='use')for(const a of s.interactions||[])for(const key of actionIds(a)){
      if(key.startsWith(l.id+'/'))ids.add(key)
    }
  })
  else for(const l of layers)ids.add(l.id)
  return s.interactions?.some(a=>actionIds(a).some(id=>ids.has(id)))
}

// Restore only branches whose click, target, ordering and effects we can
// reproduce. Unrecognised branches must never turn into main-sequence clicks.
function readObjectTriggers(xml,layers,keys,warn){
  const seqs=[...xml.getElementsByTagNameNS(mainP,'cTn')].filter(ct=>attr(ct,'nodeType')==='interactiveSeq')
  const actions=[]
  if(!seqs.length)return actions
  const names=new Map()
  for(const nv of xml.getElementsByTagNameNS(mainP,'cNvPr')){
    const key=attr(nv.getElementsByTagNameNS(yyNS,'object')[0],'triggerId')
    if(key)names.set(attr(nv,'id'),key)
  }
  const page={layers}
  for(const [i,seq] of seqs.entries()){
    const label='对象触发序列 '+(i+1)
    try{
      const condition=child(seq,'stCondLst'),start=child(condition,'cond')
      const source=attr(desc(start,'spTgt'),'spid')
      if(condition?.children.length!==1||attr(start,'evt')!=='onClick'||num(start,'delay')!==0||!keys.has(source)||
        child(seq,'childTnLst')?.children.length!==1)throw Error('需要一个同页单击源和一个动画组')
      const effects=[]
      for(const ct of seq.getElementsByTagNameNS(mainP,'cTn')){
        if(!ct.hasAttribute('presetClass'))continue
        const kinds={entr:{1:'appear',10:'fade',22:'wipe'},exit:{1:'hide',10:'fadeOut',22:'wipeOut'},
          path:{0:'move'},emph:{6:'scale',8:'spin'}}
        const cls=attr(ct,'presetClass')
        const type=Object.hasOwn(kinds,cls)&&kinds[cls][num(ct,'presetID')]
        const ids=new Set([...ct.getElementsByTagNameNS(mainP,'spTgt')].map(t=>attr(t,'spid')))
        const targetId=keys.get([...ids][0])
        const cond=child(child(ct,'stCondLst'),'cond')
        if(!type||ids.size!==1||!targetId||desc(ct,'txEl')||attr(cond,'evt')||
          (effects.length&&attr(ct,'nodeType')!=='withEffect'))throw Error('暂不支持此动画的目标或时序')
        const tag=({move:'animMotion',scale:'animScale',spin:'animRot'})[type]||'animEffect'
        const item={type,targetId},behavior=desc(ct,tag),clock=desc(behavior,'cTn')
        if(type!=='appear'&&type!=='hide'){
          if(!clock)throw Error('缺少动画时间')
          item.duration=num(clock,'dur')
          const a=num(clock,'accel'),b=num(clock,'decel')
          if(a||b)item.easing=a&&b?'easeInOut':a?'easeIn':'easeOut'
        }
        if(num(cond,'delay'))item.delay=num(cond,'delay')
        if(type==='wipe'||type==='wipeOut')item.direction=/^wipe\((left|right|up|down)\)$/.exec(attr(behavior,'filter'))?.[1]||directionOf(item)
        if(repeatable(type)){
          if(ct.getElementsByTagNameNS(mainP,tag).length!==1||child(behavior,'from')||child(behavior,'to'))
            throw Error('暂不支持此对象的复合或绝对变换')
          const loops=num(clock,'repeatCount',num(ct,'repeatCount',1000))/1000
          if(loops!==1)item.repeat=loops
          if(['true','1'].includes(attr(clock,'autoRev',attr(ct,'autoRev'))))item.autoReverse=true
          if(type==='move'){
            const path=readMotionPath(attr(behavior,'path'))
            if(!path||attr(behavior,'origin','layout')!=='layout')throw Error('未识别运动路径')
            Object.assign(item,path)
          }else if(type==='spin')item.degrees=num(behavior,'by',NaN)/60000
          else{
            const by=child(behavior,'by')
            if(!by||num(by,'x',NaN)!==num(by,'y',NaN))throw Error('需要等比缩放')
            item.factor=num(by,'x')/100000
          }
        }
        effects.push(item)
      }
      const id=names.get(source)||'click-'+source
      const action={id,on:{event:'click',sourceId:keys.get(source)},mode:'once',effects}
      const errors=interactionErrors(page,[...actions,action])
      if(errors.length)throw Error(errors[0])
      if(attr(seq,'restart')!=='never')warn(label+' 已按单次触发导入，请复核重复点击行为')
      actions.push(action)
    }catch(e){warn(label+' 未导入，已保留静态对象。'+e.message)}
  }
  return actions
}
