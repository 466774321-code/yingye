// The radii on CSS boxes can differ on every corner and on each axis.
// Match the browser's single reduction factor for overlapping corners.
const boxSides=['Top','Right','Bottom','Left']
function boxRadii(w,h,pairs){
  const [tl,tr,br,bl]=pairs
  const scale=Math.min(1,w/(tl[0]+tr[0]||w),w/(bl[0]+br[0]||w),
    h/(tl[1]+bl[1]||h),h/(tr[1]+br[1]||h))
  return pairs.map(([x,y])=>x>0&&y>0?[x*scale,y*scale]:[0,0])
}
function cssLength(value,length){
  if(!/^-?[\d.]+(?:px|%)?$/.test(value))throw Error('无效的尺寸')
  return parseFloat(value)*(value.endsWith('%')?length/100:1)
}
function cssRadii(style,w,h,warn){
  const pairs=['TopLeft','TopRight','BottomRight','BottomLeft'].map(corner=>{
    const value=style['border'+corner+'Radius']
    try{
      const [x,y=x]=value.split(/\s+/)
      return [cssLength(x,w),cssLength(y,h)]
    }catch{
      warn('忽略无法换算的圆角 '+value)
      return [0,0]
    }
  })
  return boxRadii(w,h,pairs)
}
// Native freeform coordinates follow the CSS border, clockwise. Corner
// indices are TL, TR, BR and BL. Inset edges share the outer corner centers
// until the border is thicker than a radius.
function boxContour(w,h,corners,widths=[0,0,0,0]){
  const [t,r,b,l]=widths
  const points=[[l,t],[w-r,t],[w-r,h-b],[l,h-b]]
  const radii=corners.map(([x,y],i)=>[Math.max(0,x-(i===0||i===3?l:r)),Math.max(0,y-(i<2?t:b))])
  function point(i,a){
    const [x,y]=points[i],[rx,ry]=radii[i]
    if(!rx||!ry)return x+' '+y
    const angle=(i+2+a)*Math.PI/2
    return [x+rx*((i===0||i===3?1:-1)+Math.cos(angle)),
      y+ry*((i<2?1:-1)+Math.sin(angle))].map(v=>+v.toFixed(5)).join(' ')
  }
  function arc(i,from,to){
    const [rx,ry]=radii[i]
    return rx&&ry&&from!==to?'A'+rx+' '+ry+' 0 0 '+(from<to?1:0)+' '+point(i,to):''
  }
  function edge(i,split,back=false){
    const j=(i+1)%4
    const a=split[i],b=split[j]
    if(back)return point(j,b)+arc(j,b,0)+'L'+point(i,1)+arc(i,1,a)
    return point(i,a)+arc(i,a,1)+'L'+point(j,0)+arc(j,0,b)
  }
  const d='M'+point(0,0)+points.map((_,i)=>(i?'L'+point(i,0):'')+arc(i,0,1)).join('')+'Z'
  return {d,edge}
}
function boxOutline(w,h,corners){
  const [rx,ry]=corners[0]
  if(corners.every(([x,y])=>x===rx&&y===ry)){
    if(rx===w/2&&ry===h/2)return {type:'ellipse'}
    if(rx===ry)return {type:'rect',radius:rx}
  }
  return {type:'path',d:boxContour(w,h,corners).d,viewW:w,viewH:h}
}
function cssBorders(style,w,h,corners,id,warn){
  const sides=boxSides.map(key=>{
    const pattern=style['border'+key+'Style'],width=parseFloat(style['border'+key+'Width'])
    if(!width||pattern==='none'||pattern==='hidden')return {width:0}
    if(!['solid','dashed','dotted'].includes(pattern)) warn('特殊边框 '+pattern+' 按实线处理')
    const dash=({dotted:'dot',dashed:'dash'})[pattern]||'solid'
    return {...parseColor(style['border'+key+'Color']),width,dash}
  })
  const first=sides[0]
  if(sides.every(s=>s.width===first.width&&s.color===first.color&&s.opacity===first.opacity&&s.dash===first.dash)){
    return {stroke:first.width?{...first,align:'inside'}:undefined,edges:[]}
  }
  // A single Office outline cannot have four colors. Give each painted
  // side a native path and share the exact seam with its neighbors.
  const widths=sides.map(s=>s.width)
  const split=widths.map((v,i)=>{const prev=widths[(i+3)%4];return prev/(prev+v||1)})
  const outer=boxContour(w,h,corners),inner=boxContour(w,h,corners,widths)
  const middle=boxContour(w,h,corners,widths.map(v=>v/2))
  const edges=[]
  for(const [i,s] of sides.entries()){
    if(!s.width||!s.opacity)continue
    const edge={type:'path',x:0,y:0,w,h,viewW:w,viewH:h,id:id+'-edge-'+boxSides[i].toLowerCase(),name:'上右下左'[i]+'边框'}
    if(s.dash==='solid')Object.assign(edge,{d:'M'+outer.edge(i,split)+'L'+inner.edge(i,split,true)+'Z',color:s.color,fillOpacity:s.opacity})
    else Object.assign(edge,{d:'M'+middle.edge(i,split),fillOpacity:0,stroke:{...s,cap:s.dash==='dot'?'round':'butt'}})
    edges.push(edge)
  }
  return {edges}
}
