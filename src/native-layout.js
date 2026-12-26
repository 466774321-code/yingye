// Build the same tree for preflight and export. Each child keeps its source
// ID. A clip or transform on a container need not flatten the whole scene.
const triggerMember=Symbol('click member')
function retainClickObjects(layers,actions){
  if(!Array.isArray(actions)||!actions.length)return layers
  const keys=new Set(),moving=new Set()
  for(const a of actions){
    if(a?.on?.sourceId)keys.add(a.on.sourceId)
    if(Array.isArray(a?.effects))for(const e of a.effects)if(e?.targetId){
      keys.add(e.targetId)
      if(repeatable(e.type))moving.add(e.targetId)
    }
  }
  function mark(l){
    const item=l.type==='group'?{...l,children:l.children.map(mark)}:l
    return keys.has(l.id)?{...item,[triggerMember]:moving.has(l.id)?'moving':true}:item
  }
  return layers.map(mark)
}
function keepContent(l){
  if(l.exportAs==='image')return false
  return ['text','table','formula','chart'].includes(l.type)||l.type==='group'&&l.children.some(keepContent)
}
function vectorGroup(l){
  if(l.type!=='group'||!l.matrix||l.clip||l.backdrop||l.blend&&l.blend!=='normal')return false
  const supported=c=>c.type==='group'?c.children.every(supported):!c.gradient&&!c.pictureFill&&
    (['rect','ellipse'].includes(c.type)||l.matrix.length===6&&c.type==='path')
  return l.children.length>0&&l.children.every(supported)
}
function needsObject(l,mode){
  return mode==='edit'||l.exportAs==='native'||l[triggerMember]||preserveChildren(l)||
    ['media','model3d','webview'].includes(l.type)||mode==='balanced'&&(keepContent(l)||vectorGroup(l))
}
function clipArea(g){
  const w=g.viewW||g.w,h=g.viewH||g.h,sx=w/g.w,sy=h/g.h
  const path=new Path2D()
  path.addPath(geometry(g),new DOMMatrix().scale(sx,sy))
  return {w,h,path,radius:Math.min(g.radius||0,g.w/2,g.h/2),sx,sy,
    corners:g.clipRadii,outline:g.cut?.d,boundary:g.clipRadii&&roundedBoundary(w,h,0,0,g.clipRadii)}
}
function crossesClip(l,area){
  const {w,h,path,radius,sx,sy,outline}=area
  // Warped text, reflections and path lettering may paint beyond their box.
  if(l.warp||l.reflection||l.textPath||l.glow)return true
  if(!l.matrix&&!l.rotate&&!l.flipH&&!l.flipV&&l.x===0&&l.y===0&&l.w===w&&l.h===h&&
    !l.blur&&!l.shadow&&(!l.stroke||l.stroke.align==='inside')&&
    (outline?l.type==='path'&&l.d===outline:l.type==='rect'&&(l.radius||0)>=radius*Math.max(sx,sy)))return false
  const extra=(l.shadow?l.shadow.blur*2+Math.max(Math.abs(l.shadow.x),Math.abs(l.shadow.y)):0)+
    (l.blur||0)*3+(l.stroke?.align==='inside'?0:(l.stroke?.width||0)/2)
  const corners=boxCorners(l)
  if(extra){
    const b=bounds(corners)
    corners.push(...boxCorners({x:b.x-extra,y:b.y-extra,w:b.w+extra*2,h:b.h+extra*2}))
  }
  return corners.some(p=>p.x<-.01||p.x>w+.01||p.y<-.01||p.y>h+.01||(radius||outline)&&!ctx.isPointInPath(path,p.x,p.y))
}
function cropRect(l,area){
  if(area.radius||area.corners||l.type!=='rect'||l.matrix||l.rotate||l.radius||l.stroke||l.shadow||l.blur||l.backdrop||
    l.gradient||l.pictureFill||l.morph||layerEffects(l).length||l[triggerMember])return null
  const x=Math.max(0,l.x),y=Math.max(0,l.y),w=Math.min(area.w,l.x+l.w)-x,h=Math.min(area.h,l.y+l.h)-y
  return w>.001&&h>.001?{...l,x,y,w,h}:null
}
// Convex viewport shared by editable shape outlines and picture masks.
// Corners follow CSS order (TL, TR, BR, BL). Walk clockwise from the top.
function roundedBoundary(w,h,rx=0,ry=rx,corners){
  rx=Math.min(w/2,rx);ry=Math.min(h/2,ry)
  if(!corners&&(!rx||!ry))return [{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}]
  const points=[]
  for(let i=0;i<4;i++){
    if(corners){[rx,ry]=corners[(i+1)%4]}
    const cx=i<2?w-rx:rx,cy=i===0||i===3?ry:h-ry
    if(!rx||!ry){points.push({x:cx,y:cy});continue}
    const steps=clamp(Math.ceil(Math.PI/4/Math.acos(Math.max(-1,1-.08/Math.max(rx,ry)))),3,96)
    for(let k=0;k<=steps;k++){
      const a=(i-1+k/steps)*Math.PI/2
      points.push({x:cx+rx*Math.cos(a),y:cy+ry*Math.sin(a)})
    }
  }
  return points
}
function intersectPolygon(points,mask){
  for(let i=0;i<mask.length&&points.length;i++){
    const a=mask[i],b=mask[(i+1)%mask.length]
    const dist=p=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x)
    const next=[]
    let prev=points.at(-1),d=dist(prev)
    for(const point of points){
      const e=dist(point)
      if((d<0)!==(e<0)){
        const t=d/(d-e)
        next.push({x:prev.x+t*(point.x-prev.x),y:prev.y+t*(point.y-prev.y)})
      }
      if(e>=0)next.push(point)
      prev=point;d=e
    }
    points=next
  }
  return points
}
function canClipPicture(l){
  return l.type==='image'&&l[triggerMember]!=='moving'&&!l.matrix&&!l.cut&&!l.stroke?.width&&!l.shadow&&!l.blur&&!l.backdrop&&
    (!l.blend||l.blend==='normal')&&l.exportAs!=='image'&&!l.morph&&
    layerEffects(l).every(a=>['appear','fade','fadeOut','hide','wipe','wipeOut'].includes(a.type))
}
// Compose the viewport and the picture's own outline in group coordinates.
// DrawingML can clip the full-resolution picture with a custom geometry.
// Leave srcRect and the picture transform intact, including flips and focus.
function clippedPicture(l,area,img){
  const {dx,dy,dw,dh}=imageGeometry(l,img)
  const matrix=localMatrix(l).translate(dx,dy),inverse=matrix.inverse()
  const ellipse=l.mask==='ellipse',r=Math.min(l.radius||0,dw/2,dh/2)
  const outline=roundedBoundary(dw,dh,ellipse?dw/2:r,ellipse?dh/2:r)
    .map(({x,y})=>transformPoint(matrix,x,y))
  area.boundary??=roundedBoundary(area.w,area.h,area.radius*area.sx,area.radius*area.sy)
  const clipped=intersectPolygon(outline,area.boundary)
  if(clipped.length<3)return {...l,opacity:0}
  const points=clipped.map(({x,y})=>transformPoint(inverse,x,y))
  const box=bounds(points)
  if(Math.min(box.w,box.h)<.001)return {...l,opacity:0}
  const d=points.map(({x,y},i)=>(i?'L':'M')+x.toFixed(5)+' '+y.toFixed(5)).join('')+'Z'
  const mask={d,viewW:dw,viewH:dh}
  return {...l,radius:0,mask,cut:{...mask,commands:pathCommands(d)}}
}
function solidOutline(l,area){
  if(!['rect','ellipse'].includes(l.type)||l.stroke||l.shadow||l.blur||l.backdrop||l.gradient||l.pictureFill||
    l.blend&&l.blend!=='normal'||l.exportAs==='image'||l.morph||l[triggerMember]==='moving'||layerEffects(l).length)return
  const ellipse=l.type==='ellipse',m=localMatrix(l)
  const radius=Math.min(l.radius||0,l.w/2,l.h/2)
  let points=roundedBoundary(l.w,l.h,ellipse?l.w/2:radius,ellipse?l.h/2:radius).map(({x,y})=>transformPoint(m,x,y))
  if(area){
    area.boundary??=roundedBoundary(area.w,area.h,area.radius*area.sx,area.radius*area.sy)
    points=intersectPolygon(points,area.boundary)
  }
  if(points.length<3)return
  const b=bounds(points)
  if(![b.x,b.y,b.w,b.h].every(Number.isFinite)||Math.min(b.w,b.h)<.001)return
  const d=points.map(({x,y},i)=>(i?'L':'M')+(x-b.x).toFixed(4)+' '+(y-b.y).toFixed(4)).join('')+'Z'
  return {...l,...b,type:'path',d,commands:pathCommands(d),viewW:b.w,viewH:b.h,rotate:0,flipH:false,flipV:false,matrix:undefined,radius:0}
}
function childProjection(parent,children){
  // Remove only the unsupported part of the parent's transform. Ordinary
  // group scale, rotation and flips are still authored in the group xfrm.
  const base=childrenMatrix({...parent,matrix:undefined})
  const delta=base.inverse().multiply(childrenMatrix(parent))
  return children.map(child=>{
    const x=child.x+child.w/2,y=child.y+child.h/2
    const m=new DOMMatrix().translate(-x,-y).multiply(delta).translate(x,y)
    if(child.matrix)m.multiplySelf(new DOMMatrix(child.matrix))
    return {...child,matrix:m.is2D?[m.a,m.b,m.c,m.d,m.e,m.f]:Array.from(m.toFloat64Array())}
  })
}
function nativePose(l){
  // Use the projected centre and local axes for text, charts and media.
  // DrawingML has no shear/perspective on these native frames.
  const m=localMatrix(l),cx=l.w/2,cy=l.h/2
  const center=transformPoint(m,cx,cy),u=transformPoint(m,0,cy),v=transformPoint(m,l.w,cy)
  const top=transformPoint(m,cx,0),bottom=transformPoint(m,cx,l.h)
  const a=v.x-u.x,b=v.y-u.y,c=bottom.x-top.x,d=bottom.y-top.y
  const w=Math.hypot(a,b),h=Math.hypot(c,d)
  if(!(w>.001&&h>.001)||![w,h,center.x,center.y].every(Number.isFinite))return {...l,matrix:undefined}
  const scaled=scaleDetails(l,h/l.h)
  return {...scaled,w,h,x:center.x-w/2,y:center.y-h/2,rotate:Math.atan2(b,a)*180/Math.PI,flipH:false,flipV:a*d-b*c<0,matrix:undefined}
}
function nativePlan(layers,mode='balanced'){
  const policies=new Map()
  function level(items,mode,clip,inherit,rotated=false){
    return items.map(original=>{
      let l=original,mask=null,pictureClip=null
      const edit=l.exportAs==='native'?'edit':mode
      let policy=exportPolicy(l,edit)
      if(clip&&crossesClip(l,clip)){
        const cropped=cropRect(l,clip)||solidOutline(l,clip)
        if(cropped){
          l=cropped
          if(l.type==='path')policy={kind:'approx',reason:'将裁剪轮廓转换为可编辑路径'}
        }
        else if(canClipPicture(l)){
          pictureClip=clip
          const warning=rotated||l.rotate%180?'。部分阅读器处理旋转蒙版时会偏移或改变图片方向，请在目标软件复核':''
          policy={kind:'approx',reason:'将容器裁剪合入原生图片蒙版，保留原图和取景范围'+warning}
        }else if(l.exportAs==='image'||!needsObject(l,edit)){
          policy={kind:'raster',reason:'仅将跨裁剪边界的装饰转图'}
          mask=clip
        }else if(policy.kind!=='raster')policy={kind:'approx',reason:'对象或外延效果可能超出裁剪边界，保留对象并近似裁剪'}
      }
      if(l.matrix?.length===16&&!mask&&edit!=='visual'){
        const projected=solidOutline(l)
        if(projected){
          l=projected
          policy={kind:'approx',reason:'将透视轮廓转换为可编辑路径'}
        }
      }
      if(policy.kind==='native'&&inherit)policy=inherit
      policies.set(l.id,policy)
      if(policy.kind==='raster'){
        if(l.children)walk(l.children,c=>policies.set(c.id,policy))
        return {l,policy,mask}
      }
      if(l.type==='group'){
        const children=l.matrix?childProjection(l,l.children):l.children
        const local=l.clip&&!l.matrix?clipArea(l):null
        const list=level(children,edit,local,policy.kind==='approx'?policy:null,rotated||!!(l.rotate%180))
        return {l:{...l,matrix:undefined,clip:false},policy,list}
      }
      if(l.matrix&&!canBakePath(l))l=nativePose(l)
      return {l,policy,pictureClip}
    })
  }
  return {tree:level(layers,mode),policies}
}
function objectPolicies(layers,mode){return nativePlan(layers,mode).policies}
function exportLayers(layers,images,mode){
  function materialize(tree){
    const peers=tree.map(item=>item.l)
    return tree.map(({l,policy,mask,list,pictureClip})=>{
      if(policy.kind==='raster'&&(l.type!=='webview'||l.matrix))return rasterTile(l,images,peers,mask)
      if(pictureClip)return clippedPicture(l,pictureClip,images.get(imageFor(l)))
      if(l.pathParts)return asPathTextGroup(l)
      if(canBakePath(l))return bakePath(l)
      if(list)return {...l,children:materialize(list)}
      return l
    })
  }
  return materialize(nativePlan(layers,mode).tree)
}
