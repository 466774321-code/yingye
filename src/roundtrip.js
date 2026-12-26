// Audit the actual PowerPoint file. Reports identify changed fields without
// copying slide text, speaker notes, URLs, embedded code or media payloads.
function comparableTransform(a){
  if(a.type==='move'){
    // Compare the actual control points after DrawingML unit conversion.
    // This also normalises straight displacements and quadratic curves.
    return readMotionPath(motionPathXML(a))
  }
  if(a.type==='spin')return Math.round((a.degrees??360)*60000)
  if(a.type==='scale')return Math.round((a.factor??1.3)*100000)
  return a.type.startsWith('wipe')?directionOf(a):''
}
function comparableClicks(page){
  return (page.interactions||[]).map(a=>[a.id,a.on.sourceId,a.effects.map(v=>[v.targetId,v.type,
    ['appear','hide'].includes(v.type)?1:cycleLength(v),Math.round(v.delay||0),
    comparableTransform(v),v.easing||'linear',v.repeat||1,!!v.autoReverse])])
    .sort((a,b)=>a[0].localeCompare(b[0]))
}
function comparableMain(page){
  return timeline(page).ordered.map(({layer,step,start,end,effect:a})=>[
    layer.id,step,start,end,a.type,a.easing||'linear',a.repeat||1,!!a.autoReverse,
    comparableTransform(a)
  ])
}
function presentationNotes(slide,layers,p){
  const sources=new Set()
  walk(layers,l=>{
    const key=l.type==='image'?l.src:l.pictureFill
    if(key&&!Object.hasOwn(p.assets||{},key)&&Object.hasOwn(credits,key))sources.add(credits[key])
  })
  return [slide.notes,...sources].filter(Boolean).join('\n')
}
// PowerPoint receives a PNG for each WebP. Accept only a pixel-identical
// rendition, including its alpha channel. Compare in tiles to bound scratch
// space independently of the source dimensions or PNG encoder.
async function sameImagePixels(original,recovered){
  const pool=new Map()
  const [a,b]=await Promise.all([original,recovered].map(src=>getImage(src,pool).promise))
  if(!a||!b||a.naturalWidth!==b.naturalWidth||a.naturalHeight!==b.naturalHeight)return false
  const w=a.naturalWidth,h=a.naturalHeight
  if(!w||!h)return false
  const c=canvasOf(Math.min(w,512),Math.min(h,512)),ctx=c.getContext('2d',{willReadFrequently:true})
  const read=(img,x,y,dx,dy)=>{
    ctx.clearRect(0,0,dx,dy)
    ctx.drawImage(img,x,y,dx,dy,0,0,dx,dy)
    return new Uint32Array(ctx.getImageData(0,0,dx,dy).data.buffer)
  }
  try{
    for(let y=0;y<h;y+=c.height)for(let x=0;x<w;x+=c.width){
      const dx=Math.min(c.width,w-x),dy=Math.min(c.height,h-y)
      const p=read(a,x,y,dx,dy),q=read(b,x,y,dx,dy)
      for(let i=0;i<p.length;i++)if(p[i]!==q[i])return false
    }
    return true
  }finally{c.width=c.height=1}
}
// Compare the visible source window and the actual picture outline. Group
// scaling can change the path's coordinate system without changing its shape.
function samePictureOutline(l,r,a,b){
  if((l.mask==='ellipse')!==(r.mask==='ellipse')||!!l.cut!==!!r.cut)return false
  if(!l.cut){
    const radius=(t,g)=>Math.min(.5,(t.radius||0)/Math.min(g.dw,g.dh))
    return Math.abs(radius(l,a)-radius(r,b))<.00002
  }
  const left=l.cut.commands,right=r.cut.commands
  return left.length===right.length&&left.every((cmd,i)=>{
    const match=right[i]
    return cmd.length===match.length&&cmd[0]===match[0]&&cmd.slice(1).every((v,j)=>{
      const axis=j%2?'viewH':'viewW'
      return Math.abs(v/l.cut[axis]-match[j+1]/r.cut[axis])<.00002+.0002*(1/l.cut[axis]+1/r.cut[axis])
    })
  })
}
function plannedPictureClips(scene,mode){
  const map=new Map()
  function visit(list){
    for(const {l,list:children,pictureClip} of list){
      if(pictureClip)map.set(l.id,{l,pictureClip})
      if(children)visit(children)
    }
  }
  visit(nativePlan(scene.layers,mode).tree)
  return map
}
async function auditContent(before,after,plan,add){
  const conversions=new Map()
  const totals={pages:before.slides.length,objects:0,matched:0,text:0,tables:0,charts:0,assets:0,links:0,clicks:0,posters:0,raster:0}
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
  const bytes=data=>typeof data==='string'?data.replace(/^data:[^,]+,/,''):null
  const normal=s=>String(s||'').replace(/\r\n?/g,'\n')
  const expectedFonts=(before.fonts||[]).filter(f=>f.embed)
  const recoveredFonts=new Map((after.fonts||[]).filter(f=>f.embed).map(f=>[f.name,bytes(f.data)]))
  totals.fonts=expectedFonts.filter(f=>recoveredFonts.get(f.name)===bytes(f.data)).length
  if(totals.fonts!==expectedFonts.length||totals.fonts!==recoveredFonts.size)
    add('error','EMBEDDED_FONT_CHANGED','内嵌字体有缺失、增加或文件内容发生变化')
  for(const [index,slide] of before.slides.entries()){
    const current=after.slides[index],expected=plan.pages[index]
    const report=(code,message,id,severity='error')=>add(severity,code,message,{index,slideId:slide.id,...(id?{objectId:id}:{})})
    if(!current||current.id!==slide.id){report('SLIDE_CHANGED','页序或页面标识发生变化');continue}
    const scene=pageAt(before,index),next=pageAt(after,index)
    const actual=new Map(nodesOf(next).map(n=>[n.layer.id,n]))
    const policies=new Map(expected.objects.map(o=>[o.objectId,o]))
    let clips
    const flattened=new Set(),seen=new Set()
    if(slide.title&&slide.title!==current.title)report('TITLE_CHANGED','页面标题发生变化')
    if(normal(presentationNotes(slide,scene.layers,before))!==normal(current.notes))report('NOTES_CHANGED','讲稿或素材署名发生变化')
    if((slide.transition||'none')!==(current.transition||'none')||slide.advance!==current.advance||
      (slide.advanceOnClick!==false)!==(current.advanceOnClick!==false)||
      slide.transition&&slide.transition!=='none'&&((slide.duration||700)!==(current.duration||700)||
        ['wipe','push'].includes(slide.transition)&&directionOf(slide)!==directionOf(current)))report('TRANSITION_CHANGED','换页时间或转场设置发生变化')
    if(!equal(comparableClicks(scene),comparableClicks(next)))report('CLICKS_CHANGED','单击对象的触发关系、效果或时序发生变化')
    if(!equal(comparableMain(scene),comparableMain(next)))report('MOTION_CHANGED','主动画的时序、路径或目标发生变化')
    const refs=page=>timeline(page).ordered.filter(v=>v.effect.key||v.effect.relativeTo).map(v=>[v.layer.id,v.effect.key,v.effect.relativeTo])
    if(!equal(refs(scene),refs(next)))report('MOTION_REFS_CHANGED','主动画的命名或依赖已改变，实际时序另行核对',undefined,'warning')
    totals.clicks+=scene.interactions?.length||0
    for(const {layer:l,parentId,box} of nodesOf(scene)){
      const id=l.id,want=policies.get(id)
      seen.add(id)
      if(flattened.has(parentId)){flattened.add(id);continue}
      if(want.kind==='raster'&&l.type==='group')flattened.add(id)
      totals.objects++
      const item=actual.get(id),r=item?.layer
      if(!r){report('OBJECT_MISSING','未能按 ID 恢复对象',id);continue}
      totals.matched++
      if(l.jump||l.href)totals.links++
      if(l.jump!==r.jump||l.href!==r.href)report('LINK_CHANGED','链接或跳转目标发生变化',id)
      if(l.morph!==r.morph)report('MORPH_CHANGED','跨页对象标识发生变化',id)
      if(want.kind==='raster'||want.kind==='poster'){
        if(r.type!=='image')report('POSTER_MISSING','缺少预期的兼容图片',id)
        if(want.kind==='poster')totals.posters++
        else totals.raster++
        report('STATIC_FALLBACK',want.kind==='poster'?'按预检仅保留网页封面':'按预检使用局部图片',id,'warning')
        continue
      }
      const drawn=['path','ellipse','rect','line'].includes(l.type)&&['path','ellipse','rect','line'].includes(r.type)
      if(l.type!==r.type&&!drawn){report('TYPE_CHANGED','可编辑对象类型发生变化',id);continue}
      if(want.kind==='approx')report('APPROXIMATION','预检标明此对象为近似还原',id,'warning')
      else if(['x','y','w','h'].some(k=>Math.abs(item.box[k]-box[k])>1))
        report('GEOMETRY_CHANGED','回读包围框偏差超过 1 像素',id,'warning')
      if(!l.matrix&&['chart','table','model3d','text','image','media','group'].includes(l.type)){
        const angle=Math.abs(rot(l.rotate||0)-rot(r.rotate||0))
        if(Math.min(angle,21600000-angle)>1||!!l.flipH!==!!r.flipH||!!l.flipV!==!!r.flipV)
          report('TRANSFORM_CHANGED','回读旋转或翻转方向发生变化',id,'warning')
      }
      if(l.flow&&!r.flow)report('GROUP_FLOW_CHANGED','回读保留实际位置，组合自动排版未恢复',id,'warning')
      if(l.type==='text'){
        totals.text++
        if(normal(l.text)!==normal(r.text)){
          if(normal(l.lines.join('\n'))===normal(r.text))report('REFLOW_CHANGED','软折行变成固定换行',id,'warning')
          else report('TEXT_CHANGED','正文发生变化',id)
        }else if(!equal(l.lines,r.lines))report('LINES_CHANGED','回读文字折行发生变化',id,'warning')
        if(l.font!==r.font||Math.abs(l.size-r.size)>.02||!!l.bold!==!!r.bold)report('FONT_CHANGED','字号、字重或字体发生变化',id,'warning')
      }
      if(l.type==='chart'){
        totals.charts++
        if(!equal(l.data,r.data)||!equal(chartSeries(l),chartSeries(r))||(l.chartType||'bar')!==(r.chartType||'bar')||!!l.percent!==!!r.percent)
          report('CHART_CHANGED','图表类型、分类、系列、数值或百分比发生变化',id)
      }
      if(l.type==='table'){
        totals.tables++
        if(!equal(l.rows,r.rows))report('TABLE_CHANGED','单元格的数值、类型或文字发生变化',id)
      }
      if(l.type==='formula'&&l.formula!==r.formula)report('FORMULA_CHANGED','公式表示发生变化，请核对内容',id,'warning')
      if(l.type==='webview'){
        if(!equal(webRuntime.readSource(l),webRuntime.readSource(r)))report('WEB_CHANGED','网页源码或网址发生变化',id)
      }
      if(l.type==='media'&&((l.mediaDelay||0)!==(r.mediaDelay||0)||!!l.autoplay!==!!r.autoplay))
        report('PLAYBACK_CHANGED','媒体起播规则发生变化',id)
      async function resource(original,recovered){
        totals.assets++
        if(original&&recovered&&bytes(original)===bytes(recovered))return
        if(original?.startsWith('data:image/webp;')&&recovered?.startsWith('data:image/png;')){
          if(!conversions.has(original))conversions.set(original,new Map())
          const matches=conversions.get(original)
          if(!matches.has(recovered))matches.set(recovered,await sameImagePixels(original,recovered))
          if(matches.get(recovered))return
        }
        report('RESOURCE_CHANGED','内嵌资源缺失或内容发生变化',id)
      }
      if(l.type==='image'||l.pictureFill)await resource(l.resolved,r.resolved)
      if(l.type==='image'){
        if(want.kind==='approx')clips??=plannedPictureClips(scene,plan.mode)
        const planned=clips?.get(id)
        if(want.kind==='native'||planned){
          const img=await getImage(l.resolved).promise
          if(img){
            const expected=planned?clippedPicture(planned.l,planned.pictureClip,img):l
            const a=imageGeometry(expected,img),b=imageGeometry(r,img)
            if(['left','right','top','bottom'].some(k=>Math.abs(a[k]-b[k])>.00002))
              report('PICTURE_CROP_CHANGED','图片的原图取景范围发生变化',id,'warning')
            if(!samePictureOutline(expected,r,a,b))report('PICTURE_MASK_CHANGED','图片裁剪轮廓发生变化',id,'warning')
          }
        }
      }
      if(l.type==='media'){await resource(l.src,r.src);await resource(l.poster,r.poster)}
      if(l.type==='model3d'){
        const a=modelInfo(l),b=modelInfo(r)
        await resource(a.data,b.data)
        if(a.poster!==b.poster&&!await sameImagePixels(a.poster,b.poster))
          report('MODEL_POSTER_CHANGED','三维模型的预览图像发生变化',id)
        if((a.lighting??'classic')!==(b.lighting??'classic'))
          report('MODEL_LIGHT_CHANGED','三维模型的布光设置发生变化',id)
        if(!sameModelView(modelView(a),modelView(b)))
          report('MODEL_VIEW_CHANGED','三维模型的视口或透视相机发生变化',id)
        if(officePreview(l)!==officePreview(r))
          report('MODEL_PREVIEW_CHANGED','三维模型的 PowerPoint 首帧方式发生变化',id)
        const start=modelAngles(a.rotation),end=modelAngles(b.rotation)
        if(['x','y','z'].some(k=>Math.round(start[k]*60000)!==Math.round(end[k]*60000)))
          report('MODEL_POSE_CHANGED','三维模型的旋转角度发生变化',id)
      }
    }
    for(const id of actual.keys())if(!seen.has(id))report('EXTRA_OBJECT','回读增加了对象',id,'warning')
  }
  return totals
}
async function auditRoundTrip(input=project,artifact=null,options={}){
  const target=options.target??'pptx'
  if(!['pptx','officeBundle'].includes(target))throw Error('往返检查仅支持普通 PPTX 或交互 PPTX')
  if(artifact!=null&&!(artifact instanceof Blob))throw Error('请提供 PPTX 文件或 Blob')
  const p=prepareProject(input)
  if(options.mode)p.mode=options.mode
  await prepareFonts(p)
  const sourceRevision=await contentId(p),cycles=[],issues=[]
  let before=p
  for(let pass=1;pass<=(options.reopen===false?1:2);pass++){
    const add=(severity,code,message,location={})=>issues.push({pass,severity,code,message,...location})
    const plan=planExport(before,{target})
    const cycle={pass,ok:false}
    cycles.push(cycle)
    if(!plan.canExport){
      for(const d of plan.diagnostics)if(d.severity==='error')add('error',d.code,d.message,{index:d.index,objectId:d.objectId})
      break
    }
    try{
      const blob=pass===1&&artifact?artifact:await exportDeck(before,{office:target==='officeBundle'?{}:undefined})
      const result=await verifyExport(blob,{plan})
      cycle.fingerprint=result.fingerprint
      cycle.workbookPoints=result.pages.flatMap(page=>page.objects).reduce((n,obj)=>n+(obj.dataCheck?.points||0),0)
      for(const error of result.errors)add('error','STRUCTURE',error)
      const restored=await importPptx(blob)
      cycle.importWarnings=restored.warnings.length
      if(cycle.importWarnings)add('warning','IMPORT_WARNING','导入器给出 '+cycle.importWarnings+' 条兼容提示，请检查导入结果')
      cycle.summary=await auditContent(before,restored.project,plan,add)
      cycle.ok=!issues.some(v=>v.pass===pass&&v.severity==='error')
      before=restored.project
      if(!cycle.ok)break
    }catch{
      add('error','READBACK_FAILED','该轮无法完成导出或回读，请检查源文件、关联部件和对象格式')
      break
    }
  }
  return {version:1,sourceRevision,target,host:'HOST_NOT_RUN',ok:cycles.every(c=>c.ok),cycles,issues}
}
