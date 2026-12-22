function editStatistics(){
  const dialog=$('statistics'),sheet=$('statsSheet'),input=$('statsInput')
  const image=$('statsPreview'),status=$('statsStatus'),single=$('statsSingle')
  const prev=$('statsPrev'),next=$('statsNext'),add=$('statsAppend'),replace=$('statsReplace')
  let report,index=0,file,timer,version=0
  const selected=()=>report?.slides[index]?.layers.find(l=>l.type==='table'||l.type==='chart')
  function controls(ready){
    const layer=selected()
    single.disabled=!ready||!layer
    single.textContent=layer?.type==='table'?'只插入当前表格':'只插入当前图表'
    add.disabled=replace.disabled=!ready
    prev.disabled=!ready||index<=0
    next.disabled=!ready||index>=report.slides.length-1
    $('statsPage').textContent=ready?(index+1)+' / '+report.slides.length:''
    add.textContent=ready?'追加 '+report.slides.length+' 页':'追加汇报'
    $('statsChart').disabled=$('statsOutput').value==='table'
  }
  function note(text,error=false){
    status.textContent=text
    status.classList.toggle('warning',error)
  }
  function reset(){
    version++
    clearTimeout(timer)
    controls(false)
    report=null
    image.hidden=true
    $('statsTip').hidden=false
    image.removeAttribute('src')
  }
  async function preview(){
    const stamp=++version
    controls(false)
    try{
      const src=await renderSlide(report,index,{width:1280})
      if(stamp!==version)return
      image.src=src;image.hidden=false
      $('statsTip').hidden=true
      controls(true)
    }catch(e){if(stamp===version){reset();note(e.message,true)}}
  }
  function refreshReport(){
    reset()
    if(!input.value.trim()){
      note('数据只在当前浏览器内处理。')
      return
    }
    try{
      const info=statistics.parse(input.value,{orientation:$('statsOrientation').value,order:$('statsOrder').value,
        title:$('statsTitle').value,source:$('statsSource').value})
      const units=[...new Set(info.series.map(s=>s.unit||'未注明单位'))]
      report=statisticsPages(info,{output:$('statsOutput').value,chartType:$('statsChart').value})
      index=0
      note([info.orientation==='rows'?'每行一个指标':'每列一个指标',info.series.length+' 项指标',
        info.sections.length?info.sections.length+' 个分组':'',
        info.labels.length+(info.time?' 个时期':' 个类别'),info.sorted?'已按时间排序':'',
        info.missing?'有 '+info.missing+' 处缺数':'',units.join('、')].filter(Boolean).join(' · '))
      preview()
    }catch(e){note(e.message,true)}
  }
  function schedule(){
    reset()
    timer=setTimeout(refreshReport,200)
  }
  function setText(text,options){
    input.value=text
    $('statsTitle').value=$('statsSource').value=''
    $('statsOrientation').value='auto'
    sheet.replaceChildren(...(options?.sheets||[]).map(name=>new Option(name,name)))
    sheet.hidden=sheet.options.length<2
    if(options?.sheet)sheet.value=options.sheet
    refreshReport()
  }
  async function open(f,name){
    reset()
    const stamp=version
    note('正在读取表格…')
    try{
      const result=await readSpreadsheet(f,{sheet:name})
      if(stamp!==version)return
      file=f
      setText(result.text,result)
    }catch(e){if(stamp===version)note(e.message,true)}
  }
  $('statsFile').onclick=()=>chooseFile('.csv,.tsv,.txt,.xlsx,.xls,.html,.htm',f=>open(f))
  input.onpaste=e=>{
    if(input.selectionEnd-input.selectionStart!==input.value.length)return
    const html=e.clipboardData?.getData('text/html')
    if(!html||!/<table\b/i.test(html))return
    e.preventDefault()
    open(new File([html],'粘贴的表格.html',{type:'text/html'}))
  }
  sheet.onchange=()=>open(file,sheet.value)
  $('statsExample').onclick=()=>{
    file=null
    setText(statistics.example)
  }
  for(const id of ['statsInput','statsTitle','statsSource'])$(id).oninput=schedule
  for(const id of ['statsOrientation','statsOrder','statsChart','statsOutput']){
    $(id).onchange=refreshReport
    $(id).selectedIndex=0
  }
  prev.onclick=()=>{index--;preview()}
  next.onclick=()=>{index++;preview()}
  single.onclick=()=>{
    try{
      const layer=copyTree(selected())
      delete layer.id
      layer.x=(W-layer.w)/2
      layer.y=(H-layer.h)/2
      if(layer.type==='chart')layer.legend=true
      addLayer(layer)
      dialog.close()
    }catch(e){note(e.message,true)}
  }
  async function apply(append){
    const stamp=version
    controls(false)
    try{
      const at=append?project.slides.length:0
      const p=append?await appendProject(project,report):report
      if(stamp!==version)return
      loadProject(p,at)
      dialog.close()
      notify((append?'已追加 ':'已生成 ')+report.slides.length+' 页，可整体撤销。')
    }catch(e){if(stamp===version){controls(true);note(e.message,true)}}
  }
  add.onclick=()=>apply(true)
  replace.onclick=()=>apply(false)
  $('statsClose').onclick=()=>dialog.close()
  dialog.onclose=()=>{
    reset()
    file=null
    input.value=$('statsTitle').value=$('statsSource').value=''
    sheet.replaceChildren()
  }
  setText('')
  dialog.showModal()
  input.focus()
}
$('addStatistics').onclick=$('openStatistics').onclick=editStatistics
