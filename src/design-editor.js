function commitDesign(patch){
  const next=updateDesign(project,patch)
  mutate(()=>project=next,true)
}
function editDesignDefaults(){
  ed.replaceChildren()
  heading('编辑共享设计')
  help('可同时修改设计变量、样式与组件。应用后，实例仍保留已覆盖的属性。删除被引用的名称会取消整次更新。')
  const input=node('textarea',ed)
  input.className='code';input.setAttribute('aria-label','共享设计 JSON')
  const defaults={tokens:project.design?.tokens||{},styles:project.design?.styles||{},components:project.components||{}}
  input.value=JSON.stringify(defaults,null,2)
  const bar=row()
  action(bar,'取消',edit)
  action(bar,'应用共享设计',()=>{
    const next=designMap(JSON.parse(input.value),'共享设计')
    for(const key of Object.keys(defaults)){
      designMap(next[key],key)
      for(const name of Object.keys(defaults[key]))if(!Object.hasOwn(next[key],name))next[key][name]=null
      if(key==='styles')for(const [name,style] of Object.entries(next[key]))if(style&&Object.hasOwn(defaults.styles,name)){
        for(const k of Object.keys(defaults.styles[name]))if(!Object.hasOwn(style,k))style[k]=null
      }
    }
    if(Object.keys(next).some(k=>!Object.hasOwn(defaults,k)))throw Error('此处只接受 tokens、styles 和 components')
    commitDesign(next)
  },'accent')
}
function editLocalDesign(t){
  const shared=!t,slideId=slideNow().id
  const prefix=shared?'master/':t.id+'/',local=(shared?slideNow().masterOverrides:t.overrides)||{}
  const targets=new Map()
  walk(shared?activePage.layers:byId(activePage.layers,t.id)?.children,l=>{
    if(l.id.startsWith(prefix))targets.set(l.id.slice(prefix.length),l)
  })
  if(!targets.size)return
  const section=node('details',ed)
  section.className='localDesign';section.open=!shared
  node('summary',section,shared?'只改本页母版':'只改这个实例')
  const select=field(section,'内部对象','select','',null,{values:{}})
  select.id='overrideTarget'
  for(const [id,l] of targets)select.add(new Option((Object.hasOwn(local,id)?'● ':'')+id+' · '+layerTitle(l),id))
  select.value=Object.keys(local).find(k=>targets.has(k))||[...targets].find(([k,l])=>l.type==='text')?.[0]||select.value
  const form=node('div',section)
  function savePatch(overrides){
    commitDesign(shared?{masters:[{slideId,overrides}]}:{instances:[{slideId,objectId:t.id,overrides}]})
  }
  function build(){
    form.replaceChildren()
    const key=select.value,l=targets.get(key),fields=Object.hasOwn(local,key)?local[key]:{}
    const edits=[]
    function input(name,label,type='text'){
      const initial=fields[name]??l[name]
      const control=field(form,label,type,initial,null,{rows:2})
      control.id='override-'+name
      edits.push([name,control,control.value])
      if(Object.hasOwn(fields,name))action(form,'恢复默认'+label,()=>savePatch({[key]:{[name]:null}}),'full ghost')
    }
    if(l.type==='text'){
      if(!shared&&dataBinding(slideNow(),l.id))help('此文案已绑定数据。请从数据绑定面板刷新。',form)
      else if(!l.runs)input('text','文案','textarea')
      input('size','字号')
    }
    if(['text','rect','ellipse','path','line'].includes(l.type))input('color','颜色')
    input('opacity','不透明度')
    help('只保存有变化的项。颜色、字号等可填 $变量名。不透明度取 0 到 1。',form)
    const bar=row(form)
    action(bar,'应用局部修改',()=>{
      const changes={}
      for(const [name,control,initial] of edits){
        if(initial===control.value)continue
        const raw=name==='text'?control.value:control.value.trim()
        if(!raw&&name!=='text')throw Error('请填写属性或恢复默认值')
        changes[name]=raw.startsWith('$')||['text','color'].includes(name)?raw:Number(raw)
      }
      if(!Object.keys(changes).length)return notify('没有新的修改')
      savePatch({[key]:changes})
    },'accent').id='applyLocalDesign'
    if(Object.keys(fields).length)action(bar,'重置此对象',()=>savePatch({[key]:null}))
  }
  select.onchange=build;build()
  if(Object.keys(local).length)action(section,shared?'恢复整页母版':'重置整个实例',()=>savePatch(null),'full ghost')
}
