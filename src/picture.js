// Image frames remain pictures. The outline and source crop live independently
// of the embedded original, so another editor can replace or reframe the shot.
const maskNames=Object.freeze({rect:'矩形',ellipse:'椭圆',arch:'拱门',slant:'斜切',hexagon:'六边形',
  leaf:'叶片',star:'星芒',fan:'折扇',wave:'波浪',custom:'自定义路径'})
function framePath(name){
  const paths={
    arch:'M0 100V50A50 50 0 0 1 100 50V100Z',
    slant:'M18 0H100L82 100H0Z',
    hexagon:'M25 0H75L100 50L75 100H25L0 50Z',
    leaf:'M0 100Q-2 0 100 0Q102 100 0 100Z',
    fan:'M0 40C23 -13.33 77 -13.33 100 40L66 100Q50 76 34 100Z',
    wave:'M0 18C27 -31 59 37 100 5V82C73 131 41 63 0 95Z'
  }
  if(name==='star') paths.star='M'+Array.from({length:24},(_,j)=>{
    const a=Math.PI*j/12,q=j%2?40:50
    return [50+q*Math.sin(a),50-q*Math.cos(a)].map(x=>+x.toFixed(3)).join(' ')
  }).join('L')+'Z'
  if(!Object.hasOwn(paths,name)) throw Error('未知图片形状')
  return {d:paths[name],viewW:100,viewH:100}
}
function pictureOutline(l){
  const m=l.mask
  if(m==null||m==='ellipse'||m==='rect')return
  const {d,viewW=l.w,viewH=l.h}=typeof m==='string'?framePath(m):m
  if(!positive(viewW)||!positive(viewH))throw Error('图片蒙版坐标范围无效')
  const commands=pathCommands(d)
  if(commands.length<3||commands[0][0]!=='M')throw Error('图片蒙版至少需要一条围合路径')
  return {d,viewW,viewH,commands}
}
function cssMask(style,w,h,warn){
  const clip=style.clipPath
  if(!clip||clip==='none')return
  const match=/^([a-z]+)\((.*)\)$/.exec(clip)
  const unitValue=cssLength
  try{
    if(!match)throw Error()
    const [_,kind,params]=match
    let d
    if(kind==='polygon'){
      const pts=cssParts(params.replace(/^nonzero,\s*/,''))
      if(pts.length<3)throw Error()
      d='M'+pts.map(pair=>{
        const [x,y]=pair.trim().split(/\s+/)
        return unitValue(x,w)+' '+unitValue(y,h)
      }).join(' L')+'Z'
    }else if(kind==='inset'){
      const expand=s=>{
        const values=s.trim().split(/\s+/)
        if(values.length>4)throw Error()
        const [a,b=a,c=a,d=b]=values
        return [a,b,c,d]
      }
      const [insets,round='0']=params.split(/\s+round\s+/)
      const [t,r,b,l]=expand(insets).map((s,i)=>cssLength(s,i%2?w:h))
      const width=w-l-r,height=h-t-b
      if(!(width>0&&height>0))throw Error()
      const [x,y=x]=round.split('/')
      const xs=expand(x),ys=expand(y)
      const pairs=xs.map((s,i)=>[cssLength(s,width),cssLength(ys[i],height)])
      const shape=boxContour(width,height,boxRadii(width,height,pairs))
      d=SvgPath(shape.d).translate(l,t).round(5).toString()
    }else if(kind==='path'){
      const value=/^(?:nonzero,\s*)?["'](.+)["']$/.exec(params)
      if(value)d=value[1]
    }else if(['circle','ellipse'].includes(kind)){
      const [lengths,origin='50% 50%']=params.split(/\s*at\s+/)
      const [cx,cy='50%']=origin.split(/\s+/)
      const x=unitValue(cx,w),y=unitValue(cy,h)
      const [rx,ry]=lengths.trim().split(/\s+/)
      const a=rx&&rx!=='closest-side'?unitValue(rx,kind==='circle'?Math.hypot(w,h)/Math.SQRT2:w):Math.min(x,w-x,...(kind==='circle'?[y,h-y]:[]))
      const b=kind==='circle'?a:ry&&ry!=='closest-side'?unitValue(ry,h):Math.min(y,h-y)
      if(!(a>0&&b>0))throw Error()
      const arc='a'+a+' '+b+' 0 1 0 '
      d='M'+(x-a)+' '+y+arc+a*2+' 0'+arc+(-2*a)+' 0Z'
    }
    pathCommands(d)
    return {d,viewW:w,viewH:h}
  }catch{warn('无法转换 clip-path，请使用 polygon、path、inset、circle 或 ellipse')}
}
// x and y choose a point in the available pan range (0 and 1 touch the edges).
function frameCrop(sw,sh,{w=W,h=H,x=.5,y=.5,zoom=1}={}){
  if(![sw,sh,w,h].every(positive)||!unit(x)||!unit(y)||!Number.isFinite(zoom)||zoom<1||zoom>100)throw Error('取景需要有效的尺寸、0 至 1 的位置和 1 至 100 的倍率')
  const ratio=w/h/(sw/sh),dx=1-Math.min(1,ratio)/zoom,dy=1-Math.min(1,1/ratio)/zoom
  return {left:dx*x,right:dx*(1-x),top:dy*y,bottom:dy*(1-y)}
}
async function panorama(image,views,options={}){
  const src=typeof image==='string'?image:image.src
  if(!validPhoto(src,options.project)||!Array.isArray(views)||!views.length)throw Error('请提供原图和至少一个取景位置')
  const img=await getImage(sourceOf(src,options.project)).promise
  if(!img)throw Error('图片无法解码')
  const morph=options.morph||'全景 '+uid()
  return views.map((view,i)=>{
    const {title,notes,duration,advance}=view
    const crop=frameCrop(img.naturalWidth,img.naturalHeight,{...view,w:W,h:H})
    return {id:uid(),type:'canvas',bg:options.bg||'#FFFFFF',title:title||'取景 '+(i+1),notes,
      advance,transition:i?'morph':'fade',duration:duration??options.duration??1250,
      layers:[{id:uid(),name:'长卷',type:'image',x:0,y:0,w:W,h:H,fit:'fill',src,crop,morph}]}
  })
}
