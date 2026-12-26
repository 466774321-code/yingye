// Public, data-only contract shared by the editor, CLI and AI integrations.
// Never infer that an Office host was tested from the presence of an XML part.
const deliveryNames=Object.freeze({pptx:'普通 PPTX',officeBundle:'交互 PPTX 和启动器',interactiveHtml:'交互 HTML',viewer:'静态阅览 HTML',pdf:'PDF',video:'视频'})
const abilityNames=Object.freeze({editText:'整段修改文字',editShape:'编辑几何图形',editData:'编辑图表数据',editCells:'编辑表格',editFormula:'编辑公式',
  replaceImage:'替换图片',click:'对象点击',jump:'幻灯片跳转',href:'打开链接',animate:'主动画',runWeb:'运行网页',playMedia:'播放媒体',rotateModel:'旋转模型'})
const interactionSchema={
  type:'array',maxItems:256,items:{type:'object',required:['id','on','mode','effects'],additionalProperties:false,
    properties:{id:{type:'string',minLength:1,maxLength:512},mode:{const:'once'},
      on:{type:'object',required:['event','sourceId'],additionalProperties:false,properties:{event:{const:'click'},sourceId:{type:'string',minLength:1,maxLength:512}}},
      effects:{type:'array',minItems:1,maxItems:128,items:{type:'object',additionalProperties:false,required:['targetId','type'],properties:{
        targetId:{type:'string',minLength:1,maxLength:512},type:{enum:Object.keys(objectEffectNames)},
        delay:{type:'number',minimum:0,maximum:3600000},duration:{type:'number',minimum:1,maximum:3600000},
        direction:{enum:Object.keys(directionNames)},easing:{enum:Object.keys(easingLabels)},
        dx:{type:'number'},dy:{type:'number'},path:{type:'string',minLength:1},
        degrees:{type:'number',minimum:-3600,maximum:3600},factor:{type:'number',exclusiveMinimum:0,maximum:100},
        repeat:{type:'integer',minimum:1,maximum:1000},autoReverse:{type:'boolean'}
      }}}}}
}
function capabilities(target='pptx'){
  if(!Object.hasOwn(deliveryNames,target))throw Error('未知交付格式 '+target)
  const native=['pptx','officeBundle'].includes(target),web=['officeBundle','interactiveHtml'].includes(target)
  return {version:1,target,cancelPptx:true,targets:{...deliveryNames},abilities:{...abilityNames},size:{width:W,height:H,unit:'px'},timeUnit:'ms',
    modes:[...modes],native,web,dependencies:target==='officeBundle'?['PowerPoint','contentAddIn','HTTPS player','Office.js']:[],
    objectClicks:native?'experimental':target==='interactiveHtml'?'once':target==='video'?'recorded':'static',host:'HOST_NOT_RUN',
    timing:{stepUnit:'ms',anchors:['with','after'],absoluteStart:'at',scope:'sameStep'},
    requirements:{fields:['slideId','objectId','ability'],optionalTargets:Object.keys(deliveryNames),defaultScope:'all'},
    groupFlow:{defaults:{...flowDefaults},directions:['row','column'],align:Object.keys(flowAlign),justify:Object.keys(flowJustify),
      html:{attribute:'data-flow',modes:['auto','fixed'],display:'flex',wrap:false},unit:'px',export:'fixedFrames',reimport:'unchangedGroups'},
    layoutRepair:{defaults:layoutLimits({}),unit:'px',fields:[...revisionFields],scope:'canvasText'},
    modelBake:{sizes:[...bakeSizes],lighting:Object.keys(bakeLights),defaults:{...defaultBake},
      strength:{min:.1,max:.95},scope:'staticGLB',offline:true,restore:'project'},
    mainSequence:native||['video','interactiveHtml'].includes(target)?Object.keys(motionLabels):[],
    statePages:{method:'jump',maxStates:maxPageStates,requiresPreview:true},dataBindings:Object.keys(bindingKinds),
    interactions:structuredClone(interactionSchema),limits:{webPackageBytes:24*1024*1024,localModules:256,moduleDepth:64}}
}
function namedProject(input){
  const p=copyTree(withProjectIds(input))
  if(!Array.isArray(p?.slides)||p.slides.some(s=>!s||typeof s!=='object'||Array.isArray(s)))ensureValid(p)
  for(const s of p.slides)if(s.type==='canvas'&&!Array.isArray(s.layers))throw Error('请提供 layers 数组')
  return assignIds(p)
}
function prepareProject(input){
  const p=namedProject(input)
  ensureValid(p)
  return p
}
function planExport(input=project,options={}){return deliveryPlan(withProjectIds(input),options)}
function checkDelivery(settings){
  const flags=['requireInteractive','allowExternalRuntime','offline']
  const allowed=['requires',...flags]
  if(typeof settings!=='object'||Array.isArray(settings)||Object.keys(settings).some(k=>!allowed.includes(k)))throw Error('工程 delivery 仅支持 '+allowed.join('、'))
  if(settings.requires!==undefined&&!Array.isArray(settings.requires)||flags.some(k=>settings[k]!==undefined&&typeof settings[k]!=='boolean'))
    throw Error('请检查交付要求和格式')
}
function requirementsFor(list,target){
  return list.filter(item=>{
    if(!triggerKey(item?.slideId)||!triggerKey(item.objectId)||typeof item.ability!=='string'||!Object.hasOwn(abilityNames,item.ability))
      throw Error('每项交付要求需要有效的 slideId、objectId 和 ability')
    if(item.targets===undefined)return true
    const targets=item.targets
    if(!Array.isArray(targets)||!targets.length||new Set(targets).size!==targets.length||
      targets.some(key=>typeof key!=='string'||!Object.hasOwn(deliveryNames,key)))
      throw Error('交付要求 targets 应为不重复的非空格式列表，可选 '+Object.keys(deliveryNames).join('、'))
    return targets.includes(target)
  })
}
function deliveryPlan(input,options,validated){
  if(input.delivery!=null)checkDelivery(input.delivery)
  const request={...input.delivery,...options}
  const {target='pptx',mode=input.mode??'balanced',requires=[],requireInteractive=false,allowExternalRuntime=true,offline=false}=request
  const cap=capabilities(target),p={...input,mode}
  if(!Array.isArray(requires)||[requireInteractive,allowExternalRuntime,offline].some(v=>typeof v!=='boolean'))throw Error('请检查交付要求和格式')
  const active=requirementsFor(requires,target)
  const screen=['pdf','viewer','interactiveHtml'].includes(target)
  const scenes=validated||[]
  const errors=validated?[]:inspect(p,(page,i)=>{scenes[i]=page})
  const pages=[],diagnostics=[],needs=new Set(cap.dependencies)
  const summary={objects:0,editableText:0,text:0,webviews:0,posters:0,online:0,clicks:0,approx:0,raster:0}
  const add=(severity,code,message,ids={},alternatives=[])=>diagnostics.push({severity,code,message,...ids,alternatives})
  for(const err of errors)add('error','INVALID_PROJECT',err)
  if(!errors.length)for(const [index,s] of p.slides.entries()){
    const original=scenes[index],slideId=s.id??null
    if(!validated)scenes[index]=null
    const page=['pdf','viewer'].includes(target)?staticScene(original,request.state??p.staticState):original
    const policies=objectPolicies(page.layers,mode),nodes=nodesOf(page)
    const sources=new Set((s.interactions||[]).map(a=>a.on.sourceId))
    const recording=target==='video'?request.actions??input.playback?.actions:null
    const recorded=new Set(Array.isArray(recording)?recording.filter(a=>a?.slideId===slideId).map(a=>a.sourceId):[])
    const objects=[]
    const issue=(level,code,msg,id,alts)=>add(level,code,msg,{index,slideId,objectId:id},alts)
    for(const warning of page.warnings)issue('warning','LAYOUT_WARNING',warning)
    const hidden=new Set()
    const inherited=new Set(),masks=new Map(),mobile=new Set()
    for(const {layer:l,parentId,box,matrix} of nodes){
      const rule=policies.get(l.id),native=cap.native&&rule.kind!=='raster'
      let visible=!!l.opacity&&l.reveal!==0&&!hidden.has(parentId),outside=false
      if(!visible)hidden.add(l.id)
      if(screen&&visible){
        const clip=inheritedClip(masks,l,parentId,matrix)
        // An initially clipped actor can still enter its viewport later.
        if(target==='interactiveHtml'&&(mobile.has(parentId)||layerEffects(l).some(a=>['move','spin','scale','zoom','left','rise'].includes(a.type))))
          mobile.add(l.id)
        if((clip||box.x<0||box.y<0||box.x+box.w>W||box.y+box.h>H)&&!projectedHit(hitOutline(l),matrix,clip,true).length){
          if(mobile.has(l.id))issue('info','MOTION_VISIBILITY','初始位置不可见，请检查动效过程中的点击范围',l.id)
          else{outside=true;visible=false}
        }
      }
      if(l.master||inherited.has(parentId))inherited.add(l.id)
      const features=[]
      let kind=cap.native?rule.kind:'static'
      const addFeature=(ability,allowed,description,alts)=>{
        if(allowed&&visible)features.push(ability)
        else issue(requireInteractive?'error':'warning','INTERACTION_LOST',
          outside?'对象完全位于画布或组合可见范围之外，无法使用“'+abilityNames[ability]+'”':description,l.id,alts)
      }
      if(native){
        if(l.type!=='model3d'&&(imageFor(l)||(l.pictureFill?l.resolved:''))?.startsWith('data:image/webp;'))
          issue('info','WEBP_TO_PNG','WebP 将转为 PNG 嵌入，回读按像素核对',l.id)
        const key={text:l.pathParts?'':'editText',chart:'editData',table:'editCells',formula:'editFormula',rect:'editShape',ellipse:'editShape',path:'editShape',line:'editShape',image:'replaceImage'}[l.type]
        if(key)features.push(key)
        if(l.pathParts)issue('info','TEXT_SPLIT','沿路径排列的文字分为多个字形，不能整段编辑',l.id)
      }
      if(l.type==='webview'){
        summary.webviews++
        const invalid=target==='officeBundle'&&!!(parentId||l.matrix||l.rotate||l.flipH||l.flipV)
        if(invalid)issue('error','WEB_TRANSFORM','交互 PPTX 中的网页要放在顶层，不能旋转、翻转或变换',l.id,['interactiveHtml'])
        const runs=cap.web&&!invalid&&visible
        if(runs){
          kind=target==='officeBundle'?'addIn':'web'
          if(l.url){
            summary.online++
            needs.add('internet')
            issue(offline?'error':'warning','ONLINE_WEB','在线网页需联网，目标站点可能禁止嵌入',l.id)
          }
        }else{kind='poster';summary.posters++}
        addFeature('runWeb',runs,'网页区域只显示封面，无法执行脚本',['interactiveHtml','officeBundle'])
      }else if(cap.native&&rule.kind!=='native'){
        issue('warning',rule.kind==='raster'?'RASTERIZED':'APPROXIMATION',rule.reason||'外观近似',l.id)
      }
      if(sources.has(l.id)){
        const message=target!=='video'?'对象点击将变为静态画面':recorded.has(l.id)?'按记录时间回放，成片不能再点击':
          '没有录制此点击，目标保留'+((request.missing??input.playback?.missing)==='final'?'结束':'初始')+'状态'
        addFeature('click',native||target==='interactiveHtml',message,['pptx','interactiveHtml'])
        summary.clicks++
        if(native)issue('info','TRIGGER_EXPERIMENTAL','对象触发器需在目标 PowerPoint 放映并保存重开验证',l.id)
      }
      if(l.jump||l.href)addFeature(l.jump?'jump':'href',target!=='video',visible?'此交付格式不支持链接':'当前状态隐藏了链接对象',['pptx','pdf'])
      if(layerEffects(l).length)addFeature('animate',cap.native||['interactiveHtml','video'].includes(target),'此格式无法回放主动画',['pptx','interactiveHtml','video'])
      if(l.type==='media')addFeature('playMedia',native,'媒体对象不支持点击播放',['pptx'])
      if(l.type==='model3d')addFeature('rotateModel',native,'3D 模型只显示预览图',['pptx'])
      if(l.type!=='group'){
        summary.objects++
        if(l.type==='text'){summary.text++;if(features.includes('editText'))summary.editableText++}
        if(kind==='raster'||kind==='approx')summary[kind]++
      }
      objects.push({objectId:l.id,parentId,type:l.type,kind,features,visible,box,master:inherited.has(l.id),
        ...(l.jump&&target!=='video'?{jumpIndex:p.slides.findIndex(v=>v.id===l.jump)}:{})})
    }
    pages.push({index,slideId,objects,sources:structuredClone(page.sources||[]),interactions:structuredClone(s.interactions||[])})
  }
  if(target==='officeBundle'){
    if(!summary.webviews||summary.webviews===summary.posters)add('error','NO_WEB','没有可见交互网页，请直接选择普通 PPTX',{},['pptx'])
    if(!allowExternalRuntime)add('error','EXTERNAL_RUNTIME','本机播放器和加载项不符合本次交付要求',{},['interactiveHtml'])
    add(offline?'error':'info','OFFICE_RUNTIME','首次安装需联网、允许加载项并信任本机证书。运行还需访问 Office.js',{},['interactiveHtml'])
  }
  const bySlide=active.length?new Map(pages.map(v=>[v.slideId,v])):null,objectsBySlide=new Map()
  for(const {slideId,objectId,ability} of active){
    const page=bySlide.get(slideId)
    if(page&&!objectsBySlide.has(page))objectsBySlide.set(page,new Map(page.objects.map(o=>[o.objectId,o])))
    const o=objectsBySlide.get(page)?.get(objectId)
    if(!o?.features.includes(ability)){
      const msg=o?'无法保留“'+abilityNames[ability]+'”':'找不到要求保留的对象'
      add('error',o?'REQUIRED_ABILITY_LOST':'MISSING_OBJECT',msg,{index:page?.index,slideId,objectId,ability})
    }
  }
  return {version:1,target,mode,canExport:!diagnostics.some(v=>v.severity==='error'),host:'HOST_NOT_RUN',
    ...(['viewer','pdf'].includes(target)?{state:request.state??p.staticState??'all'}:{}),
    requirements:{active:active.length,total:requires.length},dependencies:[...needs],summary,diagnostics,pages}
}
function enforceDelivery(p,target,options={},validated){
  if(!p.delivery&&!['requires','requireInteractive','allowExternalRuntime','offline'].some(k=>k in options))return
  const plan=deliveryPlan(p,{...options,target},validated)
  if(!plan.canExport)throw Error(plan.diagnostics.filter(d=>d.severity==='error').map(d=>
    (d.index!=null?'第 '+(d.index+1)+' 页 ':'')+(d.objectId?d.objectId+' · ':'')+d.message).join('\n'))
  return plan
}

