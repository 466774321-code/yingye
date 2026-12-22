const styles = {
  pine: ['松石', '#f5f6ee', '#112f2e', '#287969'],
  blue: ['靛蓝', '#f2f5ff', '#111c47', '#435de1'],
  clay: ['陶土', '#fff4e9', '#44251d', '#b64825']
}
const kinds = {auto:'自动选择',cover:'封面',story:'图文',focus:'重点',chart:'柱状图',end:'收尾',canvas:'自由画布',html:'网页设计'}
const demo = {name:'山野取景指南',theme:'pine',slides:[
  {type:'cover',title:'山野取景指南',body:'风光摄影实践课',image:'lake'},
  {type:'story',title:'给远山找一个前景',body:'把近处的树留在画面边缘，让山谷从树梢之间延伸到雪峰。\n\n向左右各走几步，观察树枝在哪个位置刚好让出山顶。',image:'valley'},
  {type:'focus',title:'同一个机位，拍三张',body:'第一张保留脚下的草地，第二张让山脊占满画面，第三张只拍山顶的一束光。回看时，你的视线先落在哪里？'},
  {type:'chart',title:'给清晨的拍摄留出一小时',body:'拍摄练习时间分配（分钟）',data:[['选机位',10],['试构图',15],['等光拍摄',25],['回看',10]]},
  {type:'end',title:'明早，去等第一束光',body:'带回一张能看出光从哪里来的照片。',image:'dawn'}
]}
const promptText = `请根据我提供的主题和素材写一份中文演示，只返回 JSON。格式示例 {"name":"项目名称","theme":"pine","slides":[{"type":"cover","title":"标题","body":"副标题"},{"type":"story","title":"一句话结论","body":"用具体材料解释结论。"},{"type":"chart","title":"比较结果","body":"指标和单位","data":[["甲",10],["乙",15]]},{"type":"end","title":"下一步","body":"具体行动"}]}。theme 选 pine、blue、clay。每页只讲一个观点，标题尽量在 16 字内，封面和结尾正文限 30 字，其他页正文建议 80 字以内。可用 focus 突出观点，或省略 type 自动选版。chart 仅用于有依据的 2 至 8 个非负数值，标签限 8 字，不编造数据。可用 notes 写演讲备注和来源。可选 image 为 lake 湖畔、valley 山谷、dawn 日出，仅在主题合适时使用。不要输出坐标、配色代码或 Markdown。`
const creativePrompt='作为演示设计师，围绕我提供的主题和真实材料创作整套演示。只输出 JSON，如 {"name":"项目","slides":[{"type":"canvas","bg":"#FFFFFF","notes":"讲稿","layers":[{"type":"text","id":"title","text":"标题","x":80,"y":72,"w":1060,"h":130,"size":76,"bold":true,"color":"#14182B"}]}]}。画布 1280×720，按从底至顶排列图层。每层需要 type、x、y、w、h，建议填写本页唯一 id 和 name。可选 rotate 角度、opacity 0~1、shadow:{x:0,y:6,blur:12,color:"#000000",opacity:0.2}、animation:{type:"fade",trigger:"click",duration:500}。矩形 rect、椭圆 ellipse、矢量 path（d 及 viewW、viewH），可设 radius、stroke:{color:"#1455AA",width:2}、gradient:{angle:110,stops:[{color:"#16325A",at:0},{color:"#6645DC",at:1}]}。text 可设 font、size、spacing、leading、align、bold、italic、underline、runs（含 text 和局部样式），艺术字可直接设 wordArt:"chrome"（也可用 neon、mirror、spectrum、vintage、ripple、puff），或用 glow:{radius:16,color:"#40E8F8",opacity:0.9}、reflection:{length:0.6,distance:2,opacity:0.4}、warp:"textWave1" 或 textPath:{d:"M20 80 Q250 0 460 80"}。空心字用 fillOpacity:0 与 stroke。image 使用项目图片名或内嵌 PNG/JPEG 的 src，fit 选 cover、contain、fill。group 含相对坐标的 children。chart 提供 data:[["甲",12],["乙",14]] 和 chartType:bar/line/pie，table 提供二维数组 rows。line 可选 from、to 指向同级对象 ID。相邻页同一元素设相同 morph 名，下页设 transition:"morph"。留心对齐、层次、全套节奏与中文换行。不要使用外部 URL 或编造事实。'
let current=0,project=assignIds(structuredClone(starterProject||designStudy))
const typeOf = (s,i) => s.type && s.type !== 'auto' ? s.type : s.data?.length ? 'chart' : i===0 ? 'cover' : s.image ? 'story' : 'focus'
function autoPage(s,i,theme){
  const [,paper,ink,accent] = styles[theme]
  const type = typeOf(s,i)
  const photo = !!s.image
  const hero = ['cover','end'].includes(type)
  const dark = hero || (type==='focus' && !photo)
  const fg = dark ? paper : ink
  const result = {type,bg:dark?ink:paper,items:[],issues:[]}
  function text(role,value,x,y,w,h,max,min,color=fg){
    if(!value) return 0
    const bold = role==='Title'
    let size = max, lines
    while(true){
      lines = wrap(value,w,size,bold)
      const fits = lines.length*size*1.38<=h && lines.every(l=>ctx.measureText(l).width<=w*.98)
      if(fits) break
      if(size<=min){
        result.issues.push((bold?'标题':'正文')+'过长，请精简或拆页')
        break
      }
      size-=2
    }
    result.items.push({role,lines,x,y,w,h,size,color,bold})
    return lines.length*size*1.38
  }
  if(!s.title?.trim()) result.issues.push('请填写标题')
  if(photo && type!=='chart'){
    result.photo = hero ? {x:0,y:0,w:1280,h:720,shade:true} : {x:660,y:0,w:620,h:720}
  }
  if(hero){
    const height = text('Title',s.title,78,0,1124,280,94,54)
    if(height) result.items[0].y = 520-height
    text('Subtitle',s.body,83,553,1110,105,32,24)
  }else if(type==='chart'){
    text('Title',s.title,74,55,1132,90,52,32)
    text('Subtitle',s.body,76,151,1128,74,26,22)
    if(!Array.isArray(s.data)||s.data.length<2||s.data.length>8||
      s.data.some(d=>!Array.isArray(d)||d.length!==2||typeof d[0]!=='string'||!d[0].trim()||[...d[0]].length>8||!Number.isFinite(d[1])||d[1]<0)){
      result.issues.push('请填写 2 至 8 组非负数据，每个标签最多 8 字')
    }else result.chart = {data:s.data,color:accent,ink}
  }else{
    const width = photo?515:1096
    const top = photo?142:178
    const height = text('Title',s.title,78,top,width,185,photo?50:68,34)
    text('Body',s.body,80,top+height+42,width,650-top-height-42,photo?27:34,24)
  }
  const layers=[]
  if(result.photo){
    const {shade,...box}=result.photo
    layers.push({id:'photo',type:'image',src:s.image,...box})
    if(shade) layers.push({id:'shade',name:'底部渐变',type:'rect',...box,gradient:{angle:0,stops:[
      {color:'#040D15',opacity:.86,at:0},{color:'#040D15',opacity:.45,at:.42},{color:'#040D15',opacity:0,at:.83}
    ]}})
  }
  for(const t of result.items){
    layers.push({id:t.role,type:'text',x:t.x,y:t.y,w:t.w,h:t.lines.length*t.size*1.38,leading:t.size*1.32,
      size:t.size,text:t.lines.join('\n'),wrap:false,bold:t.bold,color:t.color})
  }
  if(result.chart) layers.push({id:'chart',type:'chart',name:s.body||s.title,...result.chart,x:82,y:244,w:1118,h:414,size:21})
  return {layers,bg:result.bg,type,issues:result.issues}
}
const modes=['balanced','edit','visual']
function resolveDesign(layers,p,prefix='',stack=[]){
  return layers.map((raw,index)=>{
    let l=raw
    if(l.type==='use'){
      const k=l.component
      if(!Object.hasOwn(p.components||{},k)) throw Error('找不到组件 '+k)
      if(stack.includes(k)||stack.length>20) throw Error('组件循环引用')
      const c=p.components[k]
      l={type:'group',name:k,viewW:c.w,viewH:c.h,...l,children:c.layers}
      l.type='group'
      l.children=resolveDesign(l.children,p,(prefix+(l.id||index))+'/',stack.concat(k))
    }else if(l.type==='group') l={...l,children:resolveDesign(l.children,p,prefix,stack)}
    const merged={...(Object.hasOwn(p.design?.styles||{},l.style)?p.design.styles[l.style]:{}),...l}
    if(prefix) for(const key of ['id','from','to']) if(merged[key]) merged[key]=prefix+merged[key]
    for(const [key,value] of Object.entries(merged)){
      if(!['text','name','id','jump','href','src','pictureFill','d','formula','html','css','javascript','poster'].includes(key)&&typeof value==='string'&&value.startsWith('$')&&Object.hasOwn(p.design?.tokens||{},value.slice(1))) merged[key]=p.design.tokens[value.slice(1)]
    }
    return merged
  })
}
function layout(s,i,p=project){
  try{
    const raw=s.type==='html'?webLayout(s,p):s.type==='canvas'?s:autoPage(s,i,p.theme||'pine')
    if(s.type==='html'&&(!p.master||s.master===false)) return withInteractions(raw,s,p)
    const base=p.master&&s.master!==false?resolveDesign(p.master,p,'master/').map(l=>({...l,locked:true,master:true})):[]
    const own=s.type==='html'?raw.layers.map(editable):raw.layers
    const layers=base.concat(p.components||p.design?resolveDesign(own,p):own)
    const bg=raw.bg??p.design?.tokens?.paper??'#FFFFFF'
    const result=canvasLayout({type:raw.type,bg,layers},p)
    if(raw.sources)result.sources=raw.sources
    if(raw.issues) result.issues.push(...raw.issues)
    if(raw.warnings) result.warnings.push(...raw.warnings)
    return withInteractions(result,s,p)
  }catch(e){return {type:'canvas',bg:'#FFFFFF',layers:[],issues:[e.message],warnings:[]}}
}
function inspect(p){
  if(!p||!Object.hasOwn(styles,p.theme??'pine')||!Array.isArray(p.slides)||!p.slides.length||typeof p.name!=='string'||!p.name.trim()) throw Error('请检查 name、theme 和 slides')
  if(!modes.includes(p.mode??'balanced')) throw Error('导出模式无效')
  if(p.fonts&&(!Array.isArray(p.fonts)||p.fonts.some(f=>!validFont(f.name)||!/^data:[^,]+;base64,[a-zA-Z0-9+/=]+$/.test(f.data)))) throw Error('项目字体格式有误')
  const ids=new Set()
  return p.slides.flatMap((s,i)=>{
    const prefix='第 '+(i+1)+' 页 '
    if(!s||(typeof s.title!=='string'&&!['canvas','html'].includes(s.type))||!Object.hasOwn(kinds,s.type??'auto')||
      ['body','image','notes'].some(k=>s[k]!=null&&typeof s[k]!=='string')) return [prefix+'字段格式有误']
    if(s.direction!=null&&!Object.hasOwn(directionNames,s.direction)||!transitions.includes(s.transition??'none')||!positive(s.duration??600)||(s.duration??600)<1||(s.duration??600)>3600000) return [prefix+'转场格式有误']
    if(s.advance!=null&&(!Number.isFinite(s.advance)||s.advance<0||s.advance>3600000)) return [prefix+'自动换页等待时间应为 0 至 3600000 毫秒']
    if(s.advanceOnClick!==undefined&&typeof s.advanceOnClick!=='boolean')return [prefix+'单击换页设置应为布尔值']
    if(s.image&&!validPhoto(s.image,p)) return [prefix+'图片格式有误']
    if(s.data!=null&&typeOf(s,i)!=='chart') return [prefix+'含数据，请使用 chart']
    if(s.image&&typeOf(s,i)==='chart') return [prefix+'图表与配图请分别放置']
    if(s.id!=null){
      if(typeof s.id!=='string'||!s.id||ids.has(s.id))return [prefix+'页面 ID 无效或重复']
      ids.add(s.id)
    }
    const page=layout(s,i,p),issues=[...page.issues]
    walk(page.layers,l=>{
      if(l.jump!=null){
        if(l.type==='media')issues.push('媒体单击用于播放，请在其他对象上设置跳转')
        if(typeof l.jump!=='string'||!l.jump||!p.slides.some(other=>other?.id===l.jump))issues.push(layerTitle(l)+' 的跳转目标不存在')
      }
    })
    return issues.map(msg=>prefix+msg)
  })
}
function ensureValid(p){
  const errors=inspect(p)
  if(errors.length) throw Error(errors.join('\n'))
}
function warningsFor(p){
  return p.slides.flatMap((s,i)=>layout(s,i,p).warnings.map(w=>'第 '+(i+1)+' 页 '+w))
}
const fontCache=new Map()
async function prepareFonts(p){
  for(const f of p.fonts||[]){
    if(fontCache.get(f.name)?.src===f.data) continue
    if(!validFont(f.name)||!/^data:[^,]+;base64,[a-zA-Z0-9+/=]+$/.test(f.data)) throw Error('请检查字体数据')
    const bytes=fontBytes(f.data)
    const face=await new FontFace(f.name,bytes).load()
    if(fontCache.has(f.name)) document.fonts.delete(fontCache.get(f.name).face)
    document.fonts.add(face)
    fontCache.set(f.name,{face,src:f.data})
    webCache=new WeakMap()
  }
  await document.fonts.ready
}

