// A frozen handout can explicitly choose its reveal state. Use a finite
// clock so cues that have no recorded click really do stay dormant.
function staticScene(page,state='all'){
  if(!['all','initial','final'].includes(state))throw Error('静态状态请选择 all、initial 或 final')
  if(state==='all')return page
  const end=state==='final',t=end?Number.MAX_SAFE_INTEGER:0,main=timeline(page)
  const triggers=interactionCues(page.interactions)
  const starts=new Map(end?[...triggers.sources.keys()].map(id=>[id,0]):[])
  const layers=cueLayers(page.layers,main.cues,end?main.steps:-1,t)
  return {...page,layers:interactionFrame(layers,triggers,starts,t)}
}
// Use the same local geometry for a still link, a trigger and the viewport
// of a moving group. CSS corner radii are given in child coordinates.
function hitOutline(l,img){
  let w=l.w,h=l.h,x=0,y=0
  if(l.type==='image'&&l.fit==='contain'&&!l.crop&&img){
    const g=imageGeometry(l,img)
    x=g.dx;y=g.dy;w=g.dw;h=g.dh
  }
  const cut=l.cut
  if(l.type==='image'&&cut&&cut.commands.length<=1024&&cut.commands.every(([k],i)=>!i?k==='M':k==='L'||k==='Z'&&i===cut.commands.length-1))
    return cut.commands.filter(([cmd])=>cmd!=='Z').map(([,a,b])=>[x+a*w/cut.viewW,y+b*h/cut.viewH])
  const ellipse=l.type==='ellipse'||l.mask==='ellipse',r=l.radius||0
  const radii=l.clipRadii?.map(([a,b])=>[a*w/(l.viewW||w),b*h/(l.viewH||h)])
  return roundedBoundary(w,h,ellipse?w/2:r,ellipse?h/2:r,radii).map(v=>[v.x+x,v.y+y])
}
// Convex clip boundaries must keep the same winding even when an ancestor
// flips its children. null means unrestricted, [] means completely clipped.
const hitViewport=[{x:0,y:0},{x:W,y:0},{x:W,y:H},{x:0,y:H}]
function projectedHit(outline,matrix,clip,withinPage=false){
  if(clip&&!clip.length)return []
  let points=outline.map(([x,y])=>transformPoint(matrix,x,y))
  if(clip)points=intersectPolygon(points,clip)
  if(withinPage)points=intersectPolygon(points,hitViewport)
  let area=0
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length]
    area+=a.x*b.y-b.x*a.y
  }
  if(!Number.isFinite(area)||Math.abs(area)<.0001)return []
  return area<0?points.reverse():points
}
function frameClip(l,matrix,clip,outline){
  if(outline)clip=projectedHit(outline,matrix,clip)
  if(l.reveal!=null&&l.reveal<1){
    const [x,y,w,h]=wipeBounds(l.w,l.h,l.reveal,l.revealFrom)
    clip=projectedHit([[x,y],[x+w,y],[x+w,y+h],[x,y+h]],matrix,clip)
  }
  return clip
}
function inheritedClip(masks,l,parentId,matrix){
  const clip=frameClip(l,matrix,masks.get(parentId),l.clip?hitOutline(l):null)
  if(l.type==='group'&&clip)masks.set(l.id,clip)
  return clip
}
function widgetClip(l,matrix,clip){
  if(!clip)return ''
  const points=projectedHit([[0,0],[l.w,0],[l.w,l.h],[0,l.h]],matrix,clip)
  if(!points.length)return 'inset(100%)'
  const plane=new DOMMatrix(matrix.toFloat64Array())
  plane.m13=plane.m23=plane.m31=plane.m32=plane.m34=plane.m43=0;plane.m33=1
  const inverse=plane.inverse()
  return 'polygon('+points.map(p=>{
    const q=transformPoint(inverse,p.x,p.y)
    return q.x.toFixed(3)+'px '+q.y.toFixed(3)+'px'
  }).join(',')+')'
}
// Only export visible painting, geometry and timing. Keep each run of
// stationary siblings together. A later foreground can occlude a reveal.
async function replayData(scene,width){
  const main=timeline(scene),triggers=interactionCues(scene.interactions)
  if(!main.ordered.length&&!triggers.sources.size)return
  const images=await readyImages(scene.layers)
  const actors=new Set([...main.cues.keys(),...triggers.cues.keys(),...triggers.sources.keys()])
  const split=new Set()
  const list=nodesOf(scene)
  for(const {layer:l,parentId} of list.reverse()){
    if(l.jump||l.href||l.type==='webview')actors.add(l.id)
    if(parentId&&(actors.has(l.id)||split.has(l.id)))split.add(parentId)
  }
  let pixels=0
  function sprite(layers,scale,root){
    const points=[]
    function extent(l,parent){
      const b=bounds(boxCorners(l,parent))
      const shadow=l.shadow
      const extra=3+((l.blur||0)*3+(l.glow?.radius||0)*2+(l.stroke?.width||0)+
        (shadow?shadow.blur*3+Math.max(Math.abs(shadow.x),Math.abs(shadow.y)):0)+(l.reflection?l.h+(l.reflection.distance||0):0))*
        Math.max(1,Math.hypot(parent.a,parent.b),Math.hypot(parent.c,parent.d))
      points.push({x:b.x-extra,y:b.y-extra},{x:b.x+b.w+extra,y:b.y+b.h+extra})
      if(l.children&&!l.clip)for(const child of l.children)extent(child,childrenMatrix(l,parent))
    }
    for(const l of layers)extent(l,new DOMMatrix())
    const b=bounds(points),x=Math.floor(root?Math.max(0,b.x):b.x),y=Math.floor(root?Math.max(0,b.y):b.y)
    const w=Math.ceil((root?Math.min(W,b.x+b.w):b.x+b.w)-x),h=Math.ceil((root?Math.min(H,b.y+b.h):b.y+b.h)-y)
    if(w<=0||h<=0)return
    const k=Math.min(scale,4096/Math.max(w,h),Math.sqrt(8000000/(w*h)))
    if(!Number.isFinite(k)||k<=0||(pixels+=Math.ceil(k*w)*Math.ceil(k*h))>64000000)
      throw Error('单页交互动效图像超过 6400 万像素，请减小导出宽度或拆分页面')
    const canvas=canvasOf(w*k,h*k),c=canvas.getContext('2d')
    c.scale(canvas.width/w,canvas.height/h);c.translate(-x,-y)
    for(const l of layers)paintLayer(c,l,images)
    const image=canvas.toDataURL('image/png')
    canvas.width=canvas.height=1
    return {image,x,y,w,h}
  }
  function pack(layers,scale,root=false){
    const result=[],still=[]
    function flush(){
      if(!still.length)return
      const tile=sprite(still,scale,root)
      if(tile)result.push({tile})
      still.length=0
    }
    for(const l of layers){
      if(!l.opacity)continue
      if(!actors.has(l.id)&&!split.has(l.id)){still.push(l);continue}
      flush()
      const {id,x,y,w,h,rotate,opacity,matrix,flipH,flipV,viewW,viewH,clip,radius}=l
      const actor={id,x,y,w,h,rotate,opacity,matrix,flipH,flipV,viewW,viewH,clip,radius}
      if(clip){
        actor.viewport=hitOutline(l)
        if(l.clipRadii)actor.corners=[0,1].map(i=>l.clipRadii.map(r=>100*r[i]/(i?(viewH||h):(viewW||w))+'%').join(' ')).join(' / ')
      }
      if(triggers.sources.has(id)||l.jump||l.href)actor.hit=hitOutline(l,images.get(imageFor(l)))
      if(l.type==='webview')actor.widget=true
      if(l.blend&&l.blend!=='normal')actor.blend=l.blend
      if(split.has(id)){
        actor.children=pack(l.children,scale*Math.max(w/(viewW||w),h/(viewH||h)))
      }else{
        actor.tile=sprite([{...l,x:0,y:0,rotate:0,flipH:false,flipV:false,opacity:1,matrix:null,blend:'normal'}],scale)
      }
      result.push(actor)
    }
    flush()
    return result
  }
  function cue({effect:a,step,start,duration,sourceId}){
    const {type,easing,direction,repeat,autoReverse,dx,dy,degrees,factor}=a
    const path=a.path?trajectory(a).d:undefined
    return {step,start,duration,sourceId,effect:{type,easing,direction,repeat,autoReverse,dx,dy,degrees,factor,path}}
  }
  return {layers:pack(scene.layers,width/W,true),bg:scene.bg,steps:main.steps,
    cues:Array.from(main.cues,([id,items])=>[id,items.map(cue)]),
    targets:Array.from(triggers.cues,([id,item])=>[id,cue(item)]),
    sources:Array.from(triggers.sources)}
}

