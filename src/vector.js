// Expand local drawing references from the inert input before mounting.
// No <use>, external reference, event handler or script enters the live DOM.
const svgNS='http://www.w3.org/2000/svg'
const svgTags=new Set('svg g path rect ellipse circle line polyline polygon text defs linearGradient radialGradient stop title desc'.split(' '))
const svgProps=new Set('viewBox width height x y x1 x2 y1 y2 cx cy r rx ry d points transform preserveAspectRatio fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray fill-opacity stroke-opacity opacity color offset id class display stop-color stop-opacity font-size font-family font-weight font-style letter-spacing text-anchor'.split(' '))
const vectorOrigins=new WeakMap()
function copyVector(input,report,sources,root){
  const ids=new Map(),links=new WeakMap(),errors=new Set()
  let budget=20000
  function notice(el,message){
    const info=links.get(el)
    if(info&&!info.warnings.includes(message))info.warnings.push(message)
    if(!errors.has(message)){errors.add(message);report(message)}
  }
  function index(el,path,depth=0){
    if(depth>64||--budget<0)throw Error('SVG 节点过多或嵌套过深')
    if(sources){
      const item=el===input&&root?root:{id:el.dataset?.id||el.id||path,path,tag:el.localName,outputs:[],warnings:[]}
      if(item!==root)sources.push(item)
      links.set(el,item)
    }
    if(el.id){
      if(!ids.has(el.id))ids.set(el.id,el)
      else{ids.set(el.id,null);notice(el,'SVG 定义 ID 重复，已略过有歧义的引用')}
    }
    if(!svgTags.has(el.localName)&&!['symbol','use'].includes(el.localName))return
    let i=0
    for(const child of el.children)index(child,path+'/'+(++i),depth+1)
  }
  index(input,root?.path||'svg')
  budget=20000
  const ancestors=new Set()
  const gradients=new Set(['linearGradient','radialGradient'])
  function build(src,depth=0,instance=false,viewport=null){
    if(--budget<0||depth>64)throw Error('SVG 展开超过 20000 个节点或 64 层')
    const tag=src.localName
    if(tag==='symbol'&&!viewport)return
    if(!svgTags.has(tag)&&tag!=='symbol'&&tag!=='use'){notice(src,'SVG 已略过 '+tag);return}
    const el=document.createElementNS(svgNS,tag==='use'?'g':tag==='symbol'?'svg':tag)
    const info=links.get(src)
    vectorOrigins.set(el,{info,key:!instance&&src.dataset?.id||undefined,name:src.id||undefined})
    function put(key,value){
      if(['mask','clip-path','filter','marker-start','marker-mid','marker-end','fill-rule','vector-effect','stroke-dashoffset'].includes(key))notice(src,'SVG 已略过 '+key)
      if(!svgProps.has(key)||key==='id'&&instance)return
      if(tag==='use'&&['x','y','width','height'].includes(key))return
      if(/url\s*\(|\\|var\(|image-set/i.test(value)){
        const id=value.match(/^url\(["']?#([\w.-]+)["']?\)$/)?.[1]
        if(!id||!gradients.has(ids.get(id)?.localName)||!['fill','stroke'].includes(key)){
          notice(src,'SVG 已略过外部或无法解析的绘制引用');return
        }
      }
      el.setAttribute(key,value)
    }
    for(const a of src.attributes)put(a.name,a.value)
    for(const k of src.style||[])put(k,src.style.getPropertyValue(k))
    if(viewport)for(const name of ['x','y','width','height']){
      const value=viewport.getAttribute(name)
      if(value!=null&&/^-?(?:\d+\.?\d*|\.\d+)(?:px|%)?$/.test(value.trim()))el.setAttribute(name,value)
      else if(value!=null)notice(viewport,'SVG use 的位置与尺寸仅支持数字、px 或百分比')
    }
    if(tag==='use'){
      const href=src.getAttribute('href')??src.getAttribute('xlink:href')??''
      if(!/^#[^\s#]+$/.test(href)){notice(src,'SVG use 只支持同一文件内的 #id');return}
      const ref=ids.get(href.slice(1))
      if(!ref||!['path','g','rect','circle','ellipse','polygon','polyline','line','text','use','svg','symbol'].includes(ref.localName)){
        notice(src,'SVG use 的目标缺失、重复或不支持');return
      }
      if(ancestors.has(ref)){notice(src,'SVG use 引用成环，已停止展开');return}
      if(ancestors.size>=24)throw Error('SVG use 超过 24 层引用')
      ancestors.add(ref)
      const nested=['symbol','svg'].includes(ref.localName)
      const child=build(ref,depth+1,true,nested?src:null)
      ancestors.delete(ref)
      if(!child)return
      if(!nested){
        const nums=['x','y'].map(k=>(src.getAttribute(k)||'0').trim())
        if(!nums.every(v=>/^-?(?:\d+\.?\d*|\.\d+)(?:px)?$/.test(v))){notice(src,'SVG use 引用普通形状时位置仅支持数字或 px');return}
        const shift='translate('+nums.map(parseFloat).join(' ')+')'
        el.setAttribute('transform',((el.getAttribute('transform')||'')+' '+shift).trim())
      }
      el.append(child)
      if(info)info.reference=links.get(ref)?.path
      return el
    }
    if(['text','title','desc'].includes(tag)){
      if(tag==='text'&&src.children.length)notice(src,'SVG text 内部格式已合并为可编辑文字')
      el.textContent=src.textContent
    }else for(const child of src.children){
      if(tag==='defs'&&!gradients.has(child.localName))continue
      if(instance&&child.localName==='defs')continue
      const c=build(child,depth+1,instance)
      if(c)el.append(c)
    }
    return el
  }
  const result=build(input)
  // Gradients declared inside a symbol still use the owner's coordinate space.
  const extra=document.createElementNS(svgNS,'defs')
  const copied=new Set(Array.from(result.querySelectorAll('linearGradient,radialGradient'),v=>v.id))
  for(const [id,src] of ids)if(gradients.has(src?.localName)&&!copied.has(id))extra.append(build(src))
  if(extra.children.length)result.append(extra)
  return result
}
function pathCommands(d){
  if(typeof d!=='string'||!d.trim()) throw Error('路径为空')
  const p=SvgPath(d).abs().unshort().unarc()
  if(p.err) throw Error('SVG 路径语法错误')
  p.iterate((s,i,x,y)=>{
    if(s[0]==='H') return [['L',s[1],y]]
    if(s[0]==='V') return [['L',x,s[1]]]
  })
  if(!p.segments.length||p.segments.some(a=>!['M','L','C','Q','Z'].includes(a[0])||!a.slice(1).every(Number.isFinite))) throw Error('SVG 路径命令有误')
  return p.segments
}
function pathFor(el){
  const num=k=>el[k]?.baseVal?.value||0
  const x=num('x'),y=num('y'),w=num('width'),h=num('height')
  switch(el.localName){
    case 'path': return el.getAttribute('d')
    case 'rect':{
      const r=Math.min(w/2,num('rx')||num('ry')),s=Math.min(h/2,num('ry')||r)
      if(!r||!s) return 'M'+x+' '+y+'h'+w+'v'+h+'h'+(-w)+'Z'
      const arc='a'+r+' '+s+' 0 0 1 '
      return 'M'+(x+r)+' '+y+'h'+(w-2*r)+arc+r+' '+s+'v'+(h-2*s)+arc+(-r)+' '+s+'h'+(2*r-w)+arc+(-r)+' '+(-s)+'v'+(2*s-h)+arc+r+' '+(-s)+'Z'
    }
    case 'circle':case 'ellipse':{
      const cx=num('cx'),cy=num('cy'),rx=num('r')||num('rx'),ry=num('r')||num('ry')
      const arc='a'+rx+' '+ry+' 0 1 0 '
      return 'M'+(cx-rx)+' '+cy+arc+rx*2+' 0'+arc+(-rx*2)+' 0Z'
    }
    case 'line':return 'M'+num('x1')+' '+num('y1')+'L'+num('x2')+' '+num('y2')
    case 'polygon':case 'polyline':return 'M'+el.getAttribute('points')+(el.localName==='polygon'?'Z':'')
  }
}
function parseColor(value){
  // Browser normalization handles named, alpha, HSL and modern CSS colors.
  const c=parseColor.c??=canvasOf(1,1).getContext('2d',{willReadFrequently:true})
  c.clearRect(0,0,1,1);c.fillStyle='#000000';c.fillStyle=value
  if(/^#[0-9a-f]{6}$/i.test(c.fillStyle)) return {color:c.fillStyle,opacity:1}
  c.fillRect(0,0,1,1)
  const [r,g,b,a]=c.getImageData(0,0,1,1).data
  return {color:'#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join(''),opacity:a/255}
}
function vectorTree(svg,box,warn,prefix,location=box){
  const defs=new Map(),paintSources=new Map()
  function locate(info,id,b){
    if(!info)return
    const bounds={x:location.x+b.x,y:location.y+b.y,w:b.w,h:b.h}
    info.box??=bounds
    ;(info.instances??=[]).push({id,...bounds})
  }
  for(const g of svg.querySelectorAll('linearGradient,radialGradient')){
    const stops=Array.from(g.querySelectorAll('stop'),s=>{
      const style=getComputedStyle(s),color=parseColor(style.stopColor)
      return {...color,at:clamp(s.offset.baseVal),opacity:color.opacity*Number(style.stopOpacity)}
    })
    const radial=g.localName==='radialGradient'
    if(stops.length<2) continue
    const angle=radial?0:90+Math.atan2(g.y2.baseVal.value-g.y1.baseVal.value,g.x2.baseVal.value-g.x1.baseVal.value)*180/Math.PI
    paintSources.set(g.id,[g,...g.querySelectorAll('stop')].map(v=>vectorOrigins.get(v)?.info).filter(Boolean))
    defs.set(g.id,{type:radial?'radial':'linear',angle,stops})
  }
  let count=0
  const origin=svg.getBoundingClientRect()
  function read(el){
    const style=getComputedStyle(el),tag=el.localName
    if(['defs','title','desc','linearGradient','radialGradient'].includes(tag)||style.display==='none') return null
    const {info,key,name}=vectorOrigins.get(el)||{}
    const base={id:key||prefix+'-'+(++count),name,opacity:Number(style.opacity)}
    if(info)base.sourceRefs=[info]
    if(tag==='g'||tag==='svg'){
      const children=Array.from(el.children,read).filter(Boolean)
      if(!children.length) return null
      const b=bounds(children.flatMap(c=>boxCorners(c)))
      locate(info,base.id,b)
      for(const c of children){c.x-=b.x;c.y-=b.y}
      return {...base,...b,type:'group',children}
    }
    // getCTM stops at the nearest SVG viewport. Nested symbols can have
    // distinct viewBoxes, so use a common origin for every descendant.
    const ctm=el.getScreenCTM()
    if(!ctm)return null
    const m=new DOMMatrix().translate(-origin.left,-origin.top).multiply(ctm),r=el.getBBox()
    if(!m.is2D||Math.abs(m.a*m.d-m.b*m.c)<1e-12){warn('SVG 图形的变换退化，已略过');return null}
    const corners=[[0,0],[r.width,0],[0,r.height],[r.width,r.height]].map(([u,v])=>transformPoint(m,u+r.x,v+r.y))
    const b=bounds(corners)
    b.w=Math.max(b.w,.01);b.h=Math.max(b.h,.01)
    locate(info,base.id,b)
    const paint=parseColor(style.fill),line=parseColor(style.stroke)
    const reference=value=>value.match(/#([^'")]+)['"]?\)/)?.[1]
    const fillId=reference(style.fill),strokeId=reference(style.stroke)
    const gradient=defs.get(fillId),strokeGradient=defs.get(strokeId)
    for(const id of new Set([fillId,strokeId]))if(id&&paintSources.has(id))(base.sourceRefs??=[]).push(...paintSources.get(id))
    const stroke=style.stroke==='none'||!parseFloat(style.strokeWidth)?undefined:{
      color:strokeGradient?.stops[0].color||line.color,gradient:strokeGradient,width:parseFloat(style.strokeWidth)*Math.hypot(m.a,m.b),
      opacity:(strokeGradient?1:line.opacity)*Number(style.strokeOpacity),dash:style.strokeDasharray!=='none'?'dash':'solid',cap:style.strokeLinecap}
    if(tag==='text'){
      const sx=Math.hypot(m.a,m.b),sy=Math.hypot(m.c,m.d),size=parseFloat(style.fontSize)*sy
      if(!el.textContent.trim())return null
      if(Math.abs(m.a*m.c+m.b*m.d)>.00001||Math.abs(sx-sy)>.001)warn('SVG 文字的倾斜或非等比缩放已近似，保留可改文字')
      const center=transformPoint(m,r.x+r.width/2,r.y+r.height/2)
      const w=r.width*sx+2,h=Math.max(r.height*sy,size*1.3)
      return {...base,x:center.x-w/2,y:center.y-h/2,w,h,rotate:Math.atan2(m.b,m.a)*180/Math.PI,flipV:m.a*m.d-m.b*m.c<0,
        type:'text',text:el.textContent,color:paint.color,size,spacing:(parseFloat(style.letterSpacing)||0)*sx,
        font:style.fontFamily.split(',')[0].replace(/['"]/g,'').trim()||font,bold:Number(style.fontWeight)>=600,italic:style.fontStyle!=='normal',
        wrap:false,valign:'middle',gradient,stroke,fillOpacity:style.fill==='none'?0:Number(style.fillOpacity)*(gradient?1:paint.opacity)}
    }
    const path=pathFor(el)
    if(!path) return null
    const p=SvgPath(path).abs().unshort().unarc().matrix([m.a,m.b,m.c,m.d,m.e-b.x,m.f-b.y]).round(5)
    if(p.err) throw Error('SVG 路径语法错误')
    return {...base,...b,type:'path',d:p.toString(),viewW:b.w,viewH:b.h,stroke,color:paint.color,
      gradient,fillOpacity:style.fill==='none'?0:Number(style.fillOpacity)*paint.opacity}
  }
  const children=Array.from(svg.children,read).filter(Boolean)
  if(!children.length) throw Error('SVG 中没有可转换的图形')
  return {type:'group',...box,name:svg.querySelector('title')?.textContent||'SVG 图形',children}
}
function importSVG(text){
  const template=document.createElement('template')
  template.innerHTML=text.trim()
  const input=template.content.firstElementChild
  if(input?.localName!=='svg') throw Error('请选择 SVG 文件')
  const warnings=[],sources=[]
  const svg=copyVector(input,msg=>warnings.push(msg),sources)
  const view=svg.viewBox.baseVal
  const w=view.width||Number.parseFloat(svg.getAttribute('width'))||320
  const h=view.height||Number.parseFloat(svg.getAttribute('height'))||240
  const scale=Math.min(780/w,480/h,1)
  if(!view.width) svg.setAttribute('viewBox','0 0 '+w+' '+h)
  svg.setAttribute('width',w*scale);svg.setAttribute('height',h*scale)
  const host=document.createElement('div')
  host.style.cssText='position:fixed;visibility:hidden;left:-20000px;top:0'
  host.attachShadow({mode:'closed'}).append(svg)
  document.body.append(host)
  try{
    const layer=vectorTree(svg,{x:(W-w*scale)/2,y:(H-h*scale)/2,w:w*scale,h:h*scale},msg=>warnings.push(msg),uid())
    layer.id=uid()
    sources[0].outputs.push(layer.id)
    sources[0].box={x:layer.x,y:layer.y,w:layer.w,h:layer.h}
    walk([layer],l=>{
      for(const source of l.sourceRefs||[])source.outputs.push(l.id)
      delete l.sourceRefs
    })
    for(const info of sources)if(!info.outputs.length)info.omitted=info.warnings[0]||'定义或无可见输出'
    return {layer,warnings,sources}
  }catch(e){throw Error([e.message,...warnings].join('。'))}
  finally{host.remove()}
}
// Affine shear is representable with editable path coordinates. Convert only
// geometric shapes; bitmap and text pixels still use the selected export policy.
function canBakePath(l){
  return l.matrix?.length===6&&['rect','ellipse','path'].includes(l.type)&&!l.gradient
}
function bakePath(l){
  let source=l.d
  if(l.type!=='path'){
    const s=document.createElementNS(svgNS,l.type)
    for(const [key,n] of Object.entries({width:l.w,height:l.h,cx:l.w/2,cy:l.h/2,rx:l.type==='ellipse'?l.w/2:l.radius||0,ry:l.type==='ellipse'?l.h/2:l.radius||0})) s.setAttribute(key,n)
    source=pathFor(s)
  }
  const b=bounds(boxCorners(l)),m=localMatrix(l).scale(l.w/(l.viewW||l.w),l.h/(l.viewH||l.h))
  const d=SvgPath(source).abs().unshort().unarc().matrix([m.a,m.b,m.c,m.d,m.e-b.x,m.f-b.y]).round(5).toString()
  return {...l,...b,type:'path',d,commands:pathCommands(d),viewW:b.w,viewH:b.h,matrix:undefined,rotate:0,flipH:false,flipV:false}
}
