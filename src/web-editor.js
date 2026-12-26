// This function runs inside the opaque-origin preview frame. The only thing
// returned to the editor is a raster of the current viewport or an error.
function webSnapshotBridge(){
  const send=(type,value)=>parent.postMessage({channel:'yingye-preview',type,value},'*')
  addEventListener('error',event=>{if(event.message)send('error',event.message.slice(0,180))})
  addEventListener('unhandledrejection',e=>send('error',String(e.reason).slice(0,180)))
  addEventListener('message',async event=>{
    if(event.source!==parent||event.data!=='yingye-poster')return
    try{
      await document.fonts.ready
      const copy=document.documentElement.cloneNode(true)
      const originals=document.querySelectorAll('canvas,input,textarea,option')
      copy.querySelectorAll('canvas,input,textarea,option').forEach((target,i)=>{
        const original=originals[i]
        if(original.localName==='canvas'){
          const image=document.createElement('img')
          for(const key of ['class','style','id'])if(target.hasAttribute(key))image.setAttribute(key,target.getAttribute(key))
          const style=getComputedStyle(original)
          Object.assign(image.style,{width:style.width,height:style.height,display:style.display,verticalAlign:style.verticalAlign})
          image.src=original.toDataURL()
          target.replaceWith(image)
        }else if(original.localName==='input'){
          target.setAttribute('value',original.value)
          target.toggleAttribute('checked',original.checked)
        }else if(original.localName==='option')target.toggleAttribute('selected',original.selected)
        else target.textContent=original.value
      })
      copy.querySelectorAll('script,meta,base,link,iframe,object,embed').forEach(n=>n.remove())
      const w=innerWidth,h=innerHeight,k=Math.min(2,2560/Math.max(w,h))
      Object.assign(copy.style,{width:w+'px',height:h+'px',overflow:'hidden'})
      const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><foreignObject width="100%" height="100%">'+new XMLSerializer().serializeToString(copy)+'</foreignObject></svg>'
      const img=new Image()
      img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
      await img.decode()
      const canvas=document.createElement('canvas')
      canvas.width=Math.max(1,Math.round(w*k))
      canvas.height=Math.max(1,Math.round(h*k))
      const p=canvas.getContext('2d')
      p.fillStyle='#fff';p.fillRect(0,0,canvas.width,canvas.height)
      p.drawImage(img,0,0,canvas.width,canvas.height)
      send('poster',canvas.toDataURL())
    }catch{send('error','无法截取这个网页，请选择本地图片作为封面。')}
  })
}
const webStarter={
  html:'<main>\n  <h1>正弦波</h1>\n  <output></output>\n  <canvas width="1000" height="276"></canvas>\n  <label>频率 <input type="range" min="1" max="8" value="3"></label>\n</main>',
  css:'body { background:#0c2338; color:white; font:2.4vw system-ui }\nmain { margin:5vw }\nh1 { margin:0; font-size:4vw }\noutput { color:#7fefdb; float:right; margin-top:-4vw }\ncanvas { display:block; width:100%; margin:3vw 0 }\nlabel { display:flex; gap:2vw; align-items:center }\ninput { flex:1; accent-color:#7fefdb }',
  javascript:'const f = document.querySelector("input")\nconst c = document.querySelector("canvas").getContext("2d")\nfunction draw() {\n  document.querySelector("output").value = f.value + " Hz"\n  c.clearRect(0, 0, 1000, 276)\n  c.strokeStyle = "#7fefdb"\n  c.lineWidth = 5\n  c.beginPath()\n  for (let i = 0; i <= 1000; i++) {\n    c.lineTo(i, 138 - 125 * Math.sin(i / 1000 * 2 * Math.PI * f.value))\n  }\n  c.stroke()\n}\nf.oninput = draw\ndraw()'
}
function editWebview(target,initial){
  const dialog=$('webEditor'),host=$('webPreview'),status=$('webStatus'),cover=$('webPoster')
  const original=target||initial||{type:'webview',name:'正弦波',x:160,y:90,w:960,h:540,...webStarter}
  const inputs={html:$('webHtml'),css:$('webCss'),javascript:$('webJavascript')}
  const mode=$('webMode'),url=$('webUrl'),online=()=>mode.value==='url'
  const picker=$('webPackage'),entry=$('webEntry'),size=$('webSize')
  const posters={url:original.url?original.poster:undefined,code:original.url?undefined:original.poster}
  let poster=original.poster,session,frame,pending,autoCapture,sourceFiles,importId=0
  function busy(flag){
    for(const id of ['webRun','applyWeb','loadWeb','loadWebFolder','webEntry','webMode','webName','loadWebPoster'])$(id).disabled=flag
    for(const input of Object.values(inputs))input.readOnly=flag
  }
  busy(false)
  entry.replaceChildren()
  function note(message,error=false){
    status.textContent=message
    status.classList.toggle('warning',error)
  }
  function showCover(){
    cover.hidden=!poster
    if(poster)cover.src=sourceOf(poster,project)
    else cover.removeAttribute('src')
    $('clearWebPoster').disabled=!poster
  }
  function tab(key){
    for(const [name,area] of Object.entries(inputs))area.hidden=name!==key
    for(const b of dialog.querySelectorAll('[data-web-tab]'))b.classList.toggle('active',b.dataset.webTab===key)
  }
  function fields(){
    const src=webSource(online()?{url:url.value.trim()}:Object.fromEntries(Object.entries(inputs).map(([key,el])=>[key,el.value])))
    return {...src,name:$('webName').value.trim()||(src.url?new URL(src.url).host:'交互网页'),poster}
  }
  function layerData(){
    const layer={...original}
    for(const key of ['html','css','javascript','url','poster'])delete layer[key]
    Object.assign(layer,fields())
    if(!layer.poster)delete layer.poster
    return layer
  }
  function cancelCapture(){
    clearTimeout(pending);clearTimeout(autoCapture)
    pending=null;autoCapture=null
  }
  function stop(){
    cancelCapture()
    session?.dispose();session=null;frame=null
    host.textContent='运行预览后可在这里操作网页'
    $('webSnap').disabled=true
  }
  function changed(){
    if(frame)stop()
    note(online()?'预览将访问所填网站。网址会保存在文稿中，网站内容不会打包。':'网页有配套图片、样式或脚本时，请选择文件夹或 ZIP。仅运行你信任的代码。')
  }
  function updateMode(){
    stop()
    $('webCode').hidden=$('loadWeb').hidden=$('loadWebFolder').hidden=$('webSnap').hidden=online()
    picker.hidden=online()||!sourceFiles
    $('webAddress').hidden=!online()
    if(online())host.textContent='点“运行预览”访问在线网址'
    poster=posters[mode.value]
    showCover()
    changed()
  }
  function onMessage(e){
    if(online()||!frame||e.source!==frame.contentWindow||e.data?.channel!=='yingye-preview')return
    const {type,value}=e.data
    if(type==='error'&&typeof value==='string')note(value.slice(0,180),true)
    if(type!=='poster'||!pending||typeof value!=='string'||!validPhoto(value))return
    cancelCapture()
    poster=value;showCover()
    note('已截取当前画面。请核对下方封面，复杂效果可换用本地图片。')
  }
  dialog.onclose=()=>{
    importId++;sourceFiles=null
    entry.replaceChildren()
    stop()
    window.removeEventListener('message',onMessage)
    cover.removeAttribute('src')
  }
  window.addEventListener('message',onMessage)
  for(const [key,el] of Object.entries(inputs)){
    el.value=original[key]||''
    el.oninput=()=>{
      if(sourceFiles){
        sourceFiles=null
        picker.hidden=true
        entry.replaceChildren()
      }
      changed()
    }
  }
  $('webName').value=original.name||'交互网页'
  url.value=original.url||''
  url.oninput=changed
  mode.value=original.url?'url':'code'
  mode.onchange=()=>{
    posters[online()?'code':'url']=poster
    if(!target&&!initial){
      if(online()&&$('webName').value===original.name)$('webName').value=''
      else if(!online()&&!$('webName').value)$('webName').value=original.name
    }
    updateMode()
  }
  for(const b of dialog.querySelectorAll('[data-web-tab]'))b.onclick=()=>tab(b.dataset.webTab)
  async function importFiles(input){
    const id=++importId
    busy(true)
    note('正在检查网页和引用的文件…')
    try{
      if(input){
        const files=await webPackage.open(input)
        if(id!==importId)return
        sourceFiles=files
        entry.replaceChildren(...files.entries.map(path=>new Option(path,path)))
        picker.hidden=false
      }
      size.textContent=size.title=''
      const result=await sourceFiles.pack(entry.value)
      if(id!==importId)return
      stop()
      inputs.html.value=result.html
      inputs.css.value=inputs.javascript.value=''
      $('webName').value=result.name
      const volume=result.bytes<1048576?Math.ceil(result.bytes/1024)+' KiB':(result.bytes/1048576).toFixed(1)+' MiB'
      size.textContent='已内嵌 '+result.resources.length+' 个资源'+(result.modules.length?'，含 '+result.modules.length+' 个脚本模块':'')+' · '+volume
      size.title=[...result.resources,...result.links.map(e=>e.from+' → '+e.to)].join('\n')
      tab('html');poster=null;showCover()
      note('网页已打包，尚未执行。请核对来源后运行预览并截取封面。')
    }catch(e){
      if(id===importId){
        size.textContent='未载入'
        note(e.message+' 已保留原来的代码。',true)
      }
    }finally{if(id===importId)busy(false)}
  }
  entry.onchange=()=>importFiles()
  $('loadWeb').onclick=()=>chooseFile('.htm,.html,.zip',importFiles,e=>note(e.message,true))
  $('loadWebFolder').onclick=()=>{
    const input=document.createElement('input')
    input.type='file';input.webkitdirectory=true;input.multiple=true
    input.onchange=()=>{if(input.files.length)importFiles(input.files)}
    input.click()
  }
  $('webRun').onclick=()=>{
    stop()
    try{
      const item=webItem(layerData())
      session=webRuntime.mount(host,item.w,item.h,{run:true,bridge:item.url?'':'('+webSnapshotBridge.toString()+')()',onStart:el=>frame=el})
      session.update([item])
      if(item.url){
        note('正在访问 '+new URL(item.url).host+'。若内容空白或拒绝连接，请换用允许嵌入的地址。')
        return
      }
      if(!poster)frame.addEventListener('load',()=>{
        autoCapture=setTimeout(()=>{if(frame&&!poster&&!pending)$('webSnap').click()},180)
      },{once:true})
      $('webSnap').disabled=false
      note(poster?'调整到需要的状态，再截取封面。':'正在预览，将自动截取首张封面。也可随时手动截取。')
    }catch(e){note(e.message,true)}
  }
  $('webSnap').onclick=()=>{
    if(!frame)return
    note('正在截取…')
    cancelCapture()
    pending=setTimeout(()=>{pending=null;note('截取超时，请使用本地图片。',true)},5000)
    frame.contentWindow.postMessage('yingye-poster','*')
  }
  $('loadWebPoster').onclick=()=>chooseFile('image/png,image/jpeg,image/webp',async file=>{
    const data=await readURL(file)
    if(!validPhoto(data)||!await getImage(data).promise)throw Error('请选择有效的 PNG、JPEG 或 WebP')
    cancelCapture();poster=data;showCover();note('已选择 '+file.name)
  },e=>note(e.message,true))
  $('clearWebPoster').onclick=()=>{cancelCapture();poster=null;showCover();note('将使用默认封面。')}
  $('closeWeb').onclick=()=>dialog.close()
  $('applyWeb').textContent=target?'应用修改':'插入网页'
  $('applyWeb').onclick=()=>{
    try{
      const layer=layerData()
      if(target)mutate(()=>{
        for(const key of ['html','css','javascript','url','poster'])delete target[key]
        Object.assign(target,layer)
      })
      else addLayer(layer)
      dialog.close()
    }catch(e){note(e.message,true)}
  }
  tab('html');updateMode()
  dialog.showModal()
}
