// Only drawing primitives are copied from the inert input tree. In particular
// <use>, foreignObject, external styles, URLs, scripts and events never mount.
const svgNS='http://www.w3.org/2000/svg'
const svgTags=new Set('svg g path rect ellipse circle line polyline polygon text defs linearGradient radialGradient stop title desc'.split(' '))
const svgProps=new Set('viewBox width height x y x1 x2 y1 y2 cx cy r rx ry d points transform preserveAspectRatio fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray fill-opacity stroke-opacity opacity color offset id stop-color stop-opacity font-size font-family font-weight text-anchor'.split(' '))
function copyVector(input,report){
  const tag=input.localName
  if(!svgTags.has(tag)){report('SVG 已略过 '+tag);return}
  const el=document.createElementNS(svgNS,tag)
  function put(key,value){
    if(['mask','clip-path','filter'].includes(key)) report('SVG 已略过 '+key)
    if(!svgProps.has(key)) return
    if(/url|\\|var\(|image-set/i.test(value)&&!/^url\(["']?#[\w.-]+["']?\)$/.test(value)) return
    el.setAttribute(key,value)
  }
  for(const a of input.attributes) put(a.name,a.value)
  for(const k of input.style||[]) put(k,input.style.getPropertyValue(k))
  if(['text','title','desc'].includes(tag)) el.textContent=input.textContent
  else for(const child of input.children){
    const c=copyVector(child,report)
    if(c) el.append(c)
  }
  return el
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
function vectorTree(svg,box,warn,prefix){
  const defs=new Map()
  for(const g of svg.querySelectorAll('linearGradient,radialGradient')){
    const stops=Array.from(g.querySelectorAll('stop'),s=>{
      const style=getComputedStyle(s),color=parseColor(style.stopColor)
      return {...color,at:clamp(s.offset.baseVal),opacity:color.opacity*Number(style.stopOpacity)}
    })
    const radial=g.localName==='radialGradient'
    if(stops.length<2) continue
    const angle=radial?0:90+Math.atan2(g.y2.baseVal.value-g.y1.baseVal.value,g.x2.baseVal.value-g.x1.baseVal.value)*180/Math.PI
    defs.set(g.id,{type:radial?'radial':'linear',angle,stops})
  }
  let count=0
  function read(el){
    const style=getComputedStyle(el),tag=el.localName
    if(['defs','title','desc','linearGradient','radialGradient'].includes(tag)||style.display==='none') return null
    const base={id:prefix+'-'+(++count),name:el.id||undefined,opacity:Number(style.opacity)}
    if(tag==='g'){
      const children=Array.from(el.children,read).filter(Boolean)
      if(!children.length) return null
      const b=bounds(children.flatMap(c=>boxCorners(c)))
      for(const c of children){c.x-=b.x;c.y-=b.y}
      return {...base,...b,type:'group',children}
    }
    const m=DOMMatrix.fromMatrix(el.getCTM()),r=el.getBBox()
    const corners=[[0,0],[r.width,0],[0,r.height],[r.width,r.height]].map(([u,v])=>transformPoint(m,u+r.x,v+r.y))
    const b=bounds(corners)
    b.w=Math.max(b.w,.01);b.h=Math.max(b.h,.01)
    const paint=parseColor(style.fill),line=parseColor(style.stroke)
    const gradient=defs.get(style.fill.match(/#([^'")]+)['"]?\)/)?.[1])
    const strokeGradient=defs.get(style.stroke.match(/#([^'")]+)['"]?\)/)?.[1])
    const stroke=style.stroke==='none'?undefined:{
      color:strokeGradient?.stops[0].color||line.color,gradient:strokeGradient,width:parseFloat(style.strokeWidth)*Math.hypot(m.a,m.b),
      opacity:(strokeGradient?1:line.opacity)*Number(style.strokeOpacity),dash:style.strokeDasharray!=='none'?'dash':'solid',cap:style.strokeLinecap}
    if(tag==='text'){
      const size=parseFloat(style.fontSize)*Math.hypot(m.c,m.d)
      return {...base,...b,w:b.w+2,h:Math.max(b.h,size*1.3),type:'text',text:el.textContent,color:paint.color,size,
        font:style.fontFamily.split(',')[0].replace(/['"]/g,''),bold:Number(style.fontWeight)>=600,wrap:false,gradient,stroke,fillOpacity:style.fill==='none'?0:Number(style.fillOpacity)*(gradient?1:paint.opacity)}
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
  const warnings=[]
  const svg=copyVector(input,msg=>warnings.push(msg))
  const view=svg.viewBox.baseVal
  const w=view.width||Number.parseFloat(svg.getAttribute('width'))||320
  const h=view.height||Number.parseFloat(svg.getAttribute('height'))||240
  const scale=Math.min(780/w,480/h,1)
  if(!view.width) svg.setAttribute('viewBox','0 0 '+w+' '+h)
  svg.setAttribute('width',w*scale);svg.setAttribute('height',h*scale)
  svg.style.cssText='position:absolute;visibility:hidden;left:-20000px'
  document.body.append(svg)
  try{
    return {layer:vectorTree(svg,{x:(W-w*scale)/2,y:(H-h*scale)/2,w:w*scale,h:h*scale},msg=>warnings.push(msg),uid()),warnings}
  }finally{svg.remove()}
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
