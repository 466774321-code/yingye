// Changes affecting another object's clock are first applied to a draft.
// The caller owns the undo step. A failed check leaves the slide untouched.
function editMotionDraft(s,id,index,fn){
  const draft=copyTree(s),layer=byId(draft.layers,id),list=motionList(draft.layers)
  const effects=layerEffects(layer)
  fn({layer,effects,effect:effects[index],list})
  const page=layout(draft,current,project)
  if(page.issues.length)throw Error(page.issues.join('，'))
  s.layers=draft.layers
}
function motionClockControls(s,t,index,a){
  const change=fn=>editMotionDraft(s,t.id,index,fn)
  const name=field(ed,'动效名称','text',a.key,null,{placeholder:'可选，供其他动画引用'})
  name.id='motionKey'
  name.onchange=safely(()=>{
    const key=name.value.trim()
    if(key===(a.key||''))return
    try{
      mutate(()=>change(({effect,list})=>{
        if(effect.key)for(const item of list)if(item.effect.relativeTo===effect.key){
          if(!key)throw Error('此动效仍被引用，请先更改参照')
          item.effect.relativeTo=key
        }
        if(key)effect.key=key
        else delete effect.key
      }))
    }catch(e){name.value=a.key||'';throw e}
  })
  field(ed,'开始','select',a.trigger||'click',value=>change(({effect})=>{
    effect.trigger=value
    delete effect.at
    if(value==='click')delete effect.relativeTo
  }),{values:{click:'单击时',with:'同时开始',after:'结束之后'},rebuild:true})
  if(a.trigger==='with'||a.trigger==='after'){
    const {ordered}=timeline(activePage)
    const pos=ordered.findIndex(v=>v.layer.id===t.id&&v.index===index),here=ordered[pos]
    const choices=ordered.slice(0,Math.max(pos,0)).filter(v=>v.step===here.step&&layerRef(v.layer.id))
    if(choices.length||a.relativeTo){
      const anchor=field(ed,'时间参照','select','',null,{values:{}})
      anchor.id='motionAnchor'
      anchor.add(new Option(a.trigger==='after'?'本步此前所有动效':'紧邻的上一项',''))
      for(const [i,v] of choices.entries()){
        anchor.add(new Option(layerTitle(v.layer)+' · '+(v.effect.key||motionLabels[v.effect.type])+' ('+(a.trigger==='after'?v.end:v.start)+' ms)',i))
        if(a.relativeTo&&v.effect.key===a.relativeTo)anchor.value=String(i)
      }
      if(a.relativeTo&&anchor.value==='')anchor.add(new Option(a.relativeTo,'external',true,true))
      anchor.onchange=safely(()=>{
        if(anchor.value==='external')return
        const source=anchor.value===''?null:choices[Number(anchor.value)]
        mutate(()=>change(({effect,list})=>{
          delete effect.at
          if(!source){delete effect.relativeTo;return}
          const prior=list.find(item=>item.layer.id===source.layer.id&&item.index===source.index)
          prior.effect.key??=uid()
          effect.relativeTo=prior.effect.key
        }))
      })
    }
  }
  numeric(ed,'持续时间（毫秒）',a,'duration',a.duration||500,1,3600000)
  if(a.at!==undefined){
    numeric(ed,'本步起点（毫秒）',a,'at',a.at,0,2147483647)
    action(ed,'恢复相对计时',()=>mutate(()=>delete a.at),'full ghost')
  }else numeric(ed,'延迟（毫秒）',a,'delay',a.delay||0,0,3600000)
}
function refreshMotionCopies(layers,refs){
  const list=motionList(layers),keys=new Map(),components=new Map()
  if(!list.some(v=>v.effect.key||v.effect.relativeTo))return
  for(const [old,id] of refs)if(byId(layers,id)?.type==='use')components.set(old+'/',id+'/')
  for(const {effect:a} of list)if(a.key){
    const id=uid()
    keys.set(a.key,id);a.key=id
  }
  const tail=motionList(activePage.layers).at(-1)?.order??-1
  for(const [i,{effect:a}] of list.entries()){
    a.order=tail+i+1
    if(!a.relativeTo)continue
    if(keys.has(a.relativeTo))a.relativeTo=keys.get(a.relativeTo)
    else for(const [before,after] of components)if(a.relativeTo.startsWith(before)){
      a.relativeTo=after+a.relativeTo.slice(before.length)
      break
    }
  }
}
function motionReferenceInUse(layers){
  const ids=new Set()
  for(const layer of layers){
    ids.add(layer.id)
    const compiled=byId(activePage.layers,layer.id)
    if(compiled)walk(compiled.children,l=>ids.add(l.id))
  }
  const list=motionList(activePage.layers)
  const keys=new Set(list.filter(v=>ids.has(v.layer.id)).map(v=>v.effect.key).filter(Boolean))
  return list.some(v=>!ids.has(v.layer.id)&&keys.has(v.effect.relativeTo))
}