// Resolve incoming themes and masters in their own scope. Keep HTML source
// editable where it has no extra master. Existing projects stay untouched.
async function appendProject(base,extra){
  const next=copyTree(base),incoming=copyTree(extra)
  ensureValid(next)
  ensureValid(incoming)
  const fonts=new Map((next.fonts||[]).map(f=>[f.name.toLowerCase(),f]))
  for(const f of incoming.fonts||[]){
    const old=fonts.get(f.name.toLowerCase())
    if(old&&old.data!==f.data)throw Error('两份工程使用了不同的同名字体文件，请先统一字体 '+f.name)
    if(!old)fonts.set(f.name.toLowerCase(),f)
    else if(f.embed)old.embed=true
  }
  if(fonts.size)next.fonts=Array.from(fonts.values())
  await prepareFonts(next)
  assignIds(next);assignIds(incoming)
  const names=new Set(next.slides.map(s=>s.id))
  const remap=new Map()
  for(const s of incoming.slides){
    let id=s.id
    while(names.has(id))id=uid()
    remap.set(s.id,id);names.add(id)
  }
  const assets=new Map(Object.entries(next.assets||{})),aliases=new Map()
  function useAsset(key,data){
    let name=key,n=1
    while((assets.get(name)??(Object.hasOwn(photos,name)?photos[name]:data))!==data)name=key+'-'+(++n)
    if(!Object.hasOwn(photos,name)||photos[name]!==data||assets.has(name))assets.set(name,data)
    aliases.set(key,name)
  }
  for(const [k,v] of Object.entries(incoming.assets||{})) useAsset(k,v)
  for(const [k,v] of Object.entries(photos)){
    if(!aliases.has(k)&&assets.has(k)&&assets.get(k)!==v)useAsset(k,v)
  }
  if(assets.size)next.assets=Object.fromEntries(assets)
  function remapLayer(layer){
    if(layer.jump)layer.jump=remap.get(layer.jump)??layer.jump
    for(const k of ['src','pictureFill','poster'])if(aliases.has(layer[k]))layer[k]=aliases.get(layer[k])
    delete layer.style
  }
  function updateWeb(s){
    const template=document.createElement('template')
    template.innerHTML=s.html
    for(const [attr,map] of [['data-slide',remap],['data-jump',remap],['data-picture-fill',aliases],['src',aliases]]){
      for(const el of template.content.querySelectorAll('['+attr+']')){
        const before=el.getAttribute(attr)
        if(map.has(before))el.setAttribute(attr,map.get(before))
      }
    }
    s.html=template.innerHTML
  }
  incoming.slides.forEach((s,i)=>{
    const includeMaster=s.master!==false&&incoming.master?.length
    if(s.type==='html'&&!includeMaster)updateWeb(s)
    else{
      if(s.type==='canvas'){
        const master=includeMaster?resolveDesign(incoming.master,incoming,'master/').map(l=>({...l,locked:true})):[]
        s.layers=master.concat(resolveDesign(s.layers,incoming))
        s.bg??=incoming.design?.tokens?.paper??'#FFFFFF'
      }else s=asCanvas(s,i,incoming)
      walk(s.layers,remapLayer)
    }
    s.master=false
    s.id=remap.get(s.id)
    next.slides.push(s)
  })
  ensureValid(next)
  return next
}
