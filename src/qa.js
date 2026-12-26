function pageAt(p,index){
  if(!Number.isInteger(index)||!p?.slides?.[index]) throw Error('页面索引超出范围，第一页是 0')
  return layout(p.slides[index],index,p)
}
function nodesOf(page){
  const list=[]
  function visit(layers,parent,parentId,bleed=false){
    for(const l of layers){
      const corners=boxCorners(l,parent)
      const box=bounds(corners)
      list.push({layer:l,parentId,box,corners,bleed:bleed||l.bleed,matrix:parent.multiply(localMatrix(l))})
      if(l.type==='group') visit(l.children,childrenMatrix(l,parent),l.id,bleed||l.bleed||l.clip)
    }
  }
  visit(page.layers,new DOMMatrix(),null)
  return list
}
function inspectLayout(p=project,index=0){
  const page=pageAt(p,index)
  return describeLayout(p,index,page,nodesOf(page),objectPolicies(page.layers,p.mode))
}
function describeLayout(p,index,page,nodes,policies){
  const elements=nodes.map(({layer:l,box,parentId,corners})=>({
    id:l.id,parentId,name:layerTitle(l),type:l.type,box,corners,rotate:l.rotate,
    ...(l.flow?{flow:{...l.flow},flowMetrics:{...l.flowMetrics}}:{}),
    text:l.text,lines:l.lines,textHeight:l.textHeight,writingMode:l.writingMode,animation:l.animation,animations:l.animations,morph:l.morph,jump:l.jump,href:l.href,
    exportAs:l.exportAs,...policies.get(l.id)
  }))
  return {index,id:p.slides[index].id,...(page.interactions?{interactions:structuredClone(page.interactions)}:{}),...(page.sources?{sources:structuredClone(page.sources)}:{}),width:W,height:H,bg:page.bg,elements,issues:[...page.issues],warnings:[...page.warnings]}
}
function detectOverflow(p=project,index=0){
  return overflowProblems(nodesOf(pageAt(p,index)))
}
function overflowProblems(nodes){
  const problems=[]
  for(const {layer:l,box:b,bleed} of nodes){
    if(!bleed&&(b.x<-.5||b.y<-.5||b.x+b.w>W+.5||b.y+b.h>H+.5)){
      problems.push({id:l.id,type:'bounds',box:b,message:layerTitle(l)+' 超出画布'})
    }
    if(l.flow){
      const problem=flowOverflow(l)
      if(problem)problems.push(problem)
    }
    if(l.type==='text'){
      const {width,height}=textSize(l)
      if(!l.warp&&!l.textPath&&(height>l.h+1||width>l.w+1)){
        problems.push({id:l.id,type:'text',width,height,message:layerTitle(l)+' 文字可能溢出'})
      }
    }
  }
  return problems
}
function intersect(a,b){
  const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y)
  return {x,y,w:Math.max(0,Math.min(a.x+a.w,b.x+b.w)-x),h:Math.max(0,Math.min(a.y+a.h,b.y+b.h)-y)}
}
// Look for overlay typography, never for every occurrence of a word. Work
// within one sibling list so captions elsewhere remain independent.
function stacksOnPage(scene,index,nodes=nodesOf(scene)){
  const buckets=new Map(),locked=new Set(),hidden=new Set(),groups=[]
  for(const {layer:l,parentId,box} of nodes){
    if(l.locked||l.master||locked.has(parentId))locked.add(l.id)
    if(!l.opacity||hidden.has(parentId)){hidden.add(l.id);continue}
    if(l.type!=='text'||!l.text.trim()||l.textPath||vertical(l))continue
    const key=JSON.stringify([parentId,l.text])
    const all=buckets.get(key)||[]
    const overlaps=other=>{
      const hit=intersect(box,other)
      const a=hit.w*hit.h
      return a>0&&a/(other.w*other.h+box.w*box.h-a)>=.52
    }
    const hits=all.filter(g=>g.some(o=>overlaps(o.box)))
    const match=hits[0]||[]
    if(!hits.length)all.push(match)
    for(const group of hits.slice(1)){match.push(...group);all.splice(all.indexOf(group),1)}
    match.push({layer:l,box,parentId})
    buckets.set(key,all)
  }
  for(const all of buckets.values())for(const g of all){
    if(g.length<2||!g.some(({layer:l})=>l.warp||l.glow||l.stroke||l.reflection||l.pictureFill||l.size>=44))continue
    const {layer:l,parentId}=g[0]
    const blocked=g.some(o=>locked.has(o.layer.id)||o.layer.runs?.length)
    const box=bounds(g.flatMap(({box:b})=>[{x:b.x,y:b.y},{x:b.x+b.w,y:b.y+b.h}]))
    groups.push({index,text:l.text,ids:g.map(o=>o.layer.id),parentId,box,editable:!blocked})
  }
  return groups
}
function textStacks(p=project,index=0){
  return stacksOnPage(pageAt(p,index),index)
}
function replaceStack(p,index,id,text){
  if(typeof text!=='string'||!text.trim())throw Error('请提供新的文字')
  const stack=textStacks(p,index).find(s=>s.ids.includes(id))
  if(!stack)throw Error('未找到同组重叠文字，请刷新后查看')
  if(!stack.editable)throw Error('叠字含有锁定、母版或混排文字，请逐层处理')
  return applyPatches(p,stack.ids.map(id=>({index,id,changes:{text}})))
}
function detectOverlap(p=project,index=0){
  return overlapProblems(nodesOf(pageAt(p,index)))
}
// Use the same visible line boxes for diagnosis and placement. In particular,
// a short line is not as wide as the paragraph's editable frame.
function textInkBoxes({layer:l,matrix}){
  const rects=[]
  const area=box=>rects.push(bounds(boxCorners(box,matrix)))
  if(l.pathParts){
    for(const glyph of l.pathParts)area(glyph)
  }else if(vertical(l)){
    for(const {x,y,row:r} of columnPositions(l))if(r.width)area({x:x-r.size/2,y,w:r.size,h:r.width})
  }else if(l.warp)area({x:0,y:0,w:l.w,h:l.h})
  else{
    let y=l.valign==='middle'?(l.h-l.textHeight)/2:l.valign==='bottom'?l.h-l.textHeight:0
    for(const r of l.textRows){
      const x=l.align==='center'?(l.w-r.width)/2:l.align==='right'?l.w-r.width:0
      if(r.width>0)area({x,y:y+(r.height-r.size)/2,w:r.width,h:r.size})
      y+=r.height
    }
  }
  return rects
}
function inkOverlap(a,b){
  for(const u of a)for(const v of b){
    if(Math.min(u.x+u.w,v.x+v.w)-Math.max(u.x,v.x)<=2||Math.min(u.y+u.h,v.y+v.h)-Math.max(u.y,v.y)<=2)continue
    const hit=intersect(u,v)
    if(hit.w*hit.h>.06*Math.min(u.w*u.h,v.w*v.h))return hit
  }
}
function overlapProblems(nodes){
  const problems=[],boxes=[],ignored=new Set()
  for(const node of nodes){
    const {layer:l,parentId}=node
    if(l.allowOverlap||l.opacity===0||ignored.has(parentId)){ignored.add(l.id);continue}
    if(l.type==='text')boxes.push({id:l.id,label:layerTitle(l),lines:textInkBoxes(node)})
  }
  for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
    const a=boxes[i],b=boxes[j],area=inkOverlap(a.lines,b.lines)
    if(area)problems.push({type:'overlap',ids:[a.id,b.id],area,message:a.label+' 与 '+b.label+' 可能重叠'})
  }
  return problems
}
function luminance(rgb){
  const [r,g,b]=Array.from(rgb).slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
  return r*.2126+g*.7152+b*.0722
}
async function checkContrast(p=project,index=0){
  await prepareFonts(p)
  const page=pageAt(p,index)
  return contrastProblems(page,await readyImages(page.layers))
}
function contrastProblems(page,images){
  const canvas=canvasOf(W,H),c=canvas.getContext('2d',{willReadFrequently:true})
  c.fillStyle=page.bg;c.fillRect(0,0,W,H)
  const issues=[]
  function check(l,matrix,alpha){
    const m=matrix.multiply(localMatrix(l))
    if(l.type==='group'&&m.is2D){
      if(l.clip){c.save();c.setTransform(m);c.clip(geometry(l));c.resetTransform()}
      const inner=childrenMatrix(l,matrix)
      for(const child of l.children)check(child,inner,alpha*l.opacity)
      if(l.clip)c.restore()
      return
    }
    if(l.type!=='text'){
      if(!matrix.is2D) return
      c.save();c.setTransform(matrix);c.globalAlpha=alpha;paintLayer(c,l,images);c.restore()
      return
    }
    if(!alpha||!l.opacity)return
    let inkMap=null
    if(l.pictureFill&&images.get(l.resolved)){
      inkMap=canvasOf(96,96).getContext('2d',{willReadFrequently:true})
      inkMap.drawImage(images.get(l.resolved),0,0,96,96)
    }
    let worst=1
    function sample(part,x,y,dx,dy){
      if(!part.text.trim())return
      const s=part.style,threshold=s.size>=24||s.bold&&s.size>=19?3:4.5
      const ratios=[]
      for(const rel of [.15,.5,.85]){
        const point=transformPoint(m,x+dx*rel,y+dy*rel)
        if(point.x<0||point.y<0||point.x>=W||point.y>=H) continue
        const bg=c.getImageData(Math.floor(point.x),Math.floor(point.y),1,1).data
        const ink=l.fillOpacity===0&&l.stroke?.width?l.stroke:l
        const color=ink.gradient?gradientStops(ink.gradient).reduce((a,b)=>Math.abs(b.at-rel)<Math.abs(a.at-rel)?b:a).color:ink===l?s.color:ink.color
        const pixel=ink===l&&inkMap?inkMap.getImageData(clamp(Math.floor(96*(x+dx*rel)/l.w),0,95),clamp(Math.floor(96*(y+dy*rel)/l.h),0,95),1,1).data:null
        const fg=color.slice(1).match(/../g).map((hex,j)=>bg[j]+((pixel?pixel[j]:parseInt(hex,16))-bg[j])*(pixel?pixel[3]/255:1)*(s.opacity??1)*l.opacity*alpha*(ink===l?l.fillOpacity??1:ink.opacity??1))
        const a=luminance(bg),b=luminance(fg)
        ratios.push((Math.max(a,b)+.05)/(Math.min(a,b)+.05))
      }
      if(ratios.length){
        const ratio=ratios.sort((a,b)=>a-b)[Math.floor(ratios.length/2)]
        if(ratio/threshold<worst) worst=ratio/threshold
      }
    }
    if(l.pathParts){
      for(const g of l.pathParts)sample({style:g,text:g.text},g.x+g.w/2,g.y+g.h/2,0,0)
    }else if(vertical(l)){
      for(const {x,y,row} of columnPositions(l)){
        let top=y
        for(const part of row.parts){sample(part,x,top,0,part.w);top+=part.w}
      }
    }else{
      let y=l.valign==='middle'?(l.h-l.textHeight)/2:l.valign==='bottom'?l.h-l.textHeight:0
      for(const row of l.textRows){
        let x=l.align==='center'?(l.w-row.width)/2:l.align==='right'?l.w-row.width:0
        for(const part of row.parts){
          if(l.warp)sample(part,0,l.h/2,l.w,0)
          else sample(part,x,y+row.height/2,part.w,0)
          x+=part.w
        }
        y+=row.height
      }
    }
    if(worst<1) issues.push({id:l.id,type:'contrast',message:layerTitle(l)+' 局部对比度偏低，请复核'})
  }
  for(const l of page.layers) check(l,new DOMMatrix(),1)
  canvas.width=canvas.height=1
  return issues
}
function editabilityReport(mode){
  if(!modes.includes(mode))throw Error('导出模式无效')
  return {mode,pages:[],native:0,approx:0,raster:0,text:{total:0,editable:0},total:0,ratio:1}
}
function countEditability(report,page,index,policies,details=true){
  const objects=[]
  walk(page.layers,l=>{
    if(l.type==='group')return
    const policy=policies.get(l.id)
    report[policy.kind]++
    report.total++
    if(l.type==='text'){
      report.text.total++
      if(policy.kind!=='raster'&&!l.pathParts)report.text.editable++
    }
    if(details)objects.push({id:l.id,name:layerTitle(l),type:l.type,...policy})
  })
  if(details)report.pages.push({index,objects})
  if(report.total)report.ratio=report.native/report.total
}
function getEditability(p=project,mode=p.mode||'balanced',scenes){
  const report=editabilityReport(mode)
  for(const [i,s] of p.slides.entries()){
    const page=scenes?.get(i)??layout(s,i,p)
    countEditability(report,page,i,objectPolicies(page.layers,mode))
  }
  return report
}
async function renderSlide(p=project,index=0,options={}){
  await prepareFonts(p)
  return (await renderPage(pageAt(p,index),clamp(options.width||W,64,5120))).toDataURL('image/png')
}
async function renderOverview(p=project,options={}){
  await prepareFonts(p)
  const indices=pageNumbers(p,options.pages),sheet=overviewSheet(indices,options)
  for(const [i,index] of indices.entries()){
    const frame=await renderPage(pageAt(p,index),sheet.width)
    sheet.add(i,frame)
  }
  return sheet.finish()
}
function overviewSheet(indices,options={}){
  const cols=Math.min(indices.length,clamp(Math.round(options.columns||3),1,8))
  const width=Math.round(clamp(options.width||420,120,1280)),height=Math.round(width*H/W)
  const gap=16,rows=Math.ceil(indices.length/cols)
  const cw=cols*(width+gap)+gap,ch=rows*(height+gap+26)+gap
  if(cw*ch>60000000||ch>30000) throw Error('总览过大，请减少缩略图宽度或增加列数')
  const canvas=canvasOf(cw,ch),c=canvas.getContext('2d')
  c.fillStyle='#EBEDF2';c.fillRect(0,0,cw,ch)
  c.font='bold 14px sans-serif';c.fillStyle='#565A6A'
  function add(i,frame){
    const x=gap+i%cols*(width+gap),y=gap+Math.floor(i/cols)*(height+gap+26)
    c.drawImage(frame,x,y,width,height)
    c.fillText(String(indices[i]+1).padStart(2,'0'),x,y+height+19)
    frame.width=frame.height=1
  }
  return {width,add,finish:()=>canvas.toDataURL('image/png')}
}
// Match by page coordinates. A bounding box is a lead for inspection,
// not a causal attribution. Overlapping boxes can count the same pixel.
async function compareExport(p,index,actual,options={}){
  if(!validPhoto(actual)) throw Error('请提供对应 PPTX 页面的实际 PNG/JPEG 渲染图')
  const threshold=options.threshold??28,limit=options.limit??12
  if(!Number.isFinite(threshold)||threshold<0||threshold>255||!Number.isInteger(limit)||limit<1||limit>100)throw Error('差异阈值须为 0 到 255，结果数须为 1 到 100 的整数')
  await prepareFonts(p)
  const img=await getImage(sourceOf(actual)).promise
  if(!img||Math.abs(img.naturalWidth/img.naturalHeight-W/H)>.025) throw Error('请提供 16:9 的完整幻灯片')
  const scene=pageAt(p,index)
  const ref=await renderPage(scene),a=ref.getContext('2d').getImageData(0,0,W,H)
  const diff=canvasOf(W,H),c=diff.getContext('2d')
  c.drawImage(img,0,0,W,H)
  const b=c.getImageData(0,0,W,H)
  const adjustment=options.estimateTranslation&&options.focusBox?measureTranslation(a,b,options.focusBox):null
  const stride=W+1,len=stride*(H+1)
  const sums=new Uint32Array(len),changes=new Uint32Array(len)
  for(let y=0,j=0;y<H;y++){
    let total=0,count=0
    for(let x=0;x<W;x++,j+=4){
      const d=Math.abs(a.data[j]-b.data[j])+Math.abs(a.data[j+1]-b.data[j+1])+Math.abs(a.data[j+2]-b.data[j+2])
      total+=d
      if(d>threshold*3)count++
      const k=(y+1)*stride+x+1
      sums[k]=sums[k-stride]+total
      changes[k]=changes[k-stride]+count
      b.data[j]=Math.min(255,d);b.data[j+1]=d*.4/3;b.data[j+2]=d*.55/3;b.data[j+3]=255
    }
  }
  c.putImageData(b,0,0)
  const measure=({x,y,w,h})=>{
    const left=clamp(Math.floor(x),0,W),top=clamp(Math.floor(y),0,H)
    const right=clamp(Math.ceil(x+w),0,W),bottom=clamp(Math.ceil(y+h),0,H)
    const size=(right-left)*(bottom-top)
    if(!size)return
    const sum=v=>v[bottom*stride+right]-v[bottom*stride+left]-v[top*stride+right]+v[top*stride+left]
    const changed=sum(changes),mae=sum(sums)/(size*3)
    return {box:{x:left,y:top,w:right-left,h:bottom-top},changed,mae,changedRatio:changed/size}
  }
  const regions=[],objects=[],policies=objectPolicies(scene.layers,p.mode)
  if(changes[len-1]){
    for(let y=0;y<H;y+=80)for(let x=0;x<W;x+=80){
      const v=measure({x,y,w:80,h:80})
      if(v.changed)regions.push(v)
    }
    const hidden=new Set(),locked=new Set(),protectedIds=new Set(),sources=new Map()
    const page=p.slides[index]
    for(const info of scene.sources||[])for(const id of info.outputs){
      if(!sources.has(id))sources.set(id,[])
      sources.get(id).push(info.path)
    }
    const actions=new Set((page.interactions||[]).flatMap(actionIds))
    const required=new Set((p.delivery?.requires||[]).filter(t=>t.slideId===page.id).map(t=>t.objectId))
    for(const {layer:l,parentId,box} of nodesOf(scene)){
      if(l.locked||l.master||locked.has(parentId))locked.add(l.id)
      if(required.has(l.id)||actions.has(l.id)||l.jump||l.href||l.component||l.morph||l.exportAs||protectedIds.has(parentId))protectedIds.add(l.id)
      if(!l.opacity||hidden.has(parentId)){hidden.add(l.id);continue}
      if(l.type==='group')continue
      const v=measure(box)
      if(!v?.changed)continue
      objects.push({index,slideId:page.id,id:l.id,name:layerTitle(l),type:l.type,locked:locked.has(l.id),
        sources:sources.get(l.id)||[],protected:protectedIds.has(l.id),...policies.get(l.id),...v})
    }
    // Intersections are upper bounds. A foreground may be transparent.
    // Only select unambiguous objects for unattended comparison.
    for(const [z,o] of objects.entries()){
      const a=o.box
      const overlaps=[]
      for(const [j,other] of objects.entries()){
        if(z===j||j<z&&other.type!=='text')continue
        const b=other.box,x=Math.max(a.x,b.x),y=Math.max(a.y,b.y)
        const w=Math.min(a.x+a.w,b.x+b.w)-x,h=Math.min(a.y+a.h,b.y+b.h)-y
        if(w<=0||h<=0)continue
        const shared=measure({x,y,w,h}).changed
        if(shared>0)overlaps.push({id:other.id,above:j>z,shared})
        if(overlaps.length>=12)break
      }
      o.overlaps=overlaps
      o.confidence=o.changed<64||o.mae<.01?'low':overlaps.length?'ambiguous':'isolated'
      o.autoEligible=o.confidence==='isolated'&&!o.protected&&!o.locked
    }
    const score=v=>v.changed*Math.sqrt(v.changedRatio)
    for(const arr of [regions,objects])arr.sort((u,v)=>score(v)-score(u))
  }
  // Offer a reversible candidate for a high-impact style only. Keep regular
  // body copy, linked components and previously chosen settings untouched.
  const visual=objectPolicies(scene.layers,'visual')
  const suggestions=[],scores=[]
  for(const o of objects){
    if(o.locked||o.protected||o.type!=='text'||o.kind!=='native'||visual.get(o.id)?.kind!=='raster')continue
    const layer=byId(scene.layers,o.id)
    if(layer.exportAs||!layer.text.trim()||o.changed<64)continue
    scores.push(o.changed*Math.sqrt(o.changedRatio))
    suggestions.push({index,id:o.id,changes:{exportAs:'image'}})
  }
  const mae=sums[len-1]/(3*W*H)
  const focus=options.focusBox?measure(options.focusBox):null
  if(focus){
    const size=focus.box.w*focus.box.h
    focus.outsideChanged=changes[len-1]-focus.changed
    focus.outsideError=Math.round(sums[len-1]-focus.mae*3*size)
  }
  return {...(focus?{focus}:{}),...(adjustment?{adjustment}:{}),index,slideId:p.slides[index].id,width:W,height:H,threshold,mae,meanError:mae/255,changedRatio:changes[len-1]/(W*H),
    suggestions:suggestions.slice(0,limit),tieCount:scores.filter(n=>n===scores[0]).length,objects:objects.slice(0,limit),regions:regions.slice(0,limit),
    diff:options.includeDiff===false?undefined:diff.toDataURL()}
}
// Build a static paired experiment without modifying the source project.
// Alternative pages start from the same baseline, never from another trial.
function trialsFromReport(p,index,report,{limit=Math.min(12,Math.max(3,report.tieCount))}={}){
  if(!Number.isInteger(limit)||limit<1||limit>12)throw Error('请选择 1 至 12 个候选图层')
  const candidates=report.suggestions.slice(0,limit)
  if(!candidates.length)throw Error('本页没有需要对照的可编辑艺术字')
  const original=p.slides[index],s=asCanvas(original,index,p),used=new Set()
  walk(s.layers,l=>{
    if(l.type==='webview'){
      l.src=l.poster||webCover(l);l.type='image';l.fit='fill'
      for(const prop of ['html','css','javascript','url','poster'])delete l[prop]
    }
    if(l.type==='media'||l.type==='model3d'){
      const model=l.type==='model3d'
      l.src=model?modelInfo(l).poster:l.poster
      l.type='image';l.fit=model?'contain':l.fit||'cover'
      for(const prop of ['model','poster','autoplay','volume','mediaDelay'])delete l[prop]
    }
    if(l.type==='image')used.add(l.src)
    if(l.pictureFill)used.add(l.pictureFill)
    for(const prop of ['jump','href','animation','animations','morph','style'])delete l[prop]
  })
  const assets=Object.fromEntries(Object.entries(p.assets||{}).filter(([k])=>used.has(k)))
  const variants=[{name:'原始导出',id:null},...candidates.map((patch,i)=>{
    const l=byId(s.layers,patch.id),kind=l.glow?'发光':l.reflection?'倒影':l.pictureFill?'图片填充':l.stroke?'描边':warpNames[l.warp]||'文字'
    return {id:l.id,patch,kind,name:(i+1)+' · '+layerTitle(l)+' / '+kind}
  })]
  const name='第'+(index+1)+'页图层对照'
  const slides=variants.map((v,i)=>{
    const layers=copyTree(s.layers)
    if(v.id)byId(layers,v.id).exportAs='image'
    const notes='来源为「'+(original.title||name)+'」。'+(i?'仅把 '+v.id+' 转成图片。':'所有候选层都保留原样。')+
      '请按文件中的页序分别输出整页截图，与原始导出作配对比较。'
    return {id:'trial-'+i,title:v.name,notes,type:'canvas',bg:s.bg,layers}
  })
  const trial={name,slides,theme:copyTree(p.theme),mode:p.mode,assets:copyTree(assets),fonts:copyTree(p.fonts)}
  ensureValid(trial)
  return {index,project:trial,variants}
}
async function createTrials(p,index,actual,options={}){
  const report=await compareExport(p,index,actual,{threshold:options.threshold,limit:12,includeDiff:false})
  return trialsFromReport(p,index,report,options)
}
async function compareTrials(trials,images,options={}){
  const {project:trial,variants}=trials
  if(variants.length!==trial.slides.length)throw Error('无效的对照稿')
  const read=screenshotReader(images,variants.length)
  const results=[]
  for(let i=0;i<variants.length;i++){
    const {mae,changedRatio}=await compareExport(trial,0,await read(i),{threshold:options.threshold,includeDiff:false})
    results.push({...variants[i],page:i+1,mae,changedRatio,delta:i?mae-results[0].mae:0})
  }
  const best=results.reduce((a,b)=>b.mae<a.mae?b:a)
  return {results,best,patches:best.patch?[best.patch]:[]}
}
function patchElement(input,index,id,changes){
  return applyPatches(input,[{index,id,changes}])
}
function applyPatches(input,patches){
  if(!Array.isArray(patches)||!patches.length) throw Error('请提供非空 patches 数组')
  const p=copyTree(withProjectIds(input))
  for(const patch of patches) applyOne(p,patch)
  ensureValid(p)
  return p
}
function applyOne(p,{index,id,changes}){
  if(!id||typeof id!=='string') throw Error('请填写修改对象的 ID')
  const page=pageAt(p,index)
  if(page.issues.length) throw Error(page.issues.join('\n'))
  const protectedIds=new Set()
  let flow
  walk(page.layers,(layer,parent)=>{
    if(layer.id===id)flow=parent?.flow
    if(layer.locked||layer.master||protectedIds.has(parent?.id))protectedIds.add(layer.id)
  })
  const compiled=byId(page.layers,id)
  if(!compiled||protectedIds.has(id)) throw Error('对象不存在或已锁定 '+id)
  let s=p.slides[index]
  if(s.type!=='canvas'||!byId(s.layers,id)){
    s=p.slides[index]=asCanvas(s,index,p)
    s.master=false
  }
  const l=byId(s.layers,id)
  if(!l) throw Error('未找到对象 '+id)
  if(l.locked) throw Error('对象已锁定')
  if(!changes||typeof changes!=='object'||Array.isArray(changes)) throw Error('请输入修改字段')
  if(compiled.flow&&changes.flow===null)freezeFlow(l,compiled)
  const managed=flow&&flowAxes(flow,compiled)
  for(const [key,value] of Object.entries(changes)){
    if(managed&&['x','y','w','h'].includes(key)&&managed[key])throw Error(id+' 的 '+key+' 由组合自动排版控制')
    if(['id','type','prototype','constructor','__proto__'].includes(key)) throw Error('请保留对象 ID 和类型')
    if(key==='flow'&&value===null&&compiled.flow)continue
    if(value===null) delete l[key]
    else l[key]=structuredClone(value)
  }
  if(Object.hasOwn(changes,'text')&&!changes.runs) delete l.runs
}
// Keep validation and counts deck-wide, but only inspect pixels and produce
// font/object details for the requested pages. The same compiled scene drives
// contrast checks, overview, full-size screenshots and the AI patch targets.
async function reviewPages(p,indices,render){
  await prepareFonts(p)
  const errors=inspectHeader(p)
  if(errors.length)return {errors}
  const selected=new Set(indices),ids=new Set(),scenes=new Map(),rules=new Map()
  const summary=editabilityReport(p.mode??'balanced')
  for(const [index,slide] of p.slides.entries()){
    let scene
    const issues=inspectSlide(p,slide,index,ids,page=>{scene=page})
    errors.push(...issues)
    if(errors.length)continue
    const policies=objectPolicies(scene.layers,summary.mode)
    if(selected.has(index)){
      scenes.set(index,scene)
      rules.set(index,policies)
    }else countEditability(summary,scene,index,policies,false)
  }
  if(errors.length)return {errors}
  const fonts=await fontReport(p,scenes),pages=[],pool=new Map()
  for(const index of indices){
    const scene=scenes.get(index),policies=rules.get(index)
    const images=await readyImages(scene.layers,pool)
    const nodes=nodesOf(scene),item=describeLayout(p,index,scene,nodes,policies)
    countEditability(summary,scene,index,policies)
    const problems=[...overflowProblems(nodes),...overlapProblems(nodes),...contrastProblems(scene,images)]
    const stacks=stacksOnPage(scene,index,nodes)
    for(const v of problems){
      const ids=v.ids||[v.id]
      const stack=stacks.find(s=>ids.every(id=>s.ids.includes(id)))
      if(stack)v.stack=stack.ids
    }
    if(render)render(item,scene,nodes,images,pages.length)
    pages.push({...item,problems,stacks})
    scenes.delete(index)
    rules.delete(index)
  }
  if(indices.length!==p.slides.length)summary.scope='wholeProjectCounts'
  return {errors,pages,fonts,export:summary}
}
async function reviewProject(input=project,options={}){
  const p=copyTree(withProjectIds(input))
  return reviewPages(p,pageNumbers(p,options.pages))
}
async function feedbackBundle(input=project,options={}){
  const p=namedProject(input)
  const indices=pageNumbers(p,options.pages),sheet=overviewSheet(indices)
  const included=new Set(indices.map(i=>p.slides[i].id))
  const zip=new JSZip()
  const put=(name,url)=>zip.file(name,url.split(',')[1],{base64:true})
  const result=await reviewPages(p,indices,(page,scene,nodes,images,position)=>{
    const index=page.index
    sheet.add(position,paintPage(canvasOf(sheet.width,sheet.width*H/W),scene,images))
    const frame=paintPage(canvasOf(W,H),scene,images)
    put('slides/'+String(index+1).padStart(2,'0')+'.png',frame.toDataURL('image/png'))
    frame.width=frame.height=1
    const locks=revisionLocks(p,index,scene,nodes)
    page.requiresConversion=p.slides[index].type!=='canvas'
    for(const [i,object] of page.elements.entries()){
      const l=nodes[i].layer
      if(object.href){delete object.href;object.hasExternalLink=true}
      if(object.jump&&!included.has(object.jump)){delete object.jump;object.hasSlideLink=true}
      object.properties=feedbackProperties(l)
      object.protectedReason=locks.get(l.id)
      object.allowedChanges=locks.has(l.id)||!['text','rect','ellipse','path','image'].includes(l.type)?[]:revisionFields
    }
  })
  if(result.errors.length)throw Error(result.errors.join('\n'))
  result.baseRevision=await snapshotId({theme:'pine',...p})
  result.export.scope='wholeProjectCounts'
  put('overview.png',sheet.finish())
  zip.file('inspect.json',JSON.stringify(result,null,2))
  zip.file('AI.txt',[
    '请阅读 overview.png、各页预览和 inspect.json，检查视觉和可读性。保留事实与风格。',
    '请只返回 JSON。形如 '+JSON.stringify({baseRevision:result.baseRevision,patches:[{slideId:result.pages[0].id,id:'title',changes:{w:640}}]}),
    '复制 baseRevision，使用 pages[].id 作为 slideId。id 是对象标识。只提交 allowedChanges 列表内的数值字段，子对象坐标相对于组合。',
    '每个对象只修改一次。保留文字、字号、数据和行为。保护项不修改。网页与自动排版页需要用户同意转为自由画布。',
    '保持装饰性出血。没有需要修改的内容时，请说明理由。'
  ].join('\n'))
  return zip.generateAsync({type:'blob',compression:'DEFLATE'})
}
function parseProject(value){
  const raw=value.trim().replace(/^```(?:json|html)?/i,'').replace(/```$/,'').trim()
  return raw.startsWith('<')?{name:'网页演示',slides:parseArticles(raw)}:JSON.parse(raw)
}
window.Yingye=Object.freeze({
  loadModel,bakeModel,restoreModel,
  importWeb:webPackage.importWeb,webProject:webPackage.webProject,
  readSpreadsheet,parseStatistics:statistics.parse,statisticsProject,
  version:3,capabilities,prepareProject,planExport,verifyExport,auditRoundTrip,revision:contentId,fontReport,inspectDesign,updateDesign,planStates,expandStates,parseData,parseDataset,previewData,refreshData,applyDataPreview,appendProject,poseModel,panorama,frameCrop,maskNames,framePath,wordArt,wordArtNames,waveform,warpNames,validate:p=>inspect(withProjectIds(p)),warnings:p=>warningsFor(withProjectIds(p)),parse:parseProject,parseSVG:importSVG,importPptx,
  preview:(p,i)=>loadProject(p,i),getProject:()=>structuredClone(project),exportPptx:exportDeck,exportPdf,viewerData,exportViewer,exportInteractive,exportOfficeBundle,
  inspectLayout:(p=project,i)=>inspectLayout(withProjectIds(p),i),renderSlide,renderOverview,motionPlan:motionSummary,motionGraph,createTimeline,renderFrame,exportMovie,exportCaptions,detectOverlap,detectOverflow,checkContrast,
  compareDeck,refineExport,getEditability:(p=project,m)=>getEditability(withProjectIds(p),m),textStacks,replaceStack,patchElement,applyPatches,applyRevision,previewRevision,suggestLayout,refineLayout,feedbackBundle,compareExport,createTrials,compareTrials,review:reviewProject,
  toCanvas:(input,index)=>{const p=withProjectIds(input);return asCanvas(p.slides[index],index,p)}
})
