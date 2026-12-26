// The editable source keeps a definition and small, instance-local patches.
// Only the resolved copy goes to geometry, preview and all exporters.
const designTextFields=new Set(['text','font','size','bold','italic','align','spacing','leading','wrap'])
const designFields=new Set([...designTextFields,'x','y','w','h','rotate','opacity','color','fillOpacity','radius','accent','ink','stroke','shadow','gradient','palette'])
const literalFields=new Set(['text','name','id','type','jump','href','src','pictureFill','d','formula','html','css','javascript','poster','component','from','to','morph','style'])
function designMap(value,label){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error(label+' 应为对象')
  for(const k of Object.keys(value))if(!k.trim()||['__proto__','prototype','constructor'].includes(k))throw Error(label+' 含无效名称 '+k)
  return value
}
function designToken(p,value,path){
  const tokens=p.design?.tokens,seen=new Set()
  while(typeof value==='string'&&value.startsWith('$')){
    const k=value.slice(1)
    if(!Object.hasOwn(tokens||{},k))throw Error('找不到设计变量 $'+k)
    if(seen.size>=64||seen.has(k))throw Error('设计变量循环引用或层数过多 '+[...seen,k].join(' → '))
    seen.add(k)
    if(path)path.push(k)
    value=tokens[k]
  }
  return value
}
function designStyle(p,name,origins){
  const styles=p.design?.styles||{},names=[],merged={}
  while(name!=null){
    if(typeof name!=='string'||!Object.hasOwn(styles,name))throw Error('找不到样式 '+name)
    if(names.includes(name)||names.length>=64)throw Error('样式循环引用或层数过多 '+[...names,name].join(' → '))
    names.push(name)
    name=designMap(styles[name],'样式 '+name).extends
  }
  for(const key of names.reverse())for(const [field,v] of Object.entries(styles[key])){
    if(field==='extends')continue
    if(['id','type','children','component','overrides','style'].includes(field))throw Error('样式 '+key+' 不能改变 '+field)
    merged[field]=v
    if(origins)origins[field]={source:'style',name:key}
  }
  return merged
}
function checkDesignGraph(p){
  if(p.design!=null)designMap(p.design,'design')
  for(const k of Object.keys(designMap(p.design?.tokens??{},'设计变量')))designToken(p,'$'+k)
  for(const k of Object.keys(designMap(p.design?.styles??{},'样式')))designStyle(p,k)
  const defs=designMap(p.components??{},'组件'),done=new Set()
  function visit(name,path=[]){
    if(!Object.hasOwn(defs,name))throw Error('找不到组件 '+name)
    if(path.includes(name)||path.length>20)throw Error('组件循环引用或层数过多 '+[...path,name].join(' → '))
    if(done.has(name))return
    const c=defs[name]
    if(!positive(c?.w)||!positive(c?.h)||!Array.isArray(c.layers))throw Error('组件 '+name+' 需要 w、h 和 layers')
    walk(c.layers,l=>{if(l.type==='use')visit(l.component,path.concat(name))})
    done.add(name)
  }
  for(const k of Object.keys(defs))visit(k)
}
function checkDesignField(l,key,value){
  if(!designFields.has(key)||value==null)throw Error('不支持覆盖 '+key)
  if(designTextFields.has(key)&&l.type!=='text'&&!(key!=='text'&&['chart','table','formula'].includes(l.type)))throw Error('此对象不能覆盖 '+key)
  if(key==='text'&&(l.runs||typeof value!=='string'))throw Error('只能覆盖纯文字内容')
  if(['wrap','italic','bold'].includes(key)&&typeof value!=='boolean')throw Error(key+' 应为布尔值')
}
function resolveDesign(layers,p,prefix='',options={}){
  let count=0
  function scope(base,owner,patch){
    return {base,owner,overrides:designMap(patch??{},owner+' 的覆盖'),used:new Set()}
  }
  function finish(local){
    for(const key of Object.keys(local.overrides))if(!local.used.has(key))throw Error('找不到覆盖目标 '+local.base+key+'，请检查对象 ID')
  }
  function expand(list,base,defs,scopes,depth){
    if(depth>32)throw Error('组合嵌套超过 32 层')
    if(!Array.isArray(list))throw Error('请提供 layers 数组')
    return list.map((raw,index)=>{
      if(++count>50000)throw Error('单页设计对象展开超过 50000 个')
      const id=raw.id&&base+raw.id,origin=options.trace?Object.create(null):null
      const l={...designStyle(p,raw.style,origin),...raw}
      if(origin)for(const k of Object.keys(raw)){
        if(!['id','type','children','component','style','overrides'].includes(k))
          origin[k]=defs.length?{source:'component',name:defs.at(-1)}:{source:prefix?'master':'object'}
      }
      if(id){
        // Inner defaults apply first. The outermost instance wins per field.
        for(let i=scopes.length-1;i>=0;i--){
          const local=scopes[i],key=id.slice(local.base.length)
          if(!Object.hasOwn(local.overrides,key))continue
          local.used.add(key)
          for(const [k,v] of Object.entries(designMap(local.overrides[key],'覆盖 '+id))){
            checkDesignField(l,k,v)
            l[k]=v
            if(origin)origin[k]={source:'override',owner:local.owner}
          }
        }
      }
      for(const key of ['id','from','to'])if(base&&l[key])l[key]=base+l[key]
      if(base&&layerEffects(l).some(a=>a?.key||a?.relativeTo)){
        const scoped=layerEffects(l).map(a=>({...a,...(a?.key?{key:base+a.key}:{}),...(a?.relativeTo?{relativeTo:base+a.relativeTo}:{})}))
        storeEffects(l,scoped)
      }
      for(const [key,value] of Object.entries(l)){
        if(literalFields.has(key)||typeof value!=='string'||!value.startsWith('$'))continue
        const tokens=origin?[]:null
        l[key]=designToken(p,value,tokens)
        if(origin)origin[key]={...origin[key],tokens}
      }
      if(options.trace&&id)options.trace.push({objectId:id,type:l.type,master:!!prefix,instances:scopes.map(s=>s.owner),fields:origin})
      if(l.type==='use'){
        const k=l.component
        if(!Object.hasOwn(p.components||{},k))throw Error('找不到组件 '+k)
        if(defs.includes(k)||defs.length>20)throw Error('组件循环引用或层数过多 '+defs.concat(k).join(' → '))
        const c=p.components[k],name=id||base+index
        const local=scope(name+'/',name,l.overrides)
        const children=expand(c.layers,local.base,defs.concat(k),scopes.concat(local),depth+1)
        finish(local)
        delete l.overrides
        return {name:k,viewW:c.w,viewH:c.h,w:c.w,h:c.h,...l,type:'group',children}
      }
      if(l.type==='group')l.children=expand(l.children,base,defs,scopes,depth+1)
      return l
    })
  }
  const shared=prefix?scope(prefix,'master',options.overrides):null
  const result=expand(layers,prefix,[],shared?[shared]:[],0)
  if(shared)finish(shared)
  return result
}
function hasMasterOverrides(s){return !!Object.keys(s.masterOverrides||{}).length}
function inspectDesign(input=project){
  const p=prepareProject(input)
  const slides=p.slides.map(s=>{
    const objects=[]
    if(p.master&&s.master!==false)resolveDesign(p.master,p,'master/',{trace:objects,overrides:s.masterOverrides})
    if(s.type==='canvas')resolveDesign(s.layers,p,'',{trace:objects})
    return {slideId:s.id,objects}
  })
  return {version:1,slides}
}
function mergeDesignFields(old,changes){
  const obj={...old}
  for(const [k,v] of Object.entries(designMap(changes,'修改')))if(v===null)delete obj[k];else obj[k]=copyTree(v)
  return obj
}
function mergeDesignMap(old,changes){
  if(changes===null)return {}
  const obj={...old}
  for(const [k,v] of Object.entries(designMap(changes,'修改'))){
    if(v===null){delete obj[k];continue}
    const fields=mergeDesignFields(Object.hasOwn(obj,k)?obj[k]:{},v)
    if(Object.keys(fields).length)obj[k]=fields
    else delete obj[k]
  }
  return obj
}
function updateDesign(input,patch){
  const p=prepareProject(input),keys=['tokens','styles','components','master','masters','instances']
  for(const k of Object.keys(designMap(patch,'设计更新')))if(!keys.includes(k))throw Error('未知设计更新 '+k)
  if(patch.tokens!==undefined||patch.styles!==undefined)p.design??={}
  if(patch.tokens!==undefined)p.design.tokens=mergeDesignFields(p.design.tokens,patch.tokens)
  if(patch.styles!==undefined)p.design.styles=mergeDesignMap(p.design.styles,patch.styles)
  if(patch.components!==undefined)p.components=mergeDesignFields(p.components,patch.components)
  if(patch.master!==undefined){
    if(!Array.isArray(patch.master))throw Error('请提供共享母版图层数组')
    p.master=copyTree(patch.master)
  }
  for(const kind of ['instances','masters']){
    if(!Object.hasOwn(patch,kind))continue
    if(!Array.isArray(patch[kind]))throw Error(kind+' 应为数组')
    const perPage=kind==='masters',field=perPage?'masterOverrides':'overrides',seen=new Set()
    for(const change of patch[kind]){
      const valid=perPage?['slideId','overrides']:['slideId','objectId','overrides']
      if(Object.keys(designMap(change,'实例更新')).some(k=>!valid.includes(k)))throw Error('实例更新字段有误')
      const s=p.slides.find(s=>s.id===change.slideId)
      const dest=perPage?s:s?.type==='canvas'?byId(s.layers,change.objectId):null
      if(!s||!dest||(!perPage&&dest.type!=='use')||(perPage&&(!p.master?.length||s.master===false)))throw Error('找不到活动母版或组件实例 '+change.slideId+' / '+(change.objectId||'master'))
      if(seen.has(dest))throw Error('请合并同一实例的修改')
      seen.add(dest)
      const merged=mergeDesignMap(dest[field],change.overrides)
      if(Object.keys(merged).length)dest[field]=merged
      else delete dest[field]
    }
  }
  ensureValid(p)
  return p
}

