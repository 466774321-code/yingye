function closeMenus(except){
  for(const menu of document.querySelectorAll('.menu')) if(menu.id!==except) menu.hidden=true
}
document.addEventListener('click',event=>{
  const toggler=event.target.closest('[data-menu]')
  closeMenus(toggler?.dataset.menu)
  if(toggler){
    const menu=$(toggler.dataset.menu)
    menu.hidden=!menu.hidden
  }
})
for(const btn of document.querySelectorAll('[data-tab]')) btn.onclick=()=>{
  panel=btn.dataset.tab;edit();markSelection();ed.scrollTop=0
}
for(const btn of document.querySelectorAll('[data-export]')) btn.onclick=()=>mutate(()=>project.mode=btn.dataset.export)
for(const id of ['report','msg']) $(id).onclick=()=>{panel='review';edit()}
for(const btn of document.querySelectorAll('[data-shape]')) btn.onclick=safely(()=>{
  const kind=btn.dataset.shape
  const box={type:kind==='round'?'rect':kind,x:420,y:210,w:440,h:300,color:'#6855DF'}
  if(kind==='round') box.radius=32
  if(kind==='ellipse') box.w=box.h
  if(kind==='path') Object.assign(box,{d:'M0 190 C120 -100 260 325 440 72 L440 300 L0 300Z',viewW:440,viewH:300})
  if(kind==='line'){
    Object.assign(box,{y:360,h:.01,stroke:{color:'#6756E6',width:4}})
    if(chosen.length===2&&selectedRefs().every(r=>!r.parent)){box.from=chosen[0];box.to=chosen[1]}
  }
  addLayer(box)
})
$('addText').onclick=safely(()=>addLayer({type:'text',x:405,y:315,w:470,h:94,size:54,text:'新文本',color:'#6352E8'}))
for(const [key,name] of Object.entries(wordArtNames)){
  const button=action($('wordArt'),'',()=>addLayer({type:'text',x:457,y:297,w:366,h:126,leading:124,align:'center',wrap:false,size:108,text:'艺术字',...wordArt(key,108)}))
  button.dataset.wordArt=key
  const preview=canvasOf(240,98)
  button.append(preview)
  node('span',button,name)
  const c=preview.getContext('2d')
  c.fillStyle=['chrome','neon','copper','mirror'].includes(key)?'#101532':'#F3F2FA'
  c.fillRect(0,0,240,98)
  const [sample]=compileLayers([{type:'text',text:'Aa 字',x:19,y:12,w:202,h:62,size:56,leading:60,align:'center',...wordArt(key,56)}])
  paintLayer(c,sample,new Map())
}
$('addImage').onclick=()=>uploadPhoto()
$('addSvg').onclick=()=>chooseFile('.svg',async f=>{
  const {layer,warnings}=importSVG(await f.text())
  addLayer(layer)
  if(warnings.length) notify([...new Set(warnings)].join('\n'))
})
$('glb').onclick=()=>uploadModel()
$('bakeGlb').onclick=()=>chooseFile('.glb',async file=>editBake(null,await modelSource(file),file.name))
$('modelDemo').onclick=safely(()=>addLayer({type:'model3d',x:380,y:60,w:520,h:600}))
$('media').onclick=uploadMedia
$('addWebview').onclick=()=>editWebview()
$('addPendulum').onclick=()=>editWebview(null,{type:'webview',name:'单摆实验室',x:40,y:100,w:1200,h:520,html:pendulumSource})
$('addFont').onclick=()=>chooseFile('.ttf,.otf,.woff,.woff2',async f=>{
  const data=await readURL(f)
  const info=fontDetails(fontBytes(data))
  const name=prompt('工程会保存字体文件，请使用允许共享的字体。输入字体家族名称。',info?.family||f.name.replace(/\.[^.]+$/,''))
  if(!name) return
  if(!validFont(name)) throw Error('字体名称无效')
  await prepareFonts({fonts:[{name,data}]})
  mutate(()=>{
    project.fonts=(project.fonts||[]).filter(v=>v.name!==name).concat({name,data})
    const t=selectedRefs()[0]?.l
    if(t?.type==='text') t.font=name
  },true)
  notify('已载入 '+name+(info?.eligible&&name===info.family?'。可在检查面板选择嵌入 PPTX。':'。PPTX 播放电脑需要安装此字体。'))
})
$('formula').onclick=safely(()=>addLayer({type:'formula',formula:'x=\\frac{a^2}{\\sqrt{b}}',size:64,x:360,y:212,w:560,h:296,color:'#604BEC'}))
$('addChart').onclick=safely(()=>addLayer({type:'chart',chartType:'bar',x:240,y:140,w:800,h:440,size:22,color:'#6152E6',data:[['甲',35],['乙',65],['丙',48]]}))
$('addTable').onclick=safely(()=>addLayer({type:'table',x:290,y:186,w:700,h:348,size:24,rows:[['项目','一月','二月'],['数量',20,32],['合计',20,32]]}))
$('addWeb').onclick=()=>insert({type:'html',html:'<article style="padding:80px"><h1>新的网页页</h1></article>'})
$('name').oninput=e=>{remember('name');project.name=e.target.value;draw()}
$('notes').oninput=e=>{remember('notes-'+current);slideNow().notes=e.target.value;draw()}
$('notesToggle').onclick=()=>{
  const area=$('notes').parentElement
  area.hidden=!area.hidden
  $('notesToggle').classList.toggle('active',!area.hidden)
  if(!area.hidden) $('notes').focus()
}
$('undo').onclick=()=>historyStep(historyBack,historyNext)
$('redo').onclick=()=>historyStep(historyNext,historyBack)
$('fit').onclick=()=>document.querySelector('main').classList.toggle('focus')
$('up').onclick=()=>movePage(-1)
$('down').onclick=()=>movePage(1)
$('prev').onclick=()=>go(current-1)
$('next').onclick=()=>go(current+1)
$('copy').onclick=()=>insert(slideNow())
$('add').onclick=()=>insert(blank())
$('free').onclick=()=>insert({title:'新的一页',type:'story'})
$('delete').onclick=()=>{
  if(project.slides.length===1) return
  remember()
  const [removed]=project.slides.splice(current,1)
  const summary=removePageRecords(project,removed.id)
  let cleared=0
  function unlink(item){if(item.jump===removed.id){delete item.jump;cleared++}}
  for(const slide of project.slides){
    if(slide.type==='html'&&slide.html.includes('data-jump')){
      const temp=document.createElement('template')
      temp.innerHTML=slide.html
      let changed=false
      for(const node of temp.content.querySelectorAll('[data-jump]'))if(node.dataset.jump===removed.id){
        node.removeAttribute('data-jump');changed=true;cleared++
      }
      if(changed){slide.html=temp.innerHTML;webCache.delete(slide)}
    }else walk(slide.layers,unlink)
  }
  walk(project.master,unlink)
  for(const c of Object.values(project.components||{}))walk(c.layers,unlink)
  for(const s of Object.values(project.design?.styles||{}))unlink(s)
  if(cleared)summary.push('指向该页的跳转 '+cleared+' 处')
  if(summary.length)notify('同时移除'+summary.join('、')+'，可撤销')
  go(Math.min(current,project.slides.length-1),true)
}
$('newDeck').onclick=()=>loadProject({name:'未命名演示',theme:project.theme,slides:[blank()]})
if(starterProject){
  for(const id of ['sampleStory','sampleLaunch','modelDemo']) $(id).hidden=true
  $('sampleStarter').hidden=false
  $('sampleStarter').onclick=()=>loadProject(starterProject)
  ensureValid(project)
}
$('sampleDesign').onclick=()=>loadProject(designStudy)
$('sampleTriggers').onclick=()=>{loadProject(clickStudy);panel='motion';edit()}
$('sampleStory').onclick=()=>loadProject(demo)
$('sampleLaunch').onclick=()=>loadProject(launch)
$('save').onclick=()=>save(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}),project.name+'.json')
for(const id of ['openFile','appendFile'])$(id).onclick=()=>chooseFile('.pptx,.json,.html',async file=>{
  const pptx=file.name.toLowerCase().endsWith('.pptx')
  const result=pptx?await importPptx(file):{project:parseProject(await file.text())}
  const incoming=result.project,append=id==='appendFile',warnings=[]
  if(append){
    const next=await appendProject(project,incoming,{onWarning:msg=>warnings.push(msg)})
    loadProject(next,project.slides.length)
  }else{
    await prepareFonts(incoming)
    loadProject(incoming)
  }
  const tips=result.warnings?.slice(0,4).join('\n')
  const message=[append?'已追加 '+incoming.slides.length+' 页，可整体撤销。':'',...warnings,tips||(pptx?'请核对母版、字体及动画。':'')].filter(Boolean).join('\n')
  if(message)notify(message)
})
$('ai').onclick=()=>{
  $('err').textContent=''
  $('json').value=JSON.stringify(project,null,2)
  $('modal').showModal()
  $('json').focus();$('json').select()
}
$('close').onclick=()=>$('modal').close()
$('prompt').onclick=safely(()=>copyText([webPrompt,creativePrompt,starterProject?promptText.replace(/可选 image .*?。/,''):promptText,webviewPrompt][$('mode').selectedIndex]))
$('open').onclick=()=>chooseFile('.json,.html',async f=>$('json').value=await f.text(),e=>$('err').textContent=e.message)
async function copyReview(){return copyText(JSON.stringify(await reviewProject(),null,2))}
$('feedback').onclick=async()=>{
  const b=$('feedback')
  b.disabled=true
  $('err').textContent='正在生成预览与诊断…'
  try{
    const single=$('feedbackScope').value==='current',range=single?[current]:undefined
    const name=project.name+(single?'-第'+(current+1)+'页':'')+'-AI反馈.zip'
    save(await feedbackBundle(project,{pages:range}),name)
    $('err').textContent='已生成'+(single?'本页':'全部页')+'的反馈包。分享前请检查文字、截图与对象信息。'
  }catch(e){$('err').textContent=e.message}
  finally{b.disabled=false}
}
const layoutLabels={text:'文字溢出',bounds:'超出页面',margin:'页边距不足',overlap:'文字重叠'}
function layoutPanel(ticket){
  const area=node('div',ed)
  const options=node('details',area)
  options.id='layoutOptions'
  node('summary',options,'文字排版设置')
  const grid=row(options,'numbers')
  const scope=field(grid,'检查范围','select','current',null,{values:{current:'仅本页',all:'整份文稿'}})
  scope.id='layoutScope'
  const fields=['margin','gap','maxMove'].map((k,i)=>{
    const input=field(grid,['页边距','重叠时留白','移动上限'][i],'number',[0,8,64][i],null,{min:0,step:'any'})
    input.id='layout'+k[0].toUpperCase()+k.slice(1)
    return [k,input]
  })
  help('单位为像素。仅调整普通画布文字的位置和尺寸，保留原文和字号。',options)
  const button=action(area,'预览文字修复',async()=>{
    message.replaceChildren()
    button.disabled=true
    try{
      const original=copyTree(project)
      const settings=Object.fromEntries(fields.map(([k,v])=>[k,v.valueAsNumber]))
      message.textContent='正在检查文字溢出、越界和重叠…'
      const review=await suggestLayout(original,{...settings,pages:scope.value==='all'?undefined:[current]})
      if(ticket!==reviewTicket)return
      const {proposal,rejected}=review,n=proposal.patches.length
      message.textContent=n?'可调整 '+n+' 个文字框。':rejected.length?'没有可以安全应用的修改。':'未发现需要调整的文字框。'
      if(rejected.length){
        const detail=node('details',message)
        node('summary',detail,rejected.length+' 处需人工复核')
        for(const r of rejected)help('第 '+(r.index+1)+' 页 · '+(r.ids||[r.id]).join(' / ')+' · '+layoutLabels[r.type]+'。'+r.reason,detail)
      }
      if(n)await showPatchReview(original,proposal,{ticket,pages:review.pages})
    }catch(e){message.textContent=e.message}
    finally{button.disabled=false}
  },'full accent')
  button.id='layoutSuggest'
  const message=node('div',area)
  message.id='layoutMessage'
  message.setAttribute('role','status')
}
function patchHighlights(img,p,index,edits){
  const overlay=img.nextElementSibling
  overlay.replaceChildren()
  if(!edits)return
  const boxes=new Map(nodesOf(pageAt(p,index)).map(n=>[n.layer.id,n.box]))
  for(const [i,c] of edits.entries()){
    const {x,y,w,h}=boxes.get(c.id),mark=node('span',overlay)
    mark.dataset.number=i+1
    Object.assign(mark.style,{left:x/W*100+'%',top:y/H*100+'%',width:w/W*100+'%',height:h/H*100+'%'})
  }
}
async function showPatchReview(original,data,layoutReview){
  const legacy=!Object.hasOwn(data,'baseRevision')
  let preview
  if(legacy){
    const next=applyPatches(original,data.patches)
    const pages=new Set(data.patches.map(x=>x.index))
    preview={project:next,baseRevision:await contentId(original),changes:data.patches,
      conversions:[...pages].filter(index=>original.slides[index].type!=='canvas').map(index=>({index}))}
  }else preview=await previewRevision(original,data)
  const {changes,conversions}=preview,dialog=$('patchReview'),select=$('patchPage')
  const pages=[...new Set(changes.map(v=>v.index))],accepted=new Set(pages)
  const include=$('patchInclude'),outline=$('patchOutline'),confirm=$('patchAccept')
  $('patchTitle').textContent=layoutReview?'检查文字修复':'检查局部修改'
  $('patchInfo').textContent=(layoutReview?'保留原文、字号和可编辑性。':legacy?'旧版修改没有版本校验，可能更改文字、内容和样式。请逐项确认。':'工程版本一致。')+
    ' 共 '+pages.length+' 页、'+changes.length+' 项修改。'+(conversions.length?'第 '+conversions.map(v=>v.index+1).join('、')+' 页将转为自由画布。':'')
  $('patchConvert').hidden=!conversions.length
  $('patchChoice').checked=false
  $('patchErr').textContent=''
  include.parentElement.hidden=!layoutReview||pages.length<2
  outline.parentElement.hidden=!layoutReview
  outline.checked=!!layoutReview
  $('patchList').classList.toggle('numbered',!!layoutReview)
  function selection(){
    confirm.disabled=!accepted.size||!!conversions.length&&!$('patchChoice').checked
    confirm.textContent=layoutReview?'应用 '+accepted.size+' 页修改':'应用全部修改'
  }
  selection()
  $('patchChoice').onchange=selection
  include.onchange=()=>{
    if(include.checked)accepted.add(Number(select.value))
    else accepted.delete(Number(select.value))
    selection()
  }
  select.replaceChildren()
  for(const index of pages)select.add(new Option('第 '+(index+1)+' 页　'+(original.slides[index].title||''),index))
  let ticket=0
  async function showPage(){
    const generation=++ticket,index=Number(select.value)
    const report=layoutReview?.pages.find(p=>p.index===index)
    include.checked=accepted.has(index)
    $('patchSummary').textContent=report?'本页文字问题　'+report.before+' → '+report.after:''
    $('patchList').replaceChildren()
    const edits=changes.filter(c=>c.index===index)
    for(const [i,c] of edits.entries()){
      const value=v=>typeof v==='string'?v.slice(0,60):typeof v==='number'?Number(v.toFixed(3)):v===null?'删除':'内容变更'
      const labels=Object.entries(c.changes).map(([k,v])=>(report?{x:'横坐标',y:'纵坐标',w:'宽度',h:'高度'}[k]:k)+' '+(c.from?value(c.from[k])+' → ':'')+value(v))
      const issue=report?.repairs.find(r=>r.id===c.id)?.issues
      const title=issue?(i+1)+' · '+[...new Set(issue)].map(k=>layoutLabels[k]).join('、')+'　':''
      node('li',$('patchList'),title+c.id+'　'+labels.join('　'))
    }
    for(const id of ['patchOriginal','patchNext'])$(id).removeAttribute('src')
    const [a,b]=await Promise.all([original,preview.project].map(p=>renderSlide(p,index,{width:960})))
    if(generation!==ticket)return
    $('patchOriginal').src=a;$('patchNext').src=b
    patchHighlights($('patchOriginal'),original,index,report&&edits)
    patchHighlights($('patchNext'),preview.project,index,report&&edits)
  }
  select.onchange=()=>showPage().catch(e=>$('patchErr').textContent=e.message)
  $('patchCancel').onclick=$('patchBack').onclick=()=>dialog.close()
  async function accept(){
    confirm.disabled=include.disabled=true
    try{
      if(conversions.length&&!$('patchChoice').checked)throw Error('请先确认转为自由画布')
      const picked=changes.filter(c=>accepted.has(c.index))
      const result=picked.length===changes.length?preview:await previewRevision(original,{
        baseRevision:preview.baseRevision,patches:picked.map(({id,slideId,changes})=>({id,slideId,changes}))})
      if(await contentId(project)!==preview.baseRevision)throw Error('工程已变化，请重新生成修改预览')
      if(!dialog.open||confirm.onclick!==accept)return
      loadProject(result.project,picked[0].index)
      dialog.close()
      if($('modal').open)$('modal').close()
      notify('已应用 '+picked.length+' 处修改，可整体撤销。')
    }catch(e){$('patchErr').textContent=e.message}
    finally{if(confirm.onclick===accept){include.disabled=false;selection()}}
  }
  confirm.onclick=accept
  dialog.onclose=()=>{
    ticket++;select.onchange=confirm.onclick=include.onchange=$('patchChoice').onchange=dialog.onclose=null
    include.disabled=false
    for(const id of ['patchOriginal','patchNext']){$(id).removeAttribute('src');$(id).nextElementSibling.replaceChildren()}
  }
  await showPage()
  if(layoutReview?layoutReview.ticket===reviewTicket:$('modal').open)dialog.showModal()
}
$('patch').onclick=async()=>{
  $('patch').disabled=true
  try{
    $('err').textContent='正在校验并生成对照预览…'
    await showPatchReview(copyTree(project),parseProject($('json').value))
    $('err').textContent=''
  }catch(e){$('err').textContent=e.message}
  finally{$('patch').disabled=false}
}
for(const id of ['apply','append']){
  $(id).onclick=async()=>{
    try{
      const p=parseProject($('json').value)
      if(id==='apply'){
        await prepareFonts(p);loadProject(p)
      }else{
        const warnings=[]
        const next=await appendProject(project,p,{onWarning:msg=>warnings.push(msg)})
        loadProject(next,project.slides.length)
        if(warnings.length)notify(warnings.join('\n'))
      }
      $('modal').close()
    }catch(e){$('err').textContent=e.message}
  }
}
$('saveInteractive').onclick=safely(async()=>{
  const button=$('saveInteractive'),name=project.name
  button.disabled=true
  try{
    save(await exportInteractive(),name+'-交互.html')
    notify('交互 HTML 已导出。支持按钮触发和主动画，网页需点“启动交互”，音视频保留封面。')
  }finally{button.disabled=false}
})
$('saveViewer').onclick=safely(async()=>{
  const button=$('saveViewer'),name=project.name
  button.disabled=true
  try{
    const blob=await exportViewer(project,{progress:(i,total)=>{if(i===1||i%5===0)notify('正在制作离线阅览版　'+i+' / '+total)}})
    save(blob,name+'-阅览.html')
    notify('已导出静态阅览版，保留翻页、搜索和链接，不含讲稿、动画或音视频。')
  }finally{button.disabled=false}
})
$('savePdf').onclick=safely(async()=>{
  const button=$('savePdf'),name=project.name
  button.disabled=true
  try{
    const blob=await exportPdf(project,{progress:(i,total)=>{if(i===1||i%5===0)notify('正在制作 PDF　'+i+' / '+total)}})
    save(blob,name+'.pdf')
    notify('已导出静态 PDF，保留页内跳转、资料链接和文字搜索。')
  }finally{button.disabled=false}
})
$('saveImage').onclick=safely(async()=>save(await (await fetch(await renderSlide(project,current,{width:2560}))).blob(),project.name+'-'+(current+1)+'.png'))
$('overview').onclick=safely(async()=>save(await (await fetch(await renderOverview(project))).blob(),project.name+'-总览.png'))
$('webExport').onclick=()=>{
  $('officeError').textContent=''
  $('webOutput').showModal()
}
$('officeCatalog').onchange=()=>{
  const type=$('officeCatalog').value
  $('officeOrigin').hidden=type==='Registry'
  $('officeShare').hidden=type!=='FileSystem'
  $('officeHint').hidden=type!=='Registry'
  $('officeLabel').textContent=type==='Registry'?'下载文稿和启动器 · 2 个文件':'下载文稿和部署文件'
  $('officeError').textContent=''
}
$('closeWebOutput').onclick=()=>$('webOutput').close()
$('interactiveOnly').onclick=()=>{$('webOutput').close();$('saveInteractive').click()}
$('posterOnly').onclick=()=>{$('webOutput').close();downloadDeck()}
$('saveOffice').onclick=()=>savePowerPointWeb(false)
$('saveOfficeSlide').onclick=()=>savePowerPointWeb(true)
function exportControls(cancel,label){
  const control=new AbortController()
  cancel.hidden=false;cancel.disabled=false
  const abort=()=>{
    control.abort()
    cancel.disabled=true
    label.textContent='正在取消…'
  }
  cancel.onclick=abort
  const titles={layout:'排版',slides:'准备对象',package:'组装页面',normalize:'处理主题',charts:'处理图表',native:'写入对象',compress:'压缩',verify:'核对',widgets:'网页',bundle:'打包'}
  return {abort,options:{signal:control.signal,onStage({stage,done,total}){
    if(titles[stage])label.textContent=titles[stage]+(total>1?' '+(done+1)+' / '+total:'…')
  }},reset(){cancel.hidden=true;cancel.onclick=null}}
}
async function savePowerPointWeb(onlySlide){
  const storeType=$('officeCatalog').value,name=project.name
  const progress=$('officeProgress'),controls=exportControls($('cancelOffice'),progress)
  const locks=['saveOffice','saveOfficeSlide','posterOnly','interactiveOnly','officeCatalog']
  for(const id of locks)$(id).disabled=true
  progress.hidden=false
  $('webOutput').onclose=controls.abort
  $('officeError').textContent=''
  try{
    const baseUrl=storeType==='Registry'?undefined:$('officeUrl').value.trim()
    if(storeType!=='Registry'&&!baseUrl)throw Error('请填写播放器的 HTTPS 目录')
    const office={baseUrl,storeType,store:$('officeStore').value.trim()}
    const blob=await (onlySlide?exportDeck(project,{office,...controls.options}):exportOfficeBundle(project,{...office,...controls.options}))
    checkDeckAbort(controls.options.signal)
    save(blob,name+(onlySlide?'-交互.pptx':'-PowerPoint.zip'))
    $('webOutput').close()
    notify(onlySlide?'已导出交互 PPTX。放映时请保持映页播放器可用。':storeType==='Registry'?
      '请解压两个文件，先启动 Start-Windows.cmd，再在 PowerPoint 中点“启动交互”。':'请解压后按照使用说明部署内容加载项。')
  }catch(e){$('officeError').textContent=e.message}
  finally{
    $('webOutput').onclose=null
    controls.reset();progress.hidden=true;progress.textContent=''
    for(const id of locks)$(id).disabled=false
  }
}
$('download').onclick=()=>{
  if(checkForWebContent())$('webExport').click()
  else downloadDeck()
}
async function downloadDeck(){
  if(exporting)return
  const name=project.name,button=$('download')
  const controls=exportControls($('cancelDeck'),button)
  button.disabled=exporting=true
  button.textContent='正在导出'
  try{
    const file=await exportDeck(project,controls.options)
    checkDeckAbort(controls.options.signal)
    save(file,name+'.pptx')
  }catch(e){notify(e.name==='AbortError'?e.message:'导出失败，'+e.message)}
  finally{
    controls.reset()
    exporting=false
    button.replaceChildren(icon('download'),document.createTextNode('导出 PPTX'))
    draw()
  }
}
document.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]')) return
  if(e.key==='Escape'){closeMenus();if(e.target.tagName!=='TEXTAREA') choose(null);return}
  if(e.key==='F5'){e.preventDefault();present(e.shiftKey?current:0);return}
  if(e.target.matches('input,textarea,select,[contenteditable]')) return
  const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase()
  if(mod&&['s','z','y','d','g','a'].includes(key)){
    e.preventDefault()
    if(key==='s') $('save').click()
    if(key==='z'||key==='y') $(e.shiftKey||key==='y'?'redo':'undo').click()
    if(key==='d') chosen.length?duplicateLayers():$('copy').click()
    if(key==='g') e.shiftKey?ungroupSelection():groupSelection()
    if(key==='a'){chosen=(slideNow().layers||[]).filter(l=>!l.locked&&!l.hidden).map(t=>t.id);edit();markSelection()}
  }else if(key==='delete'||key==='backspace'){
    if(chosen.length){e.preventDefault();removeLayers()}
  }else if(key.startsWith('arrow')){
    const step=e.shiftKey?10:1
    e.preventDefault()
    if(!chosen.length) go(current+(['arrowup','arrowleft'].includes(key)?-1:1))
    else nudge((Number(key==='arrowright')-Number(key==='arrowleft'))*step,(Number(key==='arrowdown')-Number(key==='arrowup'))*step)
  }
})
refresh(true)
if(project.fonts?.length) prepareFonts(project).then(()=>draw(true)).catch(notify)
