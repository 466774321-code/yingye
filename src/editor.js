let chosen=[],panel='design',activePage,gesture,guideX,guideY
const slideNow=()=>project.slides[current]
const historyBack=[],historyNext=[]
let recentKey='',recentTime=0
// Only objects are copied. Immutable media strings are shared across snapshots.
function copyTree(value){
  if(Array.isArray(value)) return value.map(copyTree)
  if(value&&typeof value==='object') return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,copyTree(v)]))
  return value
}
function snapshot(){
  return {project:copyTree(project),current,chosen:[...chosen]}
}
function remember(key=''){
  const now=performance.now()
  if(!key||key!==recentKey||now-recentTime>800){
    historyBack.push(snapshot())
    if(historyBack.length>50) historyBack.shift()
  }
  recentKey=key;recentTime=now;historyNext.length=0
}
function historyStep(from,to){
  if(!from.length) return
  to.push(snapshot())
  const state=from.pop()
  project=state.project;current=state.current;chosen=state.chosen
  recentKey=''
  webCache=new WeakMap()
  refresh(true)
  prepareFonts(project).then(()=>draw(true)).catch(notify)
}
function mutate(fn,all=false){
  remember()
  fn()
  refresh(all)
}
function loadProject(input,index=0){
  const next=prepareProject(input)
  pageAt(next,index)
  remember()
  project=next
  project.theme??='pine'
  panel='design'
  go(index,true)
  if(project.fonts?.length) prepareFonts(project).then(()=>draw(true)).catch(notify)
  return warningsFor(next)
}
function blank(){return {id:uid(),type:'canvas',bg:'#FFFFFF',layers:[]}}
function go(index,all=false){
  current=clamp(index,0,project.slides.length-1)
  chosen=[];recentKey=''
  refresh(all)
  $('thumbs').children[current]?.scrollIntoView({block:'nearest',inline:'nearest'})
}
function insert(s){
  remember()
  const page=copyTree(s)
  page.id=uid()
  if(page.type==='canvas') walk(page.layers,l=>{l.id??=uid()})
  if(s.id)duplicatePageRecords(project,s.id,page.id)
  project.slides.splice(current+1,0,page)
  go(current+1,true)
}
function movePage(delta){
  const dest=current+delta
  if(!project.slides[dest]) return
  remember()
  const [item]=project.slides.splice(current,1)
  project.slides.splice(dest,0,item)
  go(dest,true)
}
function newLayers(layers,refs=new Map()){
  const out=copyTree(layers)
  walk(out,l=>{
    const id=uid()
    if(l.type==='use'){
      const expanded=byId(activePage.layers,l.id)
      if(expanded)walk(expanded.children,c=>{
        if(c.id.startsWith(l.id+'/'))refs.set(c.id,id+c.id.slice(l.id.length))
      })
    }
    refs.set(l.id,id);l.id=id;delete l.morph
  })
  walk(out,l=>{if(l.from) l.from=refs.get(l.from);if(l.to) l.to=refs.get(l.to)})
  return out
}
function addLayer(input){
  const layers=Array.isArray(input)?input:[input]
  const s=slideNow()
  const next=s.type==='canvas'?s:asCanvas(s)
  walk(layers,l=>{l.id??=uid()})
  const test=layout({...next,layers:next.layers.concat(layers)},current,project)
  if(test.issues.length) throw Error(test.issues.join('\n'))
  mutate(()=>{
    project.slides[current]=next
    next.layers.push(...layers)
    chosen=layers.map(l=>l.id)
    panel='design'
  })
}
function layerRef(id,list=slideNow().layers,parent=null){
  for(const l of list||[]){
    if(l.id===id) return {l,list,parent}
    if(l.type==='group'){
      const found=layerRef(id,l.children,l)
      if(found) return found
    }
  }
}
function selectedRefs(){return chosen.map(id=>layerRef(id)).filter(Boolean)}
function flowOwner(ref){
  if(!ref?.parent)return
  const parent=byId(activePage.layers,ref.parent.id)
  if(parent?.flow)return parent
}
function choose(id,extend=false){
  const ref=layerRef(id)
  const prev=layerRef(chosen[0])
  if(extend&&ref&&prev&&ref.list===prev.list){
    if(chosen.includes(id)) chosen=chosen.filter(k=>k!==id)
    else chosen.push(id)
  }else chosen=ref?[id]:[]
  if(panel==='review') panel='design'
  recentKey=''
  edit()
  markSelection()
}
function shiftLayer(delta){
  const ref=layerRef(chosen[0])
  if(!ref||ref.l.locked) return
  const idx=ref.list.indexOf(ref.l)
  let dest=idx+delta
  if(flowOwner(ref))while(ref.list[dest]?.hidden)dest+=delta
  if(!ref.list[dest]) return
  mutate(()=>{ref.list.splice(idx,1);ref.list.splice(dest,0,ref.l)})
}
function removeLayers(){
  const refs=selectedRefs().filter(r=>!r.l.locked)
  if(!refs.length) return
  if(motionReferenceInUse(refs.map(r=>r.l)))return notify('此对象有动效被其他对象引用，请先更改参照')
  if(bindingsFor(slideNow(),refs.map(r=>r.l)).length)return notify('请先解除数据绑定，再删除对象')
  if(usedInInteraction(slideNow(),refs.map(r=>r.l)))return notify('请先在动效面板移除关联的对象交互，再删除对象')
  mutate(()=>{
    for(const r of refs) r.list.splice(r.list.indexOf(r.l),1)
    chosen=[]
  })
}
function duplicateLayers(){
  const refs=selectedRefs()
  if(!refs.length) return
  const remap=new Map()
  const sources=refs[0].list.filter(l=>chosen.includes(l.id)),frames=editorFrames()
  const layers=newLayers(sources,remap)
  refreshMotionCopies(layers,remap)
  const actions=copiedInteractions(slideNow().interactions,remap)
  const managed=flowOwner(refs[0])
  for(const [i,l] of layers.entries()){
    const frame=frames.get(sources[i].id)
    if(!managed&&frame){l.x=frame.x+16;l.y=frame.y+16}
    l.locked=false
  }
  const draft=copyTree(slideNow())
  const parent=refs[0].parent?byId(draft.layers,refs[0].parent.id).children:draft.layers
  parent.push(...layers)
  const checked=layout(draft,current,project)
  if(checked.issues.length)return notify(checked.issues[0])
  mutate(()=>{
    copyBindings(project,slideNow().id,slideNow().id,remap)
    refs[0].list.push(...layers)
    if(actions.length)slideNow().interactions.push(...actions)
    chosen=layers.map(l=>l.id)
  })
}
function groupSelection(){
  const refs=selectedRefs()
  if(refs.length<2||refs.some(r=>r.l.locked)) return
  if(flowOwner(refs[0]))return notify('请先将上层组合切回自由定位')
  const list=refs[0].list
  const layers=list.filter(t=>chosen.includes(t.id))
  const frames=editorFrames()
  if(layers.some(l=>!frames.has(l.id)))return notify('请先显示需要组合的图层')
  const b=bounds(layers.flatMap(l=>boxCorners(frames.get(l.id))))
  const g={type:'group',id:uid(),name:'组合',...b,viewW:b.w,viewH:b.h,children:layers}
  mutate(()=>{
    const pos=list.indexOf(layers.at(-1))-layers.length+1
    for(const l of layers){
      const frame=frames.get(l.id)
      l.x=frame.x-b.x;l.y=frame.y-b.y;list.splice(list.indexOf(l),1)
    }
    list.splice(pos,0,g)
    chosen=[g.id]
  })
}
function ungroupSelection(){
  const ref=layerRef(chosen[0])
  if(!ref||ref.l.type!=='group'||ref.l.locked) return
  if(flowOwner(ref))return notify('请先将上层组合切回自由定位')
  const {l:g,list}=ref
  if(usedInInteraction(slideNow(),[g],false))return notify('请先移除此组合上的对象交互')
  const compiled=byId(activePage.layers,g.id)
  const fixed=compiled?.flow?copyTree(g):g
  if(compiled?.flow)freezeFlow(fixed,compiled)
  const m=childrenMatrix(compiled||g)
  const frames=new Map(compiled?.children.map(l=>[l.id,l]))
  const layers=fixed.children.map(raw=>{
    const l=copyTree(raw),frame=frames.get(l.id)||l
    if(m.is2D&&m.a===1&&m.b===0&&m.c===0&&m.d===1&&(compiled?.opacity??g.opacity??1)===1){
      l.x=frame.x+m.e;l.y=frame.y+m.f
      return l
    }
    l.w=frame.w;l.h=frame.h
    const product=m.multiply(localMatrix(frame)).translate(l.w/2,l.h/2)
    product.e-=l.w/2;product.f-=l.h/2
    Object.assign(l,{x:0,y:0,rotate:0,flipH:false,flipV:false,opacity:(compiled?.opacity??g.opacity??1)*(frame.opacity??1)})
    delete l.matrix
    if(l.type==='group'){l.viewW??=l.w;l.viewH??=l.h}
    return applyMatrix(l,{m:product,ox:l.w/2,oy:l.h/2})
  })
  mutate(()=>{list.splice(list.indexOf(g),1,...layers);chosen=layers.map(l=>l.id)})
}
// Editing happens in the siblings' coordinate space. The measured frames
// include component defaults and design tokens. Write only the moved axis.
function editorFrames(){
  const map=new Map()
  walk(activePage.layers,l=>map.set(l.id,l))
  return map
}
function alignSelection(action){
  const refs=selectedRefs()
  if(flowOwner(refs[0]))return notify('请在上层组合中选择对齐方式')
  const frames=editorFrames(),items=[]
  for(const {l} of refs){
    const frame=frames.get(l.id)
    if(!frame)continue
    if(frame.type==='line'&&frame.from&&frame.to)return notify('连接线跟随端点，请只选择需要移动的对象')
    items.push({l,frame,b:bounds(boxCorners(frame))})
  }
  if(items.length<2)return
  const horizontal=['left','center','right','spreadX'].includes(action)
  const axis=horizontal?'x':'y',size=horizontal?'w':'h'
  const moves=[]
  function place({l,frame,b},at){
    const delta=at-b[axis]
    if(!l.locked&&Math.abs(delta)>1e-6)moves.push({l,value:frame[axis]+delta})
  }
  if(action==='spreadX'||action==='spreadY'){
    if(items.length<3)return
    items.sort((a,b)=>a.b[axis]-b.b[axis])
    // Locked siblings split a row into independent spans. Calculate every
    // gap first, so an impossible span leaves the entire selection untouched.
    let start=0
    for(let end=1;end<items.length;end++){
      if(end!==items.length-1&&!items[end].l.locked)continue
      const first=items[start].b
      let at=first[axis]+first[size],space=items[end].b[axis]-at
      for(let i=start+1;i<end;i++)space-=items[i].b[size]
      if(space<-.00001)return notify('等距排列空间不足，请先拉开首尾或锁定的对象')
      const gap=Math.max(0,space)/(end-start)
      for(let i=start+1;i<end;i++){
        place(items[i],at+gap)
        at+=gap+items[i].b[size]
      }
      start=end
    }
  }else{
    const locked=items.filter(t=>t.l.locked),targets=locked.length?locked:items
    const start=Math.min(...targets.map(t=>t.b[axis]))
    const end=Math.max(...targets.map(t=>t.b[axis]+t.b[size]))
    const ratio=({left:0,top:0,center:.5,middle:.5,right:1,bottom:1})[action]
    for(const item of items)place(item,start+(end-start-item.b[size])*ratio)
  }
  if(moves.length)mutate(()=>{for(const {l,value} of moves)l[axis]=value})
}
function selectionItem(id){return nodesOf(activePage).find(n=>n.layer.id===id)}
let motionFocus={id:null,index:0}
function effectIndex(l){
  return motionFocus.id===l.id?Math.min(Math.max(0,layerEffects(l).length-1),motionFocus.index):0
}
function motionHandles(info){
  const l=info.layer
  const item=layerEffects(l)[effectIndex(l)]
  if(panel!=='motion'||item?.type!=='move'||l.locked) return
  const curve=trajectory(item)
  const m=info.parentId?childrenSpace(info.parentId):new DOMMatrix()
  if(!m.is2D) return
  m.translateSelf(l.x+l.w/2,l.y+l.h/2)
  const points=[]
  for(const [i,cmd] of curve.commands.entries()){
    for(let j=1;j<cmd.length;j+=2){
      points.push({...transformPoint(m,cmd[j],cmd[j+1]),i,j,control:j<cmd.length-2})
    }
  }
  return {curve,m,points}
}
function markSelection(){
  const overlay=$('selection')
  overlay.replaceChildren()
  const k=W/Math.max(1,$('stage').clientWidth)
  function path(tag,attrs){
    const el=document.createElementNS(svgNS,tag)
    for(const [name,value] of Object.entries(attrs)) el.setAttribute(name,value)
    overlay.append(el)
  }
  if(slideNow().type!=='canvas') return
  for(const id of chosen){
    const info=selectionItem(id)
    if(!info) continue
    const {corners,layer:l}=info
    const stroke=l.locked?'#ff974e':'#6855ff'
    path('polygon',{points:corners.map(p=>p.x+','+p.y).join(' '),fill:'none',stroke,'stroke-width':1.5*k})
    if(l.locked||chosen.length>1) continue
    const managed=flowOwner(layerRef(id))
    const edge=corners[2]
    if(!managed)path('rect',{x:edge.x-k*5,y:edge.y-k*5,width:k*10,height:k*10,fill:'white',rx:2*k,stroke,'stroke-width':1.8*k})
    const handle=rotatePoint(corners,k)
    path('line',{...handle,stroke,'stroke-width':1.2*k})
    path('circle',{cx:handle.x2,cy:handle.y2,r:k*5,fill:'white',stroke,'stroke-width':1.5*k})
    const motion=motionHandles(info)
    if(motion){
      const {m,points,curve}=motion
      const coords='matrix('+[m.a,m.b,m.c,m.d,m.e,m.f].join(' ')+')'
      path('path',{d:curve.d,transform:coords,fill:'none',stroke:'#F17B27','stroke-width':2*k,'stroke-dasharray':5*k+' '+3*k})
      points.forEach((pt,i)=>{
        if(pt.control){
          const edge=points[i-1].control?points[i+1]:points[i-1]
          path('line',{x1:pt.x,y1:pt.y,x2:edge.x,y2:edge.y,stroke:'#F17B27','stroke-width':k})
        }
        path('circle',{cx:pt.x,cy:pt.y,r:(pt.control?4:6)*k,fill:!i?'#13AD83':pt.control?'#FFFFFF':'#F17B27',stroke:pt.control?'#F17B27':'white','stroke-width':1.5*k})
      })
    }
  }
  for(const [a,v] of [['x',guideX],['y',guideY]]) if(v!=null) path('line',{
    x1:a==='x'?v:0,x2:a==='x'?v:W,y1:a==='y'?v:0,y2:a==='y'?v:H,stroke:'#e44595','stroke-width':k,'stroke-dasharray':'5 4'
  })
}
function rotatePoint(corners,k){
  const [a,b,,d]=corners
  const x1=(a.x+b.x)/2,y1=(a.y+b.y)/2
  const len=Math.max(.1,Math.hypot(a.x-d.x,a.y-d.y))
  return {x1,y1,x2:x1+(a.x-d.x)/len*22*k,y2:y1+(a.y-d.y)/len*22*k}
}
function stagePos(e){
  const r=$('stage').getBoundingClientRect()
  return {x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height}
}
function hitTest(pt,deep){
  const nodes=nodesOf(activePage)
  for(const n of nodes.reverse()){
    const l=n.layer
    if(!deep&&n.parentId||l.locked||!layerRef(l.id)) continue
    const b=n.box
    if(pt.x<b.x-4||pt.y<b.y-4||pt.x>b.x+b.w+4||pt.y>b.y+b.h+4) continue
    if(!n.matrix.is2D) return l.id
    const p=transformPoint(n.matrix.inverse(),pt.x,pt.y)
    const path=geometry(l)
    ctx.lineWidth=Math.max(9,l.stroke?.width||0)
    if(((l.type!=='line'&&l.fillOpacity!==0)&&ctx.isPointInPath(path,p.x,p.y))||ctx.isPointInStroke(path,p.x,p.y)) return l.id
  }
}
function pointerDown(e){
  if(e.button!==0||slideNow().type!=='canvas'||e.target===$('inlineEdit')) return
  $('stage').focus({preventScroll:true})
  const p=stagePos(e),k=W/$('stage').clientWidth
  const info=chosen.length===1?selectionItem(chosen[0]):null
  let mode='move',handle
  if(info&&!info.layer.locked){
    const br=info.corners[2],rot=rotatePoint(info.corners,k)
    if(!flowOwner(layerRef(info.layer.id))&&Math.hypot(p.x-br.x,p.y-br.y)<10*k) mode='resize'
    if(Math.hypot(p.x-rot.x2,p.y-rot.y2)<10*k) mode='rotate'
    handle=motionHandles(info)?.points.find(v=>Math.hypot(p.x-v.x,p.y-v.y)<10*k)
    if(handle) mode='motion'
  }
  if(mode==='move'){
    const id=hitTest(p,e.altKey)
    if(!chosen.includes(id)||e.shiftKey) choose(id,e.shiftKey)
    if(!id||!chosen.includes(id)) return
  }
  const refs=selectedRefs().filter(r=>!r.l.locked)
  if(!refs.length) return
  const parent=refs[0].parent
  const managed=flowOwner(refs[0])
  if(managed&&(mode==='move'||mode==='resize'))return
  const parentInverse=parent?childrenSpace(parent.id).inverse():new DOMMatrix()
  const origin=transformPoint(parentInverse,p.x,p.y)
  const frames=editorFrames()
  const starts=refs.map(r=>({...r.l,...frames.get(r.l.id)}))
  gesture={origin,starts,refs,parentInverse,mode,handle,drag:false}
  $('stage').setPointerCapture(e.pointerId)
  e.preventDefault()
}
function childrenSpace(id){
  const n=selectionItem(id)
  if(!n) return new DOMMatrix()
  const l=n.layer
  return n.matrix.scale(l.w/(l.viewW||l.w),l.h/(l.viewH||l.h))
}
function snap(origin,size,axis){
  const end=axis==='x'?W:H
  const list=[0,end/2,end]
  for(const l of activePage.layers) if(!chosen.includes(l.id)){
    const b=bounds(boxCorners(l))
    const s=axis==='x'?b.w:b.h
    list.push(b[axis],b[axis]+s/2,b[axis]+s)
  }
  let dist=4,guide=null
  for(const point of list) for(const pos of [origin,origin+size/2,origin+size]){
    if(Math.abs(point-pos)<Math.abs(dist)){guide=point;dist=point-pos}
  }
  return [Math.round(origin+(guide==null?0:dist)),guide]
}
function pointerMove(e){
  if(!gesture) return
  const {refs,starts,origin,mode,parentInverse}=gesture
  const pt=stagePos(e),p=transformPoint(parentInverse,pt.x,pt.y)
  const dx=p.x-origin.x,dy=p.y-origin.y
  if(!gesture.drag&&Math.hypot(dx,dy)<1) return
  if(!gesture.drag){remember();gesture.drag=true}
  guideX=guideY=null
  refs.forEach(({l,parent},i)=>{
    const a=starts[i]
    if(mode==='motion'){
      const {i,j}=gesture.handle
      const index=effectIndex(l),effects=layerEffects(l),b=layerEffects(a)[index]
      if(b.path||i===0){
        const commands=trajectory(b).commands.map(s=>s.slice())
        commands[i][j]=Math.round(commands[i][j]+dx)
        commands[i][j+1]=Math.round(commands[i][j+1]+dy)
        effects[index]={...b,path:commands.map(c=>c.join(' ')).join(' ')}
      }else effects[index]={...b,dx:Math.round((b.dx??120)+dx),dy:Math.round((b.dy||0)+dy)}
      storeEffects(l,effects)
    }else if(mode==='resize'){
      const angle=(a.rotate||0)*Math.PI/180,cs=Math.cos(angle),sn=Math.sin(angle)
      const dw=(dx*cs+dy*sn)*(a.flipH?-1:1),dh=(dy*cs-dx*sn)*(a.flipV?-1:1)
      const ratio=Math.max(.01,Math.max((a.w+dw)/a.w,(a.h+dh)/a.h))
      if(l.type==='group'&&!l.flow){l.viewW??=a.w;l.viewH??=a.h}
      l.w=Math.max(1,Math.round(e.shiftKey?a.w*ratio:a.w+dw))
      l.h=Math.max(1,Math.round(e.shiftKey?a.h*ratio:a.h+dh))
      const u=(l.w-a.w)*(a.flipH?-1:1),v=(l.h-a.h)*(a.flipV?-1:1)
      l.x=a.x+(a.w-l.w+u*cs-v*sn)/2
      l.y=a.y+(a.h-l.h+v*cs+u*sn)/2
    }else if(mode==='rotate'){
      const angle=q=>Math.atan2(q.y-a.y-a.h/2,q.x-a.x-a.w/2)
      const step=e.shiftKey?15:1
      l.rotate=Math.round(((angle(p)-angle(origin))*180/Math.PI+(a.rotate||0))/step)*step
    }else if(refs.length===1&&!e.altKey&&!parent&&!a.rotate){
      ;[l.x,guideX]=snap(a.x+dx,a.w,'x')
      ;[l.y,guideY]=snap(a.y+dy,a.h,'y')
    }else{l.x=Math.round(a.x+dx);l.y=Math.round(a.y+dy)}
  })
  activePage=layout(slideNow(),current,project)
  drawOn($('surface'),activePage)
  markSelection()
}
function pointerEnd(){
  if(!gesture) return
  const drag=gesture.drag
  gesture=null;guideX=guideY=null
  if(drag) refresh()
}
function inlineText(e){
  if(slideNow().type!=='canvas') return
  const id=hitTest(stagePos(e),true),raw=layerRef(id)?.l
  if(!raw||raw.locked) return
  panel='design';choose(id)
  if(raw.type==='webview')return editWebview(raw)
  if(raw.type!=='text'||raw.runs) return
  if(dataBinding(slideNow(),id))return notify('请在数据绑定面板刷新文案或先解除绑定')
  const {box,layer:l}=selectionItem(id),input=$('inlineEdit')
  const scale=$('stage').clientWidth/W
  Object.assign(input.style,{left:box.x/W*100+'%',top:box.y/H*100+'%',width:box.w/W*100+'%',height:Math.max(30,box.h*scale+4)+'px',font:fontOf({...l,size:l.size*scale}),textAlign:vertical(l)?({middle:'center',bottom:'right'})[l.valign]||'left':l.align,writingMode:l.writingMode||'horizontal-tb'})
  input.hidden=false;input.value=raw.text;input.focus();input.select()
  input.onblur=()=>{
    input.hidden=true
    if(input.value!==raw.text) mutate(()=>{raw.text=input.value})
  }
  input.onkeydown=evt=>{
    if(evt.key==='Escape'){input.value=raw.text;input.blur()}
    if(evt.key==='Enter'&&(evt.ctrlKey||evt.metaKey)) input.blur()
  }
}
function nudge(dx,dy){
  const refs=selectedRefs().filter(r=>!r.l.locked)
  if(!refs.length) return
  const owner=flowOwner(refs[0])
  if(owner){
    const delta=owner.flow.direction==='row'?dx:dy
    if(delta&&refs.length===1)shiftLayer(Math.sign(delta))
    return
  }
  const frames=editorFrames()
  remember('nudge'+chosen.join())
  for(const {l} of refs){
    const frame=frames.get(l.id)
    if(!frame)continue
    if(dx)l.x=frame.x+dx
    if(dy)l.y=frame.y+dy
  }
  refresh()
}
$('stage').onpointerdown=pointerDown
$('stage').onpointermove=pointerMove
$('stage').onlostpointercapture=pointerEnd
$('stage').ondblclick=inlineText
new ResizeObserver(()=>{
  $('scale').textContent=Math.round($('stage').clientWidth/W*100)+'%'
  if(activePage) markSelection()
}).observe($('stage'))
