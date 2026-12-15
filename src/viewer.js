// The read-only handout never includes source code. Interactive export
// adds isolated widgets on top of the same frozen slide and navigation.
async function viewerData(input=project,options={}){
  const p=copyTree(input)
  await prepareFonts(p)
  ensureValid(p)
  const width=options.width??1600,quality=options.quality??.94
  if(!Number.isInteger(width)||width<320||width>3840||!unit(quality)||!quality)throw Error('阅览宽度须为 320 至 3840 像素，质量须大于 0 且不超过 1')
  const targets=new Map(p.slides.map((s,i)=>[s.id,i]))
  const pages=[]
  for(const [i,s] of p.slides.entries()){
    const scene=pageAt(p,i),links=[],texts=[],hidden=new Set()
    for(const {layer:l,parentId,corners,box} of nodesOf(scene)){
      if(!l.opacity||hidden.has(parentId)){
        hidden.add(l.id)
        continue
      }
      if(box.x+box.w<=0||box.y+box.h<=0||box.x>=W||box.y>=H)continue
      if(l.type==='text')texts.push(l.text)
      else if(l.type==='formula')texts.push(l.formula)
      else if(l.type==='table')texts.push(...l.rows.map(r=>r.join(' ')))
      else if(l.type==='chart')texts.push(...chartSeries(l),...l.data.map(r=>r.join(' ')))
      else if(l.alt)texts.push(l.alt)
      if(!l.jump&&!l.href)continue
      const points=corners.map(t=>[+t.x.toFixed(2),+t.y.toFixed(2)])
      if(l.href)links.push({points,title:layerTitle(l),href:sourceLink(l.href)})
      else if(targets.has(l.jump))links.push({points,title:layerTitle(l),page:targets.get(l.jump)})
    }
    const canvas=await renderPage(scene,width)
    const image=canvas.toDataURL('image/jpeg',quality)
    canvas.width=canvas.height=1
    const text=[...new Set(texts.map(x=>x.trim()).filter(Boolean))].join('\n')
    const webviews=options.interactive===true?webItems(scene):[]
    pages.push({title:s.title||('第 '+(i+1)+' 页'),text,image,links,notes:options.notes===true?s.notes:undefined,
      ...(s.advanceOnClick===false?{advanceOnClick:false}:{}),
      ...(webviews.length?{webviews}:{})})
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
  const template=online?viewerTemplate.replace("base-uri 'none'","frame-src https:; base-uri 'none'"):viewerTemplate
  const html=template.replace('/*__WEB_RUNTIME__*/',()=>options.interactive===true?webRuntimeSource:'').replace('__DECKS__',()=>json)
  return new Blob([html],{type:'text/html;charset=utf-8'})
}
function exportInteractive(input=project,options={}){
  return exportViewer(input,{...options,interactive:true})
}