// Serialize only trusted engine functions. The standalone viewer has no
// editor, project, model parser or user-supplied JavaScript in this module.
function replayScript(){
  const names={clamp,entryMotion,exitMotion}
  return 'const startReplay=(()=>{\nconst W=1280,H=720\n'+
    'const hitViewport='+JSON.stringify(hitViewport)+'\n'+
    Object.entries(names).map(([k,v])=>'const '+k+'='+v.toString()).join('\n')+'\n'+
    [wipeBounds,directionOf,easedTime,motionPhase,localMatrix,transformPoint,scalePose,cueLayers,interactionFrame,
      intersectPolygon,projectedHit,frameClip,widgetClip]
      .map(fn=>fn.toString()).join('\n')+'\nconst trajectory='+replayTrajectory.toString()+'\nreturn '+startReaderReplay.toString()+'\n})()'
}
function replayTrajectory(effect){
  if(!effect.path)return {point:t=>({x:(effect.dx??120)*t,y:(effect.dy||0)*t})}
  if(!effect.el){
    const el=document.createElementNS('http://www.w3.org/2000/svg','path')
    el.setAttribute('d',effect.path);effect.el=el
    effect.length=el.getTotalLength()
  }
  return {point:t=>effect.el.getPointAtLength(t*effect.length)}
}
function startReaderReplay(host,record,hits,widgets,onFrame,updateButtons){
  const cues=new Map(record.cues),clicked=new Map(),slots=new Map()
  const triggers={cues:new Map(record.targets),sources:new Map(record.sources)}
  const times=new Map()
  for(const list of cues.values())for(const t of list)times.set(t.step,Math.max(times.get(t.step)||0,t.start+t.duration))
  const byWebId=new Map((widgets||[]).map(w=>[w.id,w]))
  let step=0,request=0,start=performance.now(),end=0
  function box(parent,w,h){
    const el=document.createElement('div')
    el.style.cssText='position:absolute;left:0;top:0;transform-origin:0 0;width:'+w+'px;height:'+h+'px'
    parent.append(el)
    return el
  }
  const surface=box(host,W,H)
  surface.style.background=record.bg
  function resize(){surface.style.transform='scale('+host.clientWidth/W+','+host.clientHeight/H+')'}
  const observer=new ResizeObserver(resize)
  observer.observe(host);resize()
  function mount(parent,layers){
    for(const l of layers){
      let node=parent
      if(l.id){
        node=box(parent,l.w,l.h)
        node.dataset.actor=l.id
        if(l.clip){node.style.overflow='hidden';node.style.borderRadius=l.corners||(l.radius||0)+'px'}
        if(l.blend)node.style.mixBlendMode=l.blend
        slots.set(l.id,node)
      }
      if(l.children){
        const w=l.viewW||l.w,h=l.viewH||l.h
        const inside=box(node,w,h)
        inside.style.transform='scale('+l.w/w+','+l.h/h+')'
        mount(inside,l.children)
      }else if(l.tile){
        const t=l.tile,img=document.createElement('img')
        img.alt='';img.draggable=false
        img.style.cssText='position:absolute;left:'+t.x+'px;top:'+t.y+'px;width:'+t.w+'px;height:'+t.h+'px'
        img.src=t.image
        node.append(img)
      }
    }
  }
  mount(surface,record.layers)
  function tick(time){
    const t=Math.max(start,time)
    const base=cueLayers(record.layers,cues,step,t-start)
    const frame=interactionFrame(base,triggers,clicked,t)
    const visible=[]
    function render(layers,parent,opacity,clipped=false,parentClip){
      for(const l of layers){
        if(!l.id)continue
        const n=slots.get(l.id),m=localMatrix(l),matrix=parent.multiply(m)
        const a=l.opacity*opacity
        n.style.transform=m.toString()
        n.style.opacity=String(l.opacity)
        const [x,y,w,h]=wipeBounds(l.w,l.h,l.reveal??1,l.revealFrom)
        const clip=l.reveal<1?'inset('+[y,l.w-x-w,l.h-y-h,x].map(v=>v+'px').join(' ')+')':''
        n.style.clipPath=clip
        const mask=frameClip(l,matrix,parentClip,l.viewport)
        const hidden=clipped||a<=0||!w||!h||mask?.length===0
        const poly=hits.get(l.id)
        if(poly){
          const points=hidden?[]:projectedHit(l.hit,matrix,mask,true)
          poly.style.display=points.length?'':'none'
          poly.setAttribute('points',points.map(p=>p.x+','+p.y).join(' '))
        }
        if(l.widget&&!hidden&&byWebId.has(l.id))
          visible.push({...byWebId.get(l.id),opacity:a,clip:widgetClip(l,matrix,mask),matrix:Array.from(matrix.toFloat64Array())})
        if(l.children)render(l.children,matrix.scale(l.w/(l.viewW||l.w),l.h/(l.viewH||l.h)),a,hidden,mask)
      }
    }
    render(frame,new DOMMatrix(),1)
    if(byWebId.size)onFrame(visible)
    if(t<end)request=requestAnimationFrame(tick)
  }
  function play(now){
    cancelAnimationFrame(request)
    end=start+(times.get(step)||0)
    for(const [id,at] of clicked)end=Math.max(end,at+triggers.sources.get(id).end)
    updateButtons(step,record.steps)
    tick(now)
  }
  play(start)
  return {
    fire(id){
      if(clicked.has(id)||!triggers.sources.has(id))return
      const now=performance.now()
      clicked.set(id,now)
      hits.get(id)?.setAttribute('aria-pressed','true')
      play(now)
    },
    move(delta){
      if(step+delta<0||step+delta>record.steps)return false
      step+=delta;start=performance.now();play(start)
      return true
    },
    refresh(){play(performance.now())},
    dispose(){cancelAnimationFrame(request);observer.disconnect();surface.remove()}
  }
}