// An appended project owns its defaults. References follow the new names even
// if both decks currently have identical definitions and diverge later.
function scopedNames(existing,added){
  const taken=new Set(Object.keys(existing||{})),names=new Map()
  for(const k of Object.keys(added||{})){
    let name=k,n=1
    while(taken.has(name))name=k+'-'+(++n)
    taken.add(name);names.set(k,name)
  }
  return names
}
function appendDesign(next,incoming,resources){
  // These names also configure the destination deck implicitly (even when absent).
  const themeSlots=['paper','headingFont','bodyFont','dk1','dk2','lt1','lt2','hlink','folHlink','accent1','accent2','accent3','accent4','accent5','accent6']
  const tokens=scopedNames({...Object.fromEntries(themeSlots.map(k=>[k,null])),...next.design?.tokens},incoming.design?.tokens)
  const styles=scopedNames(next.design?.styles,incoming.design?.styles)
  const components=scopedNames(next.components,incoming.components)
  const token=v=>typeof v==='string'&&v.startsWith('$')&&tokens.has(v.slice(1))?'$'+tokens.get(v.slice(1)):v
  function rename(l){
    resources(l)
    if(styles.has(l.style))l.style=styles.get(l.style)
    if(l.type==='use')l.component=components.get(l.component)
    for(const k of Object.keys(l))if(!literalFields.has(k))l[k]=token(l[k])
    if(l.flow&&typeof l.flow==='object')for(const k of ['gap','padding'])if(Object.hasOwn(l.flow,k))l.flow[k]=token(l.flow[k])
    for(const patch of Object.values(l.overrides||{}))for(const key of Object.keys(patch)){
      if(!literalFields.has(key))patch[key]=token(patch[key])
    }
  }
  if(tokens.size||styles.size)next.design??={}
  if(tokens.size){
    next.design.tokens??={}
    for(const [key,name] of tokens)next.design.tokens[name]=copyTree(token(incoming.design.tokens[key]))
  }
  if(styles.size){
    next.design.styles??={}
    for(const [key,name] of styles){
      const style=copyTree(incoming.design.styles[key])
      if(style.extends)style.extends=styles.get(style.extends)
      rename(style)
      next.design.styles[name]=style
    }
  }
  if(components.size){
    next.components??={}
    for(const [key,name] of components){
      const def=copyTree(incoming.components[key])
      walk(def.layers,rename)
      next.components[name]=def
    }
  }
  function shared(s){
    const layers=copyTree(incoming.master)
    walk(layers,(l,parent)=>{
      if(!parent)l.locked=true
      if(l.id&&Object.hasOwn(s.masterOverrides||{},l.id))Object.assign(l,copyTree(s.masterOverrides[l.id]))
      if(l.id&&l.type==='use'&&s.masterOverrides){
        const prefix=l.id+'/'
        const local=Object.fromEntries(Object.entries(s.masterOverrides).filter(([k])=>k.startsWith(prefix)).map(([k,v])=>[k.slice(prefix.length),v]))
        if(Object.keys(local).length)l.overrides=mergeDesignMap(l.overrides,local)
      }
      for(const k of ['id','from','to'])if(l[k])l[k]='master/'+l[k]
    })
    return layers
  }
  return {rename,shared,background:color=>token(color??(tokens.has('paper')?'$paper':'#FFFFFF'))}
}
