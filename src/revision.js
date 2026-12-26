// Geometry-only, revision-bound patches from an external reviewer. The
// legacy edit API is separate so it cannot silently opt out of these checks.
const revisionFields=Object.freeze(['x','y','w','h'])
function revisionLocks(p,index,scene=pageAt(p,index),nodes=nodesOf(scene)){
  const slide=p.slides[index]
  const targets=new Set((slide.interactions||[]).flatMap(actionIds))
  const locks=new Map()
  for(const binding of p.bindings||[])if(binding?.slideId===slide.id)locks.set(binding.objectId,'数据绑定')
  for(const {layer:l} of nodes)if(l.type==='line')for(const id of [l.from,l.to])if(id)locks.set(id,'连接线端点')
  for(const {layer:l,parentId} of nodes){
    const reason=locks.get(parentId)||locks.get(l.id)||(l.flow?'组合自动排版':l.master?'母版':l.locked?'已锁定':
      !l.opacity?'已隐藏':l.component?'组件实例':l.jump||l.href||targets.has(l.id)?'点击与链接':
      layerEffects(l).length||l.morph?'动画或跨页匹配':
      ['webview','model3d','media','chart','formula','table','line'].includes(l.type)?'数据、媒体或关联对象':'')
    if(reason)locks.set(l.id,reason)
  }
  return locks
}
function revisionKey(value){
  return value&&typeof value==='object'&&!Array.isArray(value)
}
function checkIssueIncrease(nodes,dest,index,ids){
  const list=map=>[...overflowProblems(map.values()),...overlapProblems(map.values())].filter(x=>(x.ids||[x.id]).some(id=>ids.has(id)))
  const key=i=>JSON.stringify([i.type,...(i.ids||[i.id])])
  const old=new Map(list(nodes).map(x=>[key(x),x]))
  for(const issue of list(dest)){
    const prev=old.get(key(issue))
    if(!prev||issue.type==='overlap'&&issue.area.w*issue.area.h>prev.area.w*prev.area.h+1)throw Error('第 '+(index+1)+' 页修改产生新的版面问题。'+issue.message)
    if(issue.type==='text'){
      const a=nodes.get(issue.id).layer,b=dest.get(issue.id).layer
      if(Math.max(0,issue.width-b.w)>Math.max(0,prev.width-a.w)+1||
        Math.max(0,issue.height-b.h)>Math.max(0,prev.height-a.h)+1)throw Error('文字溢出加重 '+issue.id)
    }
  }
}
// Compile each page once per side of a review, regardless of patch count.
// Keep the scene nodes only on pages whose geometry will be compared.
function revisionScenes(p,selected){
  const stats=editabilityReport(p.mode??'balanced'),scenes=new Map()
  const errors=inspect(p,(scene,index)=>{
    if(scene.issues.length)return
    countEditability(stats,scene,index,objectPolicies(scene.layers,stats.mode),false)
    if(selected.has(p.slides[index].id))scenes.set(index,scene)
  })
  if(errors.length)throw Error(errors.join('\n'))
  return {stats,scenes}
}
async function previewRevision(input,envelope){
  const p=namedProject(input),batch=copyTree(envelope)
  if(!revisionKey(batch)||Object.keys(batch).some(k=>!['patches','baseRevision'].includes(k))||
    !Array.isArray(batch.patches)||!batch.patches.length||batch.patches.length>512)throw Error('需要 baseRevision 和 1 至 512 项 patches')
  const {baseRevision,patches}=batch
  if(!/^[0-9a-f]{64}$/.test(baseRevision)||baseRevision!==await snapshotId({theme:'pine',...p}))
    throw Error('STALE_REVISION 工程版本已变化，请基于最新反馈包重新修改')
  await prepareFonts(p)
  const selected=new Set(patches.map(v=>v?.slideId))
  const {stats:before,scenes}=revisionScenes(p,selected),next=copyTree(p)
  const indexes=new Map(p.slides.map((s,i)=>[s.id,i]))
  const plans=new Map(),changes=[],conversions=[]
  for(const patch of patches){
    if(!revisionKey(patch)||Object.keys(patch).some(k=>!['slideId','id','changes'].includes(k))||
      !indexes.has(patch.slideId)||!triggerKey(patch.id)||!revisionKey(patch.changes))throw Error('请检查每项修改的 slideId、id 和 changes')
    const {id,slideId}=patch,index=indexes.get(slideId),s=p.slides[index]
    if(!plans.has(index)){
      const scene=scenes.get(index),list=nodesOf(scene),targets=new Map()
      if(s.type!=='canvas'){
        conversions.push({index,slideId,type:s.type||'auto'})
        next.slides[index]=asCanvas(s,index,p)
      }
      walk(next.slides[index].layers,l=>targets.set(l.id,l))
      plans.set(index,{targets,locks:revisionLocks(p,index,scene,list),ids:new Set(),nodes:new Map(list.map(n=>[n.layer.id,n]))})
    }
    const {nodes,locks,ids,targets}=plans.get(index)
    const layer=nodes.get(id)?.layer
    if(ids.has(id))throw Error('同一对象请合并为一项修改 '+id)
    if(!layer||!['text','rect','ellipse','path','image'].includes(layer.type)||locks.has(id))
      throw Error('不允许修改 '+id+'，'+(locks.get(id)||'对象不存在或不支持局部排版'))
    const entries=Object.entries(patch.changes)
    if(!entries.length||entries.some(([key,v])=>!revisionFields.includes(key)||!Number.isFinite(v)||Math.abs(v)>20000||(['w','h'].includes(key)&&v<=0)))
      throw Error('排版修改只允许有限数值 x、y、w、h，宽高必须大于零')
    if(!targets.has(id)||targets.get(id).locked)throw Error('无法直接回写对象 '+id)
    Object.assign(targets.get(id),patch.changes)
    ids.add(id)
    changes.push({index,id,slideId,changes:patch.changes,from:Object.fromEntries(entries.map(([k])=>[k,layer[k]]))})
  }
  const {stats:after,scenes:updated}=revisionScenes(next,selected)
  if(after.text.editable<before.text.editable||after.text.total!==before.text.total||after.raster>before.raster)
    throw Error('排版修改可能损失可编辑对象')
  for(const [index,{ids,nodes,locks}] of plans){
    const dest=new Map(nodesOf(updated.get(index)).map(n=>[n.layer.id,n]))
    for(const [id,node] of nodes){
      const now=dest.get(id)
      if(!now||now.layer.type!==node.layer.type||node.layer.text!==now.layer.text||node.layer.jump!==now.layer.jump||node.layer.href!==now.layer.href)
        throw Error('对象内容或链接变更 '+id)
      if(!ids.has(id))continue
      const {x,y,w,h}=now.box
      if(!node.bleed&&(x<-.5||y<-.5||x+w>W+.5||y+h>H+.5))throw Error('修改后对象超出页面 '+id)
      for(const [other] of locks){
        const target=nodes.get(other)
        if(!target||!target.layer.opacity)continue
        const old=intersect(node.box,target.box),future=intersect(now.box,target.box)
        if(future.w*future.h>old.w*old.h+1)throw Error('可能遮挡受保护对象 '+other)
      }
    }
    checkIssueIncrease(nodes,dest,index,ids)
  }
  if(next.delivery)enforceDelivery(next,'pptx')
  return {project:next,baseRevision,changes,conversions,editableText:after.text.editable}
}
async function applyRevision(input,envelope,options={}){
  const result=await previewRevision(input,envelope)
  if(result.conversions.length&&options.allowConversion!==true)throw Error('该修改需要把网页或自动排版页转为自由画布，请先检查转换预览')
  if(await contentId(input)!==result.baseRevision)throw Error('STALE_REVISION 校验时工程已变化')
  return result.project
}
function pageNumbers(p,indices){
  const values=indices??p.slides.map((_,i)=>i)
  if(!Array.isArray(values)||!values.length||new Set(values).size!==values.length||
    values.some(i=>!Number.isInteger(i)||i<0||i>=p.slides.length))throw Error('需要不重复的有效页面序号，第一页为 0')
  return [...values]
}
function feedbackProperties(layer){
  // Whitelist scalar design properties. URLs, code, blobs, component
  // definitions, notes and private data sources do not belong in feedback.
  const keys=['type','x','y','w','h','color','rotate','font','size','bold','leading','spacing',
    'opacity','align','valign','wrap','fillOpacity','radius','italic','fit','exportAs','viewW','viewH','writingMode']
  return Object.fromEntries(keys.filter(k=>['string','number','boolean'].includes(typeof layer[k])).map(k=>[k,layer[k]]))
}

