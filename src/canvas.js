// The editor, thumbnails, AI screenshots and effect fallbacks share this painter.
const imagePool=new Map()
function getImage(source,pool=imagePool){
  if(!pool.has(source)){
    const img=new Image()
    img.src=source
    const promise=img.decode().then(()=>img,async()=>{
      // A full-page deck may exhaust the browser's async decode queue
      // even when the local image loaded. Verify a real pixel decode before
      // using that image, and never cache a failed request indefinitely.
      if(img.complete&&img.naturalWidth&&img.naturalHeight&&typeof createImageBitmap==='function'){
        try{
          const copy=await createImageBitmap(img)
          copy.close()
          return img
        }catch{/* No usable pixels, including truncated input. */}
      }
      if(pool.get(source)?.img===img)pool.delete(source)
      return null
    })
    pool.set(source,{img,promise})
    if(pool.size>128) pool.delete(pool.keys().next().value)
  }
  return pool.get(source)
}
function imageFor(l){
  if(l.type==='model3d') return (l.model||headphones).poster
  if(l.type==='media') return l.poster
  if(l.type==='image'||l.type==='webview') return l.resolved
}
async function readyImages(layers,pool=imagePool){
  const loaded=new Map()
  walk(layers,l=>{
    const src=imageFor(l)||(l.pictureFill&&l.resolved)
    if(src) loaded.set(src,getImage(src,pool).promise)
  })
  await Promise.all([...loaded].map(async ([src,p])=>{
    const img=await p
    if(!img) throw Error('图片解码失败，请使用有效的本地图片')
    loaded.set(src,img)
  }))
  return loaded
}
function imageGeometry(l,img){
  const w=img.naturalWidth||img.videoWidth||img.width,h=img.naturalHeight||img.videoHeight||img.height
  let {left=0,right=0,top=0,bottom=0}=l.crop||{}
  const fit=l.type==='model3d'?'contain':l.fit||'cover'
  let dw=l.w,dh=l.h,dx=0,dy=0
  if(!l.crop&&fit==='cover'){
    const ratio=l.w/l.h/(w/h)
    if(ratio<1){left=(1-ratio)*(l.focusX??.5);right=1-ratio-left}
    else{top=(1-1/ratio)*(l.focusY??.5);bottom=1-1/ratio-top}
  }else if(!l.crop&&fit==='contain'){
    const k=Math.min(dw/w,dh/h)
    dw=k*w;dh=k*h;dx=(l.w-dw)*(l.focusX??.5);dy=(l.h-dh)*(l.focusY??.5)
  }
  return {left,right,top,bottom,dw,dh,dx,dy,sx:left*w,sy:top*h,sw:w*(1-left-right),sh:h*(1-top-bottom)}
}
function cssColor(color,opacity=1){
  return color+Math.round(clamp(opacity)*255).toString(16).padStart(2,'0')
}
function canvasPaint(c,l){
  if(l.fillImage){
    const img=l.fillImage,box=l.warp&&!vertical(l)?measureInk(l):null
    const pattern=c.createPattern(img,'no-repeat')
    pattern.setTransform(new DOMMatrix().translate(box?.left||0,box?.top||0)
      .scale((box?.w||l.w)/img.naturalWidth,(box?.h||l.h)/img.naturalHeight))
    return pattern
  }
  if(!l.gradient) return l.color
  const {w,h,gradient:g}=l
  let paint
  if(g.type==='radial'){
    const x=g.cx??.5,y=g.cy??.5,dx=Math.max(x,1-x),dy=Math.max(y,1-y)
    const r=g.circle?Math.hypot(w*dx,h*dy):1
    paint=c.createRadialGradient(x*w,y*h,0,x*w,y*h,g.circle?r:Math.hypot(w*dx,h*dy))
  }else{
    const a=(g.angle??180)*Math.PI/180
    const dx=Math.sin(a),dy=-Math.cos(a),s=(Math.abs(w*dx)+Math.abs(h*dy))/2
    paint=c.createLinearGradient(w/2-dx*s,h/2-dy*s,w/2+dx*s,h/2+dy*s)
  }
  for(const stop of gradientStops(g)) paint.addColorStop(stop.at,cssColor(stop.color,stop.opacity))
  return paint
}
function geometry(l){
  const p=new Path2D(),{w,h}=l
  if(l.type==='ellipse'||l.mask==='ellipse') p.ellipse(w/2,h/2,w/2,h/2,0,0,Math.PI*2)
  else if(l.cut){
    const s=l.cut
    p.addPath(new Path2D(s.d),new DOMMatrix().scale(w/s.viewW,h/s.viewH))
  }
  else if(l.type==='path'){
    p.addPath(new Path2D(l.d),new DOMMatrix().scale(w/(l.viewW||w),h/(l.viewH||h)))
  }else if(l.type==='line'){p.moveTo(0,0);p.lineTo(w,h)}
  else p.roundRect(0,0,w,h,Math.min(l.radius||0,w/2,h/2))
  return p
}
// Resolve the same nested masks before walking back to front in either
// editor or presentation view. A locked group only shields editor actions.
function projectedPath(points){
  const path=new Path2D()
  for(const p of points)path.lineTo(p.x,p.y)
  path.closePath()
  return path
}
function excludedAt(nodes,x,y,editing=false){
  const hidden=new Set()
  for(const {layer:l,parentId,matrix} of nodes){
    if(!l.opacity||hidden.has(parentId)||editing&&l.locked){hidden.add(l.id);continue}
    if(l.reveal==null&&!l.clip)continue
    if(matrix.is2D){
      const point=transformPoint(matrix.inverse(),x,y)
      const [a,b,w,h]=wipeBounds(l.w,l.h,l.reveal??1,l.revealFrom)
      if(!w||!h||point.x<a||point.x>a+w||point.y<b||point.y>b+h||l.clip&&!ctx.isPointInPath(geometry(l),point.x,point.y))hidden.add(l.id)
    }else{
      const mask=frameClip(l,matrix,null,l.clip?hitOutline(l):null)
      if(mask&&!ctx.isPointInPath(projectedPath(mask),x,y))hidden.add(l.id)
    }
  }
  return hidden
}
function layerHit(l,matrix,x,y,editing=false,images){
  let img
  if(l.type==='image'&&l.fit==='contain'&&!l.crop){
    const cached=images?.get(l.resolved)||imagePool.get(l.resolved)?.img
    if(cached?.naturalWidth)img=cached
  }
  if(!matrix.is2D)return ctx.isPointInPath(projectedPath(projectedHit(hitOutline(l,img),matrix)),x,y)
  const point=transformPoint(matrix.inverse(),x,y)
  if(img){
    const g=imageGeometry(l,img)
    point.x-=g.dx;point.y-=g.dy
    if(point.x<0||point.x>g.dw||point.y<0||point.y>g.dh)return false
    l={...l,w:g.dw,h:g.dh}
  }
  const path=geometry(l)
  ctx.lineWidth=Math.max(editing?9:5,l.stroke?.width||0)
  return (!editing||l.type!=='line'&&l.fillOpacity!==0)&&ctx.isPointInPath(path,point.x,point.y)||ctx.isPointInStroke(path,point.x,point.y)
}
function drawStroke(c,l,path){
  const s=l.stroke
  if(!s?.width) return
  c.save()
  const inside=s.align==='inside'&&l.type!=='line'
  if(inside)c.clip(path)
  c.lineWidth=s.width*(inside?2:1)
  c.globalAlpha*=s.opacity??1
  c.strokeStyle=canvasPaint(c,{...s,w:l.w,h:l.h})
  c.setLineDash(s.dash==='dash'?[s.width*4,s.width*3]:s.dash==='dot'?[s.width,s.width*2]:[])
  c.lineCap=s.cap||'round'
  c.lineJoin='round'
  c.stroke(path)
  if(l.type==='line'&&l.arrow!==false){
    const a=Math.atan2(l.h,l.w),tip=Math.max(s.width*3.5,8)
    c.translate(l.w,l.h);c.rotate(a);c.fillStyle=c.strokeStyle
    c.beginPath();c.moveTo(0,0);c.lineTo(-tip,-tip*.45);c.lineTo(-tip,tip*.45);c.closePath();c.fill()
  }
  c.restore()
}
function paintTextRuns(c,l){
  const gradient=(l.gradient||l.fillImage)&&canvasPaint(c,l)
  c.textBaseline='alphabetic'
  function run(r,x,baseline){
    useFont(c,r.style)
    c.save()
    c.globalAlpha*=r.style.opacity??1
    const s=l.stroke
    if(l.fillOpacity!==0){
      c.save();c.globalAlpha*=l.fillOpacity??1
      c.fillStyle=gradient||r.style.color
      c.fillText(r.text,x,baseline)
      if(r.style.underline) c.fillRect(x,baseline+r.style.size*.09,r.w,Math.max(1,r.style.size*.045))
      c.restore()
    }
    if(s?.width){
      c.globalAlpha*=s.opacity??1
      c.strokeStyle=canvasPaint(c,{...s,w:l.w,h:l.h})
      c.lineWidth=s.width;c.lineJoin='round';c.lineCap='round'
      c.setLineDash(s.dash==='dash'?[s.width*4,s.width*3]:s.dash==='dot'?[s.width,s.width*2]:[])
      c.strokeText(r.text,x,baseline)
    }
    c.restore()
  }
  if(vertical(l)){
    for(const {x,y,row} of columnPositions(l)){
      let top=y
      for(const part of row.parts){
        const s=part.style
        if(part.rotate){
          c.save();c.translate(x,top);c.rotate(Math.PI/2)
          run(part,0,s.size*.365);c.restore()
        }else{
          const style={...s,spacing:0}
          useFont(ctx,style)
          const text=verticalPunctuation[part.text]||part.text
          run({...part,style,text},x-ctx.measureText(text).width/2,top+s.size*.865)
        }
        top+=part.w
      }
    }
    return
  }
  let y=l.valign==='middle'?(l.h-l.textHeight)/2:l.valign==='bottom'?l.h-l.textHeight:0
  for(const row of l.textRows){
    let x=l.align==='center'?(l.w-row.width)/2:l.align==='right'?l.w-row.width:0
    const baseline=y+(row.height-row.size)/2+row.size*.865
    for(const r of row.parts){run(r,x,baseline);x+=r.w}
    y+=row.height
  }
}
function paintBody(c,l,images){
  if(l.reveal!=null&&l.reveal<1){
    c.beginPath();c.rect(...wipeBounds(l.w,l.h,l.reveal,l.revealFrom));c.clip()
  }
  if(l.pathParts){
    c.shadowColor='transparent'
    for(const glyph of l.pathParts) paintLayer(c,glyph,images)
    return
  }
  if(l.pictureFill)l={...l,fillImage:images.get(l.resolved)}
  if(l.type==='text') return paintText(c,l)
  if(l.type==='chart') return paintChart(c,l)
  if(l.type==='table') return paintTable(c,l)
  if(l.type==='formula') return paintMath(c,l)
  const path=geometry(l)
  if(l.backdrop){
    const copy=canvasOf(c.canvas.width,c.canvas.height)
    copy.getContext('2d').drawImage(c.canvas,0,0)
    c.save();c.clip(path);c.filter='blur('+l.backdrop*Math.hypot(c.getTransform().a,c.getTransform().b)+'px)'
    c.resetTransform();c.drawImage(copy,0,0);c.restore()
  }
  if(l.type==='group'){
    if(l.clip) c.clip(path)
    c.scale(l.w/(l.viewW||l.w),l.h/(l.viewH||l.h))
    for(const child of l.children) paintLayer(c,child,images)
    return
  }
  const source=imageFor(l)
  if(source){
    const movie=l.type==='media'&&images.players?.get(l.id)
    const img=l.turn?l.turn():l.type==='model3d'&&images.poses?.has(l.id)?images.poses.get(l.id):movie?.videoWidth&&movie.readyState>=2?movie:images.get(source)
    if(!img) return
    const g=imageGeometry(l,img)
    if((l.mask||l.radius)&&l.fit==='contain'&&!l.crop){
      const frame=geometry({...l,w:g.dw,h:g.dh})
      c.save();c.translate(g.dx,g.dy);c.save();c.clip(frame)
      c.drawImage(img,0,0,g.dw,g.dh)
      c.restore();drawStroke(c,l,frame);c.restore()
      return
    }
    if(l.mask||l.radius){c.save();c.clip(path)}
    c.drawImage(img,g.sx,g.sy,g.sw,g.sh,g.dx,g.dy,g.dw,g.dh)
    if(l.mask||l.radius) c.restore()
  }else if(l.type!=='line'&&l.fillOpacity!==0){
    c.save()
    c.globalAlpha*=l.fillOpacity??1
    c.fillStyle=canvasPaint(c,l)
    c.fill(path)
    c.restore()
  }
  drawStroke(c,l,path)
}
// A CSS perspective transform maps the local z=0 plane to a homography.
// Inverse sampling avoids seams between triangles in a perspective mesh.
function projectedTile(l,images,scale){
  const m=localMatrix(l)
  const b=bounds(boxCorners(l))
  const k=Math.min(scale,3072/Math.max(l.w,l.h,b.w,b.h))
  const src=canvasOf(l.w*k,l.h*k),target=canvasOf(b.w*k,b.h*k)
  const a=src.getContext('2d'),c=target.getContext('2d')
  a.scale(src.width/l.w,src.height/l.h)
  paintBody(a,l,images)
  m.m13=m.m23=m.m31=m.m32=m.m34=m.m43=0;m.m33=1
  const n=m.inverse()
  const data=a.getImageData(0,0,src.width,src.height).data
  const out=c.createImageData(target.width,target.height)
  for(let j=0;j<target.height;j++){
    const y=b.y+(j+.5)*b.h/target.height
    for(let i=0;i<target.width;i++){
      const x=b.x+(i+.5)*b.w/target.width,d=n.m14*x+n.m24*y+n.m44
      const u=(n.a*x+n.c*y+n.e)/d*src.width/l.w,v=(n.b*x+n.d*y+n.f)/d*src.height/l.h
      if(!(u>=0&&u<src.width&&v>=0&&v<src.height)) continue
      const offset=(Math.floor(v)*src.width+Math.floor(u))*4
      out.data.set(data.subarray(offset,offset+4),(j*target.width+i)*4)
    }
  }
  c.putImageData(out,0,0)
  return {canvas:target,...b}
}
function paintLayer(c,l,images){
  if(l.hidden||!l.opacity) return
  c.save()
  const t=c.getTransform(),scale=Math.hypot(t.a,t.b)
  c.globalAlpha*=l.opacity
  if(l.blend&&l.blend!=='normal') c.globalCompositeOperation=l.blend
  if(l.blur) c.filter='blur('+l.blur*scale+'px)'
  if(l.shadow){
    c.shadowOffsetX=l.shadow.x*scale
    c.shadowOffsetY=l.shadow.y*scale
    c.shadowBlur=l.shadow.blur*scale
    c.shadowColor=cssColor(l.shadow.color,l.shadow.opacity)
  }
  const m=localMatrix(l)
  if(!m.is2D){
    const tile=projectedTile(l,images,Math.max(1,scale))
    c.drawImage(tile.canvas,tile.x,tile.y,tile.w,tile.h)
  }else{
    c.transform(m.a,m.b,m.c,m.d,m.e,m.f)
    paintBody(c,l,images)
  }
  c.restore()
}
function paintPage(canvas,page,images){
  const c=canvas.getContext('2d')
  c.save()
  c.scale(canvas.width/W,canvas.height/H)
  c.fillStyle=page.bg;c.fillRect(0,0,W,H)
  for(const layer of page.layers) paintLayer(c,layer,images)
  c.restore()
  return canvas
}
async function renderPage(page,width=W){
  if(page.issues.length) throw Error(page.issues.join('\n'))
  const images=await readyImages(page.layers)
  return paintPage(canvasOf(width,width*H/W),page,images)
}
function drawOn(canvas,page){
  const generation=(canvas.generation||0)+1
  canvas.generation=generation
  return readyImages(page.layers).then(images=>{
    if(canvas.generation===generation) paintPage(canvas,page,images)
  }).catch(e=>{if(canvas.generation===generation) $('msg').textContent=e.message})
}
function rasterTile(l,images,layers,mask=null){
  const b=bounds(boxCorners(l))
  const extra=Math.ceil((l.blur||0)*3+(l.glow?.radius||0)*2+(l.reflection?l.h+(l.reflection.distance||0):0)+(l.stroke?.width||0)+(l.shadow?l.shadow.blur*2+Math.max(Math.abs(l.shadow.x),Math.abs(l.shadow.y)):0))
  let x=Math.floor(b.x-extra),y=Math.floor(b.y-extra),w=Math.max(1,Math.ceil(b.w+2*extra+1)),h=Math.max(1,Math.ceil(b.h+2*extra+1))
  if(mask){
    const right=Math.min(mask.w,x+w),bottom=Math.min(mask.h,y+h)
    x=clamp(x,0,Math.max(0,mask.w-1));y=clamp(y,0,Math.max(0,mask.h-1))
    w=Math.max(1,right-x);h=Math.max(1,bottom-y)
  }
  const k=Math.min(2,4096/Math.max(w,h))
  const canvas=canvasOf(w*k,h*k),c=canvas.getContext('2d')
  c.scale(canvas.width/w,canvas.height/h);c.translate(-x,-y)
  if(mask)c.clip(mask.path)
  if(l.backdrop||l.blend&&l.blend!=='normal'){
    const m=localMatrix(l)
    const clip=new Path2D()
    if(m.is2D){clip.addPath(geometry(l),m);c.clip(clip)}
    for(const other of layers){
      if(other===l) break
      paintLayer(c,other,images)
    }
  }
  paintLayer(c,l,images)
  return {id:l.id,type:'image',x,y,w,h,fit:'fill',opacity:1,rotate:0,name:layerTitle(l),alt:l.alt||(l.type==='text'?l.text:undefined),morph:l.morph,jump:l.jump,href:l.href,animation:l.animation,animations:l.animations,resolved:canvas.toDataURL('image/png')}
}
