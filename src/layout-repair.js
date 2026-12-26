// A local pass over ordinary slide text. All candidates are returned as
// revision-bound geometry edits. Never write through to the source layers.
function layoutLimits({margin=0,gap=8,maxMove=64,maxChanges=512}){
  if(![margin,gap,maxMove].every(n=>Number.isFinite(n)&&n>=0)||margin>=H/2||
    !Number.isInteger(maxChanges)||maxChanges<0||maxChanges>512)
    throw Error('页边距须在 0 到 360 像素之间且小于 360，间隔和移动上限须为非负数，修改上限为 0 至 512 的整数')
  return {margin,gap,maxMove,maxChanges}
}
function layoutProblems(nodes,margin){
  const texts=nodes.filter(n=>n.layer.type==='text')
  const out=overflowProblems(texts)
  if(margin)for(const {layer:l,box:b,bleed} of texts){
    if(bleed||out.some(v=>v.id===l.id&&v.type==='bounds'))continue
    if(Math.min(b.x,b.y,W-b.x-b.w,H-b.y-b.h)<margin-.5)out.push({type:'margin',id:l.id})
  }
  return out.concat(overlapProblems(nodes))
}
function fitTextFrame(l){
  // Expanding about the text anchor normally leaves the ink exactly in place.
  // Re-measure if width changes, including soft wraps in imported frames.
  const first=textSize(l)
  const w=first.width>l.w+1?Math.ceil(first.width)+2:l.w
  const textRowsForWidth=w===l.w?l.textRows:textRows({...l,w})
  const textHeight=textRowsForWidth.reduce((sum,row)=>sum+row.height,0)
  const h=textHeight>l.h+1?Math.ceil(textHeight)+2:l.h
  const x=l.x-(w-l.w)*(l.align==='center'?.5:l.align==='right'?1:0)
  const y=l.y-(h-l.h)*(l.valign==='middle'?.5:l.valign==='bottom'?1:0)
  return {...l,x,y,w,h,textRows:textRowsForWidth,textHeight,lines:textRowsForWidth.map(r=>r.parts.map(s=>s.text).join(''))}
}
function repairBlock(node,locks,stacked){
  const {layer:l,parentId,bleed}=node
  if(locks.has(l.id))return locks.get(l.id)
  if(stacked.has(l.id)||l.allowOverlap||bleed)return '保留叠字、允许重叠或出血的设计'
  if(!triggerKey(l.id)||!l.text.trim()||parentId||l.matrix||l.rotate||l.flipH||l.flipV||l.warp||l.textPath||vertical(l)||
    l.glow||l.stroke||l.reflection||l.shadow||l.pictureFill||l.gradient||l.blur||l.backdrop||l.blend&&l.blend!=='normal'||l.exportAs==='image')
    return '组合、装饰文字或特殊排版需要人工检查'
}
function repairPlacement(source,obstacles,locks,{margin,gap,maxMove}){
  const l=source.layer,frame=fitTextFrame(l)
  const right=W-margin-frame.w,bottom=H-margin-frame.h
  if(right<margin||bottom<margin||overflowProblems([{layer:frame,box:frame,bleed:true}]).length)
    return {reason:'文字框无法放入可用区域'}
  const lines=textInkBoxes({layer:frame,matrix:localMatrix(frame)})
  const positions=[]
  function offer(x,y){
    x=clamp(x,margin,right);y=clamp(y,margin,bottom)
    const dx=x-frame.x,dy=y-frame.y,move=Math.hypot(dx,dy)
    if(move>maxMove+1e-6||positions.some(v=>v.x===x&&v.y===y))return
    positions.push({x,y,dx,dy,move})
  }
  offer(frame.x,frame.y)
  if(!positions.length)return {reason:'移回页面所需的距离超过移动上限'}
  const shift=({dx,dy})=>lines.map(r=>({...r,x:r.x+dx,y:r.y+dy}))
  const origin=positions[0],start=shift(origin),conflicts=new Set()
  const active=obstacles.filter(o=>o.layer.id!==l.id&&o.layer.opacity)
  for(const o of active){
    if(!o.ink||!inkOverlap(start,o.ink))continue
    conflicts.add(o.layer.id)
    // Separate along the text's existing reading order. Test both axes, so a
    // neighbouring column can move sideways without changing its baseline.
    const a=bounds(start.flatMap(box=>[{x:box.x,y:box.y},{x:box.x+box.w,y:box.y+box.h}]))
    const b=bounds(o.ink.flatMap(box=>[{x:box.x,y:box.y},{x:box.x+box.w,y:box.y+box.h}]))
    const down=a.y+a.h/2>=b.y+b.h/2,rightward=a.x+a.w/2>=b.x+b.w/2
    offer(origin.x,origin.y+(down?b.y+b.h+gap-a.y:b.y-gap-a.y-a.h))
    offer(origin.x+(rightward?b.x+b.w+gap-a.x:b.x-gap-a.x-a.w),origin.y)
  }
  const area=(a,b)=>{const r=intersect(a,b);return r.w*r.h}
  let reason='移动上限内没有空位'
  for(const pos of positions.sort((a,b)=>a.move-b.move)){
    const layer={...frame,x:pos.x,y:pos.y},ink=shift(pos)
    const obstacle=active.find(o=>{
      const t=o.layer
      if(o.ink){
        if(inkOverlap(ink,o.ink))return true
        // Clamping a proposal at the page edge must not defeat the chosen gap.
        if(conflicts.has(t.id)&&gap&&ink.some(a=>o.ink.some(b=>a.x<b.x+b.w+gap-1e-6&&b.x<a.x+a.w+gap-1e-6&&
          a.y<b.y+b.h+gap-1e-6&&b.y<a.y+a.h+gap-1e-6)))return true
        if(!locks.has(t.id))return false
      }
      const old=area(l,o.box),next=area(layer,o.box)
      const container=o.z<source.z&&!o.parentId&&['rect','image'].includes(t.type)&&!t.rotate&&!t.matrix&&old>=l.w*l.h-.01
      if(container&&next<layer.w*layer.h-.01)return true
      if(next<=old+1)return false
      return !container||locks.has(t.id)
    })
    if(obstacle){
      reason='可能遮挡或越过 '+obstacle.layer.id
      continue
    }
    const changes=Object.fromEntries(revisionFields.filter(k=>Math.abs(l[k]-layer[k])>1e-6).map(k=>[k,layer[k]]))
    if(!Object.keys(changes).length)continue
    return {layer,ink,changes,moved:pos.move>1e-6||frame.w!==l.w}
  }
  return {reason}
}
async function repairPage(p,index,scene,limits,budget){
  const slide=p.slides[index],nodes=nodesOf(scene),problems=layoutProblems(nodes,limits.margin)
  const result={index,slideId:slide.id,before:problems.length,after:problems.length,repairs:[],rejected:[]}
  if(!problems.length)return result
  const locks=revisionLocks(p,index,scene,nodes)
  const stacked=new Set(stacksOnPage(scene,index,nodes).flatMap(s=>s.ids))
  const live=nodes.map((n,z)=>({...n,z,ink:n.layer.type==='text'?textInkBoxes(n):null}))
  const byKey=new Map(live.map(n=>[n.layer.id,n])),edits=new Map(),reasons=new Map()
  const ids=i=>i.ids||[i.id]
  for(const problem of problems){
    const targets=ids(problem)
    if(targets.some(id=>edits.has(id)))continue
    // Prefer to keep the earlier object fixed. Try the other participant if
    // the later one is locked or has no space in its column.
    for(const id of targets.slice().reverse()){
      const node=byKey.get(id)
      const blocked=slide.type!=='canvas'?'需要先转换为画布':repairBlock(node,locks,stacked)||
        (edits.size>=budget?'达到本轮修改上限':'')
      if(blocked){reasons.set(id,blocked);continue}
      const next=repairPlacement(node,live,locks,limits)
      if(next.reason){reasons.set(id,next.reason);continue}
      edits.set(id,next)
      Object.assign(node,{layer:next.layer,box:next.layer,ink:next.ink,matrix:localMatrix(next.layer)})
      break
    }
  }
  let remaining=problems
  if(edits.size){
    const candidate={...scene,layers:scene.layers.map(l=>edits.get(l.id)?.layer??l)}
    remaining=layoutProblems(live,limits.margin)
    // New placements must not introduce low-contrast text. Reject this page
    // together if the moves depend on each other. Other pages stay independent.
    let reason
    if([...edits.values()].some(v=>v.moved)){
      const images=await readyImages(scene.layers)
      const old=new Set(contrastProblems(scene,images).map(v=>v.id))
      const issue=contrastProblems(candidate,images).find(v=>!old.has(v.id))
      if(issue)reason='本页调整会导致 '+issue.id+' 的文字对比度过低'
    }
    if(reason){
      for(const id of edits.keys())reasons.set(id,reason)
      remaining=problems
    }else{
      for(const [id,{changes}] of edits)result.repairs.push({id,slideId:slide.id,changes,
        issues:problems.filter(v=>ids(v).includes(id)).map(v=>v.type)})
    }
  }
  result.after=remaining.length
  for(const problem of remaining){
    const [id]=ids(problem)
    result.rejected.push({index,id,...problem.ids&&{ids:problem.ids},type:problem.type,
      reason:ids(problem).map(k=>reasons.get(k)).filter(Boolean).join('，')||'未找到合适的位置'})
  }
  return result
}
async function suggestLayout(input=project,options={}){
  const p=namedProject(input),indices=pageNumbers(p,options.pages),limits=layoutLimits(options)
  const selected=new Set(indices),scenes=new Map(),pages=[],patches=[],rejected=[]
  await prepareFonts(p)
  const errors=inspect(p,(scene,index)=>{if(selected.has(index))scenes.set(index,scene)})
  if(errors.length)throw Error(errors.join('\n'))
  const baseRevision=await snapshotId({theme:'pine',...p})
  for(const index of indices){
    const page=await repairPage(p,index,scenes.get(index),limits,limits.maxChanges-patches.length)
    pages.push(page)
    rejected.push(...page.rejected)
    for(const {slideId,id,changes} of page.repairs)patches.push({slideId,id,changes})
    scenes.delete(index)
  }
  return {proposal:{baseRevision,patches},rejected,pages,limits}
}