// Estimate one bounded translation for a single isolated text box. A
// sampled improvement is only a proposal. Re-rendering the file decides.
function measureTranslation(reference,actual,box){
  const a=reference.data,b=actual.data,radius=6
  const x0=Math.max(radius,Math.floor(box.x)),x1=Math.min(W-radius,Math.ceil(box.x+box.w))
  const y0=Math.max(radius,Math.floor(box.y)),y1=Math.min(H-radius,Math.ceil(box.y+box.h))
  const area=(x1-x0)*(y1-y0)
  if(x0>=x1||y0>=y1||area<100)return
  const sample=Math.max(1,Math.ceil(Math.sqrt(area/24000)))
  function error(dx,dy){
    let total=0
    const d=(dy*W+dx)*4
    for(let y=y0;y<y1;y+=sample)for(let x=x0;x<x1;x+=sample){
      const i=4*(y*W+x),j=i-d
      total+=Math.abs(a[i]-b[j])+Math.abs(a[i+1]-b[j+1])+Math.abs(a[i+2]-b[j+2])
    }
    return total
  }
  const baseline=error(0,0)
  if(!baseline)return
  let best=baseline,result
  for(let dx=-radius;dx<=radius;dx++)for(let dy=-radius;dy<=radius;dy++){
    const d=error(dx,dy)
    if(d<best){result={dx,dy,sampledGain:1-d/baseline};best=d}
  }
  if(result&&result.sampledGain>.05)return result
}

