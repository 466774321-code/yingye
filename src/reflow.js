// PowerPoint receives explicit lines so other renderers keep the layout.
// For an unchanged text frame, recover which of those lines were soft wraps.
// Only whitespace, break preferences and font candidates go into the marker.
function textFlowDescription(l){
  if(l.type!=='text'||l.wrap===false||l.warp||l.textPath||vertical(l)||!l.lines?.length)return
  const gaps=[],text=l.text.replace(/\r\n?/g,'\n')
  let index=0
  for(const [i,line] of l.lines.entries()){
    let next=index
    if(i){
      if(text[index]==='\n')next++
      else if(!text.startsWith(line,index))while(next<text.length&&/^[ \t]$/.test(text[next])&&!text.startsWith(line,next))next++
      gaps.push(text.slice(index,next))
    }
    if(!text.startsWith(line,next))return
    index=next+line.length
  }
  if(index!==text.length)return
  const info=JSON.stringify({v:1,gaps,keep:l.webWrap?.keep??true,wordBreak:l.wordBreak,overflowWrap:l.overflowWrap,fallbacks:l.fallbacks})
  if(info.length<=65536)return info
}
function flowStamp(shape,info){
  const body=child(shape,'txBody'),size=child(desc(child(shape,'spPr'),'xfrm'),'ext')
  if(!body||!size)return
  return contentId([info,attr(size,'cx'),attr(size,'cy'),xmlSerializer.serializeToString(body)])
}
async function markTextFlow(shape,marker,l){
  const info=textFlowDescription(l)
  if(!info||!globalThis.crypto?.subtle)return
  const hash=await flowStamp(shape,info)
  if(hash){marker.setAttribute('flow',info);marker.setAttribute('flowStamp',hash)}
}
async function recoverTextFlow(shape,nv,l){
  const marker=nv.getElementsByTagNameNS(yyNS,'object')[0],info=attr(marker,'flow')
  if(!info||info.length>65536||!globalThis.crypto?.subtle)return l
  try{
    if(attr(marker,'flowStamp')!==await flowStamp(shape,info))return l
    const {v,gaps,keep,wordBreak,overflowWrap,fallbacks}=JSON.parse(info)
    if(v!==1||!Array.isArray(gaps)||gaps.some(s=>typeof s!=='string'||!/^([ \t]*|\n)$/.test(s))||typeof keep!=='boolean')return l
    const lines=l.text.split('\n')
    if(lines.length!==gaps.length+1)return l
    const at=[]
    let text=lines[0]
    for(const [i,gap] of gaps.entries()){
      text+=gap
      if(gap!=='\n')at.push(text.length)
      text+=lines[i+1]
    }
    let runs=l.runs
    if(runs){
      let i=0
      runs=runs.map(r=>r.text==='\n'?{...r,text:gaps[i++]}:r).filter(r=>r.text)
      if(i!==gaps.length||runs.map(r=>r.text).join('')!==text)return l
    }
    const updated={...l,wrap:true,runs,text,wordBreak,overflowWrap,fallbacks}
    if(!checkText(updated))return l
    updated.webWrap={key:wrapKey(updated),at,keep}
    return updated
  }catch{return l}
}

// The native image may be smaller than its contain frame or cropped by a
// cover frame. Restore that frame only if its actual geometry and preview
// bytes are unchanged. PowerPoint edits otherwise take precedence.
async function pictureStamp(shape,info,src,cache){
  const xf=child(shape,'xfrm')||child(child(shape,'spPr'),'xfrm')
  if(!xf||!src)return
  if(!cache.has(src))cache.set(src,contentId(src))
  const crop=desc(shape,'srcRect')
  return contentId([info,await cache.get(src),attr(xf,'rot'),...['flipH','flipV'].map(k=>xmlFlag(xf,k)?'1':''),
    ...['x','y'].map(k=>attr(child(xf,'off'),k)),...['cx','cy'].map(k=>attr(child(xf,'ext'),k)),
    ...['l','t','r','b'].map(k=>attr(crop,k))])
}
async function markPictureFrame(shape,marker,l,cache,converted){
  if(!globalThis.crypto?.subtle||l.crop||l.fit==='fill'||l.type==='model3d'&&shape.localName!=='graphicFrame')return
  // Bind the frame to the bytes in the package, including a WebP's PNG rendition.
  const input=imageFor(l),src=converted.get(input)??input
  if(!src)return
  const {x,y,w,h,fit,focusX,focusY}=l
  const info=JSON.stringify({v:1,x,y,w,h,fit,focusX,focusY,...(l.bleed?{bleed:true}:{})})
  const hash=await pictureStamp(shape,info,src,cache)
  if(hash){marker.setAttribute('frame',info);marker.setAttribute('frameStamp',hash)}
}
async function recoverPictureFrame(shape,nv,b,src,cache){
  const marker=nv.getElementsByTagNameNS(yyNS,'object')[0],info=attr(marker,'frame')
  if(!info||info.length>1024||!globalThis.crypto?.subtle)return b
  try{
    if(await pictureStamp(shape,info,src,cache)!==attr(marker,'frameStamp'))return b
    const {v,x,y,w,h,fit,focusX,focusY,bleed}=JSON.parse(info)
    if(v!==1||![x,y,w,h].every(Number.isFinite)||!positive(w)||!positive(h)||![undefined,'cover','contain'].includes(fit)||!unit(focusX??.5)||!unit(focusY??.5))return b
    const result={...b,x,y,w,h,fit,focusX,focusY}
    if(bleed===true)result.bleed=true
    delete result.crop
    return result
  }catch{return b}
}

// A viewer uses the regular PowerPoint group. Retain just the numeric
// layout rule, never data sources, hidden children or extra text. The stamp
// covers group transforms and all visible descendants after finalization.
const flowView=Symbol('flowView')
async function markGroupFlow(shape,marker,g){
  if(!globalThis.crypto?.subtle||!g.children.length)return
  const info=JSON.stringify({v:1,rule:g.flow,...g[flowView]})
  marker.setAttribute('arrange',info)
  marker.setAttribute('arrangeStamp',await groupShapeDigest(shape,info))
}
async function recoverGroupFlow(shape,nv,group,assets){
  const marker=nv.getElementsByTagNameNS(yyNS,'object')[0],info=attr(marker,'arrange')
  if(!info||info.length>1024||!globalThis.crypto?.subtle||!group.children.length)return group
  try{
    if(attr(marker,'arrangeStamp')!==await groupShapeDigest(shape,info))return group
    const {v,rule,autoW,autoH}=JSON.parse(info)
    if(v!==1||!rule||typeof autoW!=='boolean'||typeof autoH!=='boolean')return group
    const candidate={...group,flow:rule}
    if(autoW&&Math.abs(group.viewW-group.w)<.001)delete candidate.viewW
    if(autoH&&Math.abs(group.viewH-group.h)<.001)delete candidate.viewH
    // Font substitution, quantization and unsupported objects can change
    // a fresh layout even when all stored XML is intact. Prefer actual frames.
    const [trial]=compileLayers([candidate],{assets})
    if(!trial||trial.children.length!==group.children.length)return group
    for(const [i,l] of trial.children.entries()){
      const actual=group.children[i]
      if(l.id!==actual.id||['x','y','w','h'].some(k=>Math.abs(l[k]-actual[k])>.01))return group
    }
    return candidate
  }catch{return group}
}
