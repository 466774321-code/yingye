const icons={
  folder:'M3 6Q3 4 5 4H10L13 7H20Q21 7 21 9V18Q21 20 19 20H5Q3 20 3 18ZM3 10H21',
  down:'m6 9 6 6 6-6',up:'m6 15 6-6 6 6',prev:'m15 5-7 7 7 7',next:'m9 5 7 7-7 7',
  plus:'M12 5V19M5 12H19',close:'M5 5L19 19M19 5L5 19',
  undo:'M4 11 10 5 M4 11L10 17M4 11H15Q20 11 20 17V19',
  redo:'M20 11 14 5 M20 11L14 17M20 11H9Q4 11 4 17V19',
  copy:'M9 9H21V21H9ZM15 6V3H3V15H6',rect:'M3 5H21V19H3Z',
  round:'M7 5H17Q21 5 21 9V15Q21 19 17 19H7Q3 19 3 15V9Q3 5 7 5Z',
  line:'M4 20L20 4M10 4H20V14',ellipse:'M12 3A9 9 0 1 1 11.99 3Z',
  save:'M4 3H17L21 7V21H3V3ZM7 3V10H16V3M7 21V14H17V21',
  download:'M12 3V15M7 10L12 15L17 10M3 15V20H21V15',play:'M6 4L20 12L6 20Z',
  art:'M3 20 11 4H14L21 20M6 14H18M19 2V8M16 5H22',
  text:'M4 8V5H20V8M12 5V20M8 20H16',note:'M4 3H20V15L14 21H4ZM14 21V15H20M8 8H16M8 12H12',
  stars:'M10 3Q11 11 19 12Q11 13 10 21Q9 13 1 12Q9 11 10 3ZM19 2V8M16 5H22M20 16V20M18 18H22',
  fit:'M3 9V4H8M16 4H21V9M21 15V20H16M8 20H3V15',check:'M3 12L9 18L21 6',
  cube:'M12 2L21 7V17L12 22L3 17V7ZM3 7L12 12L21 7M12 12V22',
  grid:'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z',
  layout:'M3 4H21V20H3ZM3 10H21M11 10V20',table:'M3 4H21V20H3ZM3 10H21M3 15H21M9 4V20',
  image:'M3 4H21V20H3ZM3 17 9 11 14 16 17 13 21 17M15 8a1.1 1.1 0 1 1-.01 0',
  more:'M5 12a.9.9 0 1 1-.01 0 M12 12a.9.9 0 1 1-.01 0 M19 12a.9.9 0 1 1-.01 0',
  vector:'M3 6H7V10H3ZM17 14H21V18H17ZM7 8C17 8 7 16 17 16M6 20H9M15 4H18',
  shape:'M3 3H14V14H3ZM14 8.4A6.5 6.5 0 1 1 8.4 14',
  chart:'M4 20V13H8V20ZM10 20V4H14V20ZM16 20V9H20V20Z',
  math:'M3 14H6L9 20L13 5H21M15 12L21 18M15 18L21 12',
  trash:'M3 6H21M6 6 7 21H17L18 6M9 6V3H15V6M10 10V17M14 10V17',
  code:'M8 6 2 12 8 18M16 6 22 12 16 18M14 4 10 20',
  lock:'M5 10H19V21H5ZM8 10V7A4 4 0 0 1 16 7V10M12 14V17',
  unlock:'M5 10H19V21H5ZM8 10V7A4 4 0 0 1 16 7M12 14V17',
  eye:'M2 12Q12 -2 22 12Q12 26 2 12ZM12 9A3 3 0 1 1 11.99 9',
  hide:'M2 12Q12 -2 22 12Q12 26 2 12ZM3 3L21 21'
}
function icon(name){
  const svg=document.createElementNS(svgNS,'svg')
  for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.75,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true})) svg.setAttribute(k,v)
  const path=document.createElementNS(svgNS,'path')
  path.setAttribute('d',icons[name]||icons.rect)
  svg.append(path)
  return svg
}
for(const el of document.querySelectorAll('[data-icon],[data-i]')) el.prepend(icon(el.dataset.icon||el.dataset.i))
let notifyTimer
function notify(msg){
  const el=$('toast')
  el.textContent=msg?.message||msg
  el.hidden=false
  clearTimeout(notifyTimer)
  notifyTimer=setTimeout(()=>el.hidden=true,4200)
}
function safely(fn){
  return async event=>{try{await fn(event)}catch(e){notify(e)}}
}
function save(blob,name){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(blob)
  link.download=name.replace(/[<>:"/\\|?*]/g,'_')
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
function readURL(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result)
    reader.onerror=()=>reject(reader.error)
    reader.readAsDataURL(file)
  })
}
function chooseFile(accept,handler,onError=notify){
  const input=document.createElement('input')
  input.type='file';input.accept=accept
  input.onchange=async()=>{
    try{if(input.files[0]) await handler(input.files[0])}
    catch(e){onError(e)}
  }
  input.click()
}
function uploadPhoto(replace){
  chooseFile('image/png,image/jpeg,image/webp',async file=>{
    const src=await readURL(file)
    if(!validPhoto(src)) throw Error('请选择 PNG、WebP 或 JPEG')
    const img=await getImage(src).promise
    if(!img) throw Error('无法解码图片')
    if(replace) return mutate(()=>{replace.src=src;delete replace.crop})
    const scale=Math.min(800/img.width,540/img.height,1)
    const w=Math.round(img.width*scale),h=Math.round(img.height*scale)
    addLayer({type:'image',src,x:(W-w)/2,y:(H-h)/2,w,h,name:file.name})
  })
}
function uploadModel(replace){
  chooseFile('.glb',async file=>{
    const model=await modelTools.prepareModel(await file.arrayBuffer(),{lighting:'studio'})
    model.data=(await readURL(file)).split(',')[1]
    if(replace) return mutate(()=>replace.model=model)
    addLayer({type:'model3d',model,x:340,y:60,w:600,h:600,name:file.name})
  })
}
function uploadMedia(){
  chooseFile('.mp4,.mp3,.wav',async f=>{
    const video=f.name.toLowerCase().endsWith('.mp4')
    const media=document.createElement(video?'video':'audio')
    const src=await readURL(f)
    const c=canvasOf(960,540),p=c.getContext('2d')
    p.fillStyle='#14182c';p.fillRect(0,0,960,540)
    if(video){
      await new Promise((resolve,reject)=>{
        media.muted=true;media.onloadeddata=resolve;media.onerror=()=>reject(Error('无法读取视频，请检查编码'))
        media.src=src
      })
      p.drawImage(media,0,0,960,540)
    }
    p.fillStyle='#6052e9';p.beginPath();p.arc(480,270,64,0,Math.PI*2);p.fill()
    p.fillStyle='#ffffff';p.beginPath();p.moveTo(461,240);p.lineTo(510,270);p.lineTo(461,300);p.fill()
    addLayer({type:'media',src,name:f.name,poster:c.toDataURL(),x:280,y:158,w:720,h:405})
  })
}
async function copyText(value){
  try{await navigator.clipboard.writeText(value)}
  catch{
    const input=document.createElement('textarea')
    input.value=value
    ;(document.querySelector('dialog[open]')||document.body).append(input)
    input.select()
    const ok=document.execCommand('copy')
    input.remove()
    if(!ok) return window.prompt('请手动复制',value)
  }
  if($('modal').open) $('err').textContent='已复制到剪贴板'
  else notify('已复制到剪贴板')
}
function action(parent,text,fn,cls='ghost'){
  const b=node('button',parent,text)
  b.className=cls;b.onclick=safely(fn)
  return b
}
function row(parent=$('editor'),cls='row'){
  const div=node('div',parent)
  div.className=cls
  return div
}
function field(parent,title,type,value,change,options={}){
  const label=node('label',parent,title)
  const tag=type==='select'||type==='textarea'?type:'input'
  const input=node(tag,label)
  if(tag==='input') input.type=type
  if(tag==='select') for(const [key,name] of Object.entries(options.values)) input.add(new Option(name,key))
  if(tag==='textarea') input.rows=options.rows||3
  for(const name of ['min','max','step','list','placeholder','class']) if(options[name]!=null) input.setAttribute(name,options[name])
  input.value=value??''
  if(!change)return input
  const key=uid()
  input.oninput=()=>{
    let v=input.value
    if(['number','range'].includes(type)){
      v=input.valueAsNumber
      if(!Number.isFinite(v)||v<(options.min??-Infinity)||v>(options.max??Infinity)) return
    }
    remember(key)
    try{
      change(v)
      draw(!!options.all)
      if(options.rebuild) edit()
      if(tag==='select')value=v
    }catch(e){
      if(tag==='select')input.value=value??''
      notify(e)
    }
  }
  return input
}
function numeric(parent,title,t,key,value,min,max){
  return field(parent,title,'number',Math.round(value*100)/100,v=>t[key]=v,{min,max,step:'any'})
}
function colorControl(parent,label,t,key,initial){
  const box=row(parent,'mini')
  node('span',box,label)
  const f=field(box,'','color',designToken(project,t[key])||initial,v=>t[key]=v)
  f.setAttribute('aria-label',label)
  return f
}
function selectControl(parent,title,target,key,values,initial,rebuild=false){
  return field(parent,title,'select',target[key]??initial,v=>target[key]=v,{values,rebuild})
}
async function adjustPose(t){
  const source=modelInfo(t)
  const originalSize=await modelPosterSize(source)
  $('poseSize').value=originalSize
  const v=await modelViewer(source)
  const modal=$('pose'),el=v.canvas,inputs={}
  $('poseLight').value=source.lighting||'classic'
  $('poseLight').onchange=()=>v.setLighting($('poseLight').value)
  $('orbit').replaceChildren(el)
  let rotation=modelAngles(source.rotation),start
  function update(){
    for(const k of ['x','y','z'])inputs[k].value=+rotation[k].toFixed(2)
    drawPose(v,rotation)
  }
  for(const key of ['x','y','z']){
    const input=inputs[key]=$('pose-'+key)
    input.oninput=()=>{
      if(!Number.isFinite(input.valueAsNumber)||!input.checkValidity())return
      rotation[key]=input.valueAsNumber
      drawPose(v,rotation)
    }
  }
  update()
  el.onpointerdown=e=>{
    start={x:e.clientX,y:e.clientY,rotation:{...rotation}}
    el.setPointerCapture(e.pointerId)
  }
  el.onpointermove=e=>{
    if(!start)return
    rotation.y=clamp(start.rotation.y+(e.clientX-start.x)*.64,-3600,3600)
    rotation.x=clamp(start.rotation.x+(e.clientY-start.y)*.64,-3600,3600)
    update()
  }
  el.onlostpointercapture=()=>start=null
  $('resetPose').onclick=()=>{rotation=modelAngles();update()}
  $('restorePose').onclick=()=>{
    rotation=modelAngles(source.rotation)
    $('poseSize').value=originalSize
    $('poseLight').value=source.lighting||'classic'
    v.setLighting($('poseLight').value)
    update()
  }
  $('closePose').onclick=()=>modal.close()
  $('applyPose').onclick=safely(()=>{
    if(![...Object.values(inputs),$('poseSize')].every(i=>i.reportValidity()))return
    const original=modelAngles(source.rotation)
    if(['x','y','z'].every(k=>rotation[k]===original[k])&&$('poseSize').valueAsNumber===originalSize&&
      $('poseLight').value===(source.lighting||'classic'))return modal.close()
    const model={...v.result($('poseSize').valueAsNumber),data:source.data,rotation}
    mutate(()=>{t.model=model})
    modal.close()
  })
  modal.onclose=()=>{
    v.dispose();el.remove()
    $('poseLight').onchange=null
    for(const input of Object.values(inputs))input.oninput=null
    for(const key of ['resetPose','restorePose','closePose','applyPose'])$(key).onclick=null
  }
  modal.showModal()
}
async function nextPose(t){
  const original=modelInfo(t),rotation=modelAngles(original.rotation)
  rotation.y=(rotation.y+90)%360
  const model=await poseModel(original,rotation)
  if(layerRef(t.id)?.l!==t)return
  remember()
  t.morph||='模型 '+uid()
  const s=copyTree(slideNow())
  s.id=uid();s.transition='morph';s.duration=1650
  const next=byId(s.layers,t.id)
  next.model=model;storeEffects(next,[])
  s.title=(s.title||'模型')+' · 转面'
  project.slides.splice(current+1,0,s)
  go(current+1,true);choose(next.id)
}