// One proposal per page and a maximum of two verification passes. Both
// compare against the same original Canvas reference, including unchanged
// pages and pixels outside the proposed patch. No live model is required.
async function refineLayout(input,renderer,options={}){
  if(typeof renderer!=='function')throw Error('需要可复测的整稿渲染器')
  const original=copyTree(input)
  await prepareFonts(original)
  const p=prepareProject(original),stats=getEditability(p)
  const {maxChanges=p.slides.length,minGain=.02,threshold=28}=options
  if(!Number.isInteger(maxChanges)||maxChanges<0||!Number.isFinite(minGain)||minGain<0||minGain>255||
    !Number.isFinite(threshold)||threshold<0||threshold>255)throw Error('修改上限、最小改善量或差异阈值无效')
  const {proposal,rejected}=options.proposal?{proposal:copyTree(options.proposal),rejected:[]}:await suggestLayout(original,{pages:options.pages,maxMove:0})
  if(options.proposal)await previewRevision(original,proposal)
  const pages=new Map(p.slides.map((s,i)=>[s.id,i]))
  const focusBoxes={},selection=new Map()
  for(const patch of proposal.patches){
    const {id,slideId,changes}=patch,index=pages.get(slideId)
    if(selection.size>=maxChanges||selection.has(index)){rejected.push({index,id,reason:'达到本轮修改上限'});continue}
    const page=pageAt(p,index),node=nodesOf(page).find(n=>n.layer.id===id)
    if(p.slides[index].type!=='canvas'||node.parentId||node.layer.rotate||node.layer.matrix||node.layer.type!=='text'){
      rejected.push({index,id,reason:'只自动复测独立的画布文字框'});continue
    }
    const a=node.box,b={...a,...changes}
    const pad=12,x=Math.max(0,Math.min(a.x,b.x)-pad),y=Math.max(0,Math.min(a.y,b.y)-pad)
    focusBoxes[index]={x,y,w:Math.max(a.x+a.w,b.x+b.w)-x+pad,h:Math.max(a.y+a.h,b.y+b.h)-y+pad}
    selection.set(index,patch)
  }
  let environment,pass=0
  const capture=async(doc,phase)=>{
    const blob=await exportDeck(doc,{requires:doc.delivery?.requires??[]})
    const meta={phase,count:doc.slides.length,pass:pass++}
    const frames=await renderer(blob,meta)
    const {identity,images}=await checkedFrames(blob,frames,meta.count,environment,true)
    environment??=identity
    const comparison=await compareDeck(p,images,{threshold,focusBoxes,limit:100,estimateTranslation:phase==='baseline'&&!options.proposal})
    return {blob,comparison,pass:meta.pass}
  }
  const initial=await capture(p,'baseline'),before=initial.comparison
  const report={before,after:before,pass:0,patches:[],rejected,trials:[],strategy:'layout',baseRevision:proposal.baseRevision,
    textBefore:stats.text,textAfter:stats.text,threshold,minGain,maxChanges,mode:stats.mode}
  const fallback={project:original,blob:initial.blob,report}
  for(const [index,{id}] of selection){
    const o=before.pages[index].objects.find(x=>x.id===id)
    if(o?.confidence==='isolated'&&!o.locked){
      const shift=before.pages[index].adjustment
      if(shift){
        const patch=selection.get(index),l=byId(pageAt(p,index).layers,id)
        const changes={...patch.changes}
        if(shift.dx)changes.x=(changes.x??l.x)+shift.dx
        if(shift.dy)changes.y=(changes.y??l.y)+shift.dy
        selection.set(index,{...patch,changes})
      }
      continue
    }
    rejected.push({index,id,reason:'未找到可单独归因的显著差异'})
    selection.delete(index)
  }
  try{
    for(let attempt=0;attempt<2&&selection.size;attempt++){
      const entries=Array.from(selection),patches=entries.map(([,v])=>v)
      const next=await applyRevision(original,{baseRevision:proposal.baseRevision,patches})
      const changed=getEditability(next)
      if(changed.text.editable!==stats.text.editable||changed.raster!==stats.raster)throw Error('对象可编辑性变化')
      for(const [index,{id}] of entries){
        if(detectOverflow(next,index).some(i=>i.id===id))throw Error(id+' 修改后仍存在溢出')
        const old=await checkContrast(p,index),updates=await checkContrast(next,index)
        if(updates.some(i=>!old.some(j=>j.id===i.id)))throw Error('第 '+(index+1)+' 页出现新的低对比度文字')
      }
      const candidate=await capture(next,'verify'),after=candidate.comparison
      for(const [index,actual] of after.pages.entries()){
        const prev=before.pages[index]
        if(!selection.has(index)){
          if(actual.mae>prev.mae||actual.changedRatio>prev.changedRatio)throw Error('未改动的第 '+(index+1)+' 页退化')
          continue
        }
        const id=selection.get(index).id,a=actual.focus,b=prev.focus
        if(a.outsideError>b.outsideError||a.outsideChanged>b.outsideChanged)throw Error('第 '+(index+1)+' 页修改范围之外的区域退化')
        const accepted=actual.mae<prev.mae&&prev.mae-actual.mae>=minGain&&actual.changedRatio<=prev.changedRatio&&a.mae<b.mae&&a.changed<=b.changed
        report.trials.push({index,attempt:attempt+1,winner:accepted?id:null,results:[
          {id:null,name:'原始导出',mae:prev.mae},{id,name:'文字框调整',mae:actual.mae}]})
        if(!accepted){
          rejected.push({index,id,reason:'实际画面没有达到改善要求'})
          selection.delete(index)
        }
      }
      if(selection.size===patches.length){
        const resolved=entries.map(([index,v])=>({index,...v}))
        return {project:next,blob:candidate.blob,report:{...report,patches:resolved,after,pass:candidate.pass,textAfter:changed.text}}
      }
    }
  }catch(e){
    report.interrupted=true
    rejected.push({reason:'整稿复测未通过，已保留原稿。'+e.message})
  }
  return fallback
}