async function contentId(input){
  return snapshotId(input?.slides?{theme:'pine',...prepareProject(input)}:input)
}
async function snapshotId(snapshot){
  // Formatting and JSON property order are irrelevant for revisions.
  // Slide order and the exact bytes of an exported file are significant.
  function canonical(key,value){
    if(!value||typeof value!=='object'||Array.isArray(value))return value
    return Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]]))
  }
  const bytes=snapshot instanceof Blob?await snapshot.arrayBuffer():new TextEncoder().encode(JSON.stringify(snapshot,canonical))
  const hash=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')
}
// Read the actual slide parts in presentation order. Fallback branches share
// the cNvPr id of the primary object and must not be counted a second time.
async function verifyExport(artifact,{plan,evidence,signal}={}){
  checkDeckAbort(signal)
  if(!(artifact instanceof Blob))throw Error('请提供已导出的 PPTX 文件或 Blob')
  const zip=await JSZip.loadAsync(artifact)
  async function read(file){
    const part=zip.file(file)
    if(!part)throw Error('文件缺少 '+file)
    return xmlDoc(await part.async('string'))
  }
  async function relationships(file){
    const path=file.replace(/([^/]+)$/,'_rels/$1.rels')
    if(!zip.file(path))return new Map()
    const rels=await read(path)
    return new Map(childrenNamed(rels.documentElement,'Relationship').map(r=>[attr(r,'Id'),
      attr(r,'TargetMode')==='External'?null:partName(file,attr(r,'Target'))]))
  }
  const root='ppt/presentation.xml'
  const [doc,links,fingerprint]=await Promise.all([read(root),relationships(root),contentId(artifact)])
  const order=childrenNamed(desc(doc,'sldIdLst'),'sldId').map(e=>links.get(relId(e)))
  const pageIndexes=new Map(order.map((path,index)=>[path,index]))
  const errors=[],pages=[]
  if(!order.length||new Set(order).size!==order.length||plan&&plan.pages.length!==order.length)errors.push('幻灯片列表为空、重复或与预检数量不一致')
  const masters=new Map(),layoutMasters=new Map()
  async function inspectShapes(page,rels,fail){
    for(const dest of rels.values())if(dest&&!zip.file(dest))fail('缺少关联部件 '+dest)
    const byShape=new Map(),byKey=new Map(),objects=[]
    for(const nv of page.getElementsByTagNameNS(mainP,'cNvPr')){
      let skip=false
      for(let n=nv.parentElement;n;n=n.parentElement)if(n.localName==='Fallback')skip=true
      if(skip)continue
      const shapeId=attr(nv,'id'),key=attr(nv.getElementsByTagNameNS(yyNS,'object')[0],'key')
      const shape=nv.parentNode.parentNode
      if(byShape.has(shapeId))fail('重复的形状编号 '+shapeId)
      const features=[]
      if(child(shape,'txBody'))features.push('editText')
      if(['sp','cxnSp'].includes(shape.localName))features.push('editShape')
      if(shape.localName==='pic')features.push('replaceImage')
      if(shape.localName==='graphicFrame'&&desc(shape,'tbl'))features.push('editCells')
      if(shape.localName==='sp'&&desc(shape,'oMath'))features.push('editFormula')
      const model=shape.localName==='graphicFrame'&&desc(shape,'model3d')
      if(model){
        const embedded=element=>rels.get(element?.getAttributeNS(relNS,'embed'))
        const glb=embedded(model)
        if(!glb||!zip.file(glb)||!glb.toLowerCase().endsWith('.glb'))fail('三维模型缺少内嵌 GLB '+shapeId)
        else features.push('rotateModel')
        const alternate=shape.parentElement?.parentElement
        if(alternate?.localName==='AlternateContent'){
          const fallback=child(child(alternate,'Fallback'),'pic')
          const image=embedded(child(child(fallback,'blipFill'),'blip'))
          if(!image||!zip.file(image)||!/\.(png|jpe?g|webp)$/i.test(image))fail('三维模型缺少兼容预览图 '+shapeId)
        }
      }
      if(shape.localName==='pic'&&(desc(shape,'videoFile')||desc(shape,'audioFile')||desc(shape,'media')))features.push('playMedia')
      const web=shape.localName==='graphicFrame'&&desc(shape,'webextensionref')
      if(web){
        const file=rels.get(relId(web))
        let valid
        try{valid=file&&zip.file(file)&&readWebExtension(await read(file))}catch{}
        if(!valid)fail('网页控件缺少有效内容')
        else features.push('runWeb')
      }
      let dataCheck
      const chart=shape.localName==='graphicFrame'&&desc(shape,'chart')
      if(chart){
        const file=rels.get(relId(chart))
        if(!file||!zip.file(file))fail('缺少图表部件')
        else{
          const [doc,refs]=await Promise.all([read(file),relationships(file)])
          const workbook=refs.get(relId(desc(doc,'externalData')))
          if(!workbook||!zip.file(workbook))fail('图表缺少内嵌工作簿')
          else try{
            dataCheck=await verifyChartWorkbook(doc,zip.file(workbook))
            features.push('editData')
          }catch(e){fail((key||shapeId)+' 的图表工作簿检查失败，'+e.message)}
        }
      }
      const click=child(nv,'hlinkClick')
      const obj={shapeId,objectId:key||null,features,...(dataCheck?{dataCheck}:{})}
      if(attr(click,'action')==='ppaction://hlinksldjump'){
        const dest=pageIndexes.get(rels.get(relId(click)))
        if(dest===undefined)fail('幻灯片跳转目标不存在')
        else{features.push('jump');obj.jumpIndex=dest}
      }else if(click&&rels.get(relId(click))===null)features.push('href')
      byShape.set(shapeId,obj)
      if(key){
        if(byKey.has(key))fail('重复的对象 ID '+key)
        byKey.set(key,obj)
      }
      if(shape.localName!=='spTree')objects.push(obj)
    }
    return {byShape,byKey,objects}
  }
  async function pageMaster(page,rels,fail){
    if(['0','false'].includes(attr(page.documentElement,'showMasterSp')))return
    const layout=[...rels.values()].find(v=>v&&/\/slideLayouts\/[^/]+\.xml$/i.test(v))
    if(!layout||!zip.file(layout))return
    if(!layoutMasters.has(layout))layoutMasters.set(layout,[...(await relationships(layout)).values()].find(v=>v&&/\/slideMasters\/[^/]+\.xml$/i.test(v)))
    const master=layoutMasters.get(layout)
    if(!master||!zip.file(master))return
    if(!masters.has(master))masters.set(master,await inspectShapes(await read(master),await relationships(master),fail))
    return masters.get(master)
  }
  for(const [index,path] of order.entries()){
    checkDeckAbort(signal)
    const [page,rels]=await Promise.all([read(path),relationships(path)]),s=plan?.pages[index]
    const slideId=attr(page.getElementsByTagNameNS(yyNS,'page')[0],'key')||null
    const fail=reason=>errors.push('第 '+(index+1)+' 页 '+reason)
    if(s?.slideId&&s.slideId!==slideId)fail('页面 ID 与预检不一致')
    const {byShape,byKey,objects}=await inspectShapes(page,rels,fail)
    const master=s?.objects.some(o=>o.master)?await pageMaster(page,rels,fail):null
    const triggers=[],times=new Set()
    for(const t of page.getElementsByTagNameNS(mainP,'cTn')){
      const id=attr(t,'id')
      if(!id||times.has(id))fail('缺失或重复的时间节点编号 '+id)
      times.add(id)
      if(attr(t,'nodeType')==='interactiveSeq'){
        const condition=child(child(t,'stCondLst'),'cond')
        const source=byShape.get(attr(desc(condition,'spTgt'),'spid'))
        const defs=child(t,'childTnLst')
        const targetIds=defs?[...new Set([...defs.getElementsByTagNameNS(mainP,'spTgt')].map(node=>byShape.get(attr(node,'spid'))?.objectId))]:[]
        if(!source||attr(condition,'evt')!=='onClick'||!targetIds.length)fail('对象触发源或目标缺失')
        else{source.features.push('click');triggers.push({sourceId:source.objectId,targetIds})}
      }else if(t.hasAttribute('presetClass')&&!t.closest('[nodeType="interactiveSeq"]')){
        const target=byShape.get(attr(desc(t,'spTgt'),'spid'))
        if(target&&!target.features.includes('animate'))target.features.push('animate')
      }
    }
    for(const t of page.getElementsByTagNameNS(mainP,'spTgt'))if(!byShape.has(attr(t,'spid')))fail('动画引用不存在的形状')
    if(s){
      const flattened=new Set()
      for(const object of s.objects){
        if(flattened.has(object.parentId)){flattened.add(object.objectId);continue}
        if(object.kind==='raster'&&object.type==='group')flattened.add(object.objectId)
        const real=byKey.get(object.objectId)||(object.master&&master?.byKey.get(object.objectId))
        if(!real){fail((object.master?'母版':'')+'对象缺失 '+object.objectId);continue}
        for(const feature of object.features)if(!real?.features.includes(feature))fail(object.objectId+' 缺少 '+abilityNames[feature])
        if(object.jumpIndex!=null&&real?.jumpIndex!==object.jumpIndex)fail(object.objectId+' 跳转到了其他页')
      }
      if(s.interactions.length!==triggers.length)fail('交互序列数量与预检不匹配')
      for(const a of s.interactions){
        const hit=triggers.find(t=>t.sourceId===a.on.sourceId)
        if(!hit||hit.targetIds.length!==a.effects.length||!a.effects.every(e=>hit.targetIds.includes(e.targetId)))fail('动作 '+a.id+' 的触发关系丢失')
      }
    }
    pages.push({index,slideId,objects,triggers,...(master?{master:master.objects}:{})})
  }
  checkDeckAbort(signal)
  const host=hostEvidence(evidence,fingerprint,order.length)
  return {version:1,fingerprint,pages,errors,ok:!errors.length,host}
}
function hostEvidence(evidence,fingerprint,count){
  if(!evidence)return {status:'HOST_NOT_RUN',actions:'NOT_RUN'}
  if(evidence.fingerprint!==fingerprint||evidence.count!==count||!evidence.build||!evidence.application||
    !Array.isArray(evidence.screens)||evidence.screens.length!==count||!evidence.screens.every((s,i)=>s.index===i&&s.file))
    return {status:'EVIDENCE_MISMATCH',actions:'NOT_RUN'}
  return {status:'STATIC_CAPTURED',application:evidence.application,build:evidence.build,actions:'NOT_RUN'}
}
