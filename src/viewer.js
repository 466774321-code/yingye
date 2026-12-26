// The read-only handout never includes source code. Interactive export
// adds isolated widgets and compact, individually timed painting layers.
async function viewerData(input=project,options={}){
  const p=copyTree(withProjectIds(input))
  await prepareFonts(p)
  ensureValid(p)
  enforceDelivery(p,options.interactive===true?'interactiveHtml':'viewer',options)
  const width=options.width??1600,quality=options.quality??.94
  if(!Number.isInteger(width)||width<320||width>3840||!unit(quality)||!quality)throw Error('阅览宽度须为 320 至 3840 像素，质量须大于 0 且不超过 1')
  const targets=new Map(p.slides.map((s,i)=>[s.id,i]))
  const pages=[]
  for(const [i,s] of p.slides.entries()){
    const original=pageAt(p,i),interactive=options.interactive===true
    const playback=interactive?await replayData(original,width):null
    const scene=staticScene(original,interactive?'initial':options.state??p.staticState)
    const triggers=new Set(interactive?(original.interactions||[]).map(a=>a.on.sourceId):[])
    const links=[],texts=[],hidden=new Set(),masks=new Map()
    const images=await readyImages(scene.layers)
    for(const {layer:l,parentId,matrix,box} of nodesOf(playback?original:scene)){
      if(!l.opacity||l.reveal===0||hidden.has(parentId)){
        hidden.add(l.id)
        continue
      }
      const clip=inheritedClip(masks,l,parentId,matrix)
      if(!playback&&(box.x+box.w<=0||box.y+box.h<=0||box.x>=W||box.y>=H))continue
      const linked=l.jump||l.href||triggers.has(l.id)
      const visible=linked||!playback&&clip?projectedHit(hitOutline(l,images.get(imageFor(l))),matrix,clip,!playback):null
      if(!playback&&visible&&!visible.length)continue
      if(l.type==='text')texts.push(l.text)
      else if(l.type==='formula')texts.push(l.formula)
      else if(l.type==='table')texts.push(...l.rows.map(r=>r.join(' ')))
      else if(l.type==='chart')texts.push(...chartSeries(l),...l.data.map(r=>r.join(' ')))
      else if(l.alt)texts.push(l.alt)
      if(!linked)continue
      const points=visible.map(t=>[+t.x.toFixed(2),+t.y.toFixed(2)])
      const link={points,title:layerTitle(l),...(playback?{actor:l.id}:{})}
      if(triggers.has(l.id))links.push({...link,trigger:true})
      else if(l.href)links.push({...link,href:sourceLink(l.href)})
      else if(targets.has(l.jump))links.push({...link,page:targets.get(l.jump)})
    }
    const canvas=paintPage(canvasOf(width,width*H/W),scene,images)
    const image=canvas.toDataURL('image/jpeg',quality)
    canvas.width=canvas.height=1
    const text=[...new Set(texts.map(x=>x.trim()).filter(Boolean))].join('\n')
    const webviews=interactive?webItems(original):[]
    pages.push({title:s.title||('第 '+(i+1)+' 页'),text,image,links,notes:options.notes===true?s.notes:undefined,
      ...(s.advanceOnClick===false?{advanceOnClick:false}:{}),
      ...(playback?{playback}:{}),...(webviews.length?{webviews}:{})})
    options.progress?.(i+1,p.slides.length)
  }
  return {title:p.name,pages}
}
async function exportViewer(input=project,options={}){
  const items=[]
  for(const p of Array.isArray(input)?input:[input])items.push(await viewerData(p,options))
  if(!items.length)throw Error('请提供至少一份演示')
  const json=JSON.stringify(items).replaceAll('<','\\u003c')
  const online=items.some(book=>book.pages.some(page=>page.webviews?.some(w=>w.url)))
  let template=viewerTemplate
  if(online)template=template.replace("base-uri 'none'","frame-src https:; base-uri 'none'")
  // A srcdoc frame also inherits the parent's CSP. Let offline widgets use
  // embedded fonts and media without granting any new network permissions.
  if(options.interactive===true)template=template
    .replace("img-src data:; media-src","img-src data: blob:; font-src data: blob:; media-src data: blob:")
    .replace("script-src 'unsafe-inline';","script-src 'unsafe-inline' blob:;")
  const replay=items.some(b=>b.pages.some(p=>p.playback))
  template=template.replace('/*__REPLAY__*/',()=>replay?replayScript():'')
  const html=template.replace('/*__WEB_RUNTIME__*/',()=>options.interactive===true?webRuntimeSource:'').replace('__DECKS__',()=>json)
  return new Blob([html],{type:'text/html;charset=utf-8'})
}
function exportInteractive(input=project,options={}){
  return exportViewer(input,{...options,interactive:true})
}
