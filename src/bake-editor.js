function saveBakedModel(model,name){
  save(new Blob([modelBytes(model.data)],{type:'model/gltf-binary'}),(name||'模型').replace(/\.glb$/i,'')+'-光照.glb')
}
function matchingModels(selected,data){
  const matches=[selected]
  function visit(layers){
    for(const l of layers||[]){
      if(l.locked)continue
      if(l.type==='group')visit(l.children)
      if(l.type==='model3d'&&l!==selected&&modelInfo(l)?.data===data&&(!l.model?.bake||l.model.bake.original))matches.push(l)
    }
  }
  for(const s of project.slides)if(s.type==='canvas')visit(s.layers)
  return matches
}

async function editBake(target,source=modelInfo(target),name=target?.name){
  const modal=$('bakeDialog'),page=slideNow()
  if(modal.open)return
  const original=originalModel(source),initial=modelAngles(source.rotation)
  const matches=target?matchingModels(target,source.data):[]
  const lifetime=new AbortController()
  const on=(id,event,fn)=>$(id).addEventListener(event,fn,{signal:lifetime.signal})
  const light=$('bakeLight'),size=$('bakeSize'),strength=$('bakeStrength')
  const meter=$('bakeProgress'),status=$('bakeStatus')
  const preset=source.bake||defaultBake
  light.value=source.bake?.lighting??(Object.hasOwn(bakeLights,source.lighting)?source.lighting:defaultBake.lighting)
  size.value=preset.size
  strength.step=Number.isInteger(preset.strength*100)?'1':'any'
  strength.value=100*preset.strength
  $('bakeSync').checked=false
  $('bakeSyncLabel').hidden=matches.length<=1
  $('bakeSyncText').textContent='同步更新其余 '+(matches.length-1)+' 个相同模型，保留各页姿态和转场'
  $('bakeOriginal').hidden=target&&!source.bake
  $('bakeOriginal').textContent=target?'恢复原材质':'直接插入原模型'
  $('applyBake').textContent=target?'应用到模型':'插入烘焙模型'
  $('bakePair').classList.toggle('dark',light.value!=='studio')
  let before,after,result,job,drag,applying=false,angles=initial
  const settings=()=>({lighting:light.value,size:Number(size.value),strength:Number(strength.value)/100})
  function report(message,error=false){
    status.textContent=message
    status.toggleAttribute('data-error',error)
  }
  function sync(){
    const busy=!!job
    const opt=settings()
    const valid=result&&result.bake.lighting===opt.lighting&&result.bake.size===opt.size&&
      Math.abs(result.bake.strength-opt.strength)<1e-10
    for(const input of [light,size,strength])input.disabled=applying
    for(const input of [$('runBake'),$('bakeOriginal'),$('bakeSync')])input.disabled=busy
    $('saveBaked').disabled=$('applyBake').disabled=busy||!valid
    $('cancelBake').hidden=meter.hidden=!busy
    $('bakeAfter').style.opacity=result&&!valid?'.35':'1'
    $('bakePercent').value=+strength.valueAsNumber.toFixed(2)+'%'
    if(!busy&&valid){
      const {meshes,skipped,size}=result.bake
      report(size+' px · '+meshes+' 组网格已烘焙'+(skipped?'，'+skipped+' 组特殊材质保留原样':'')+' · '+(result.data.length*.75/1048576).toFixed(1)+' MiB')
    }
  }
  function redraw(){
    for(const view of [before,after])if(view)drawPose(view,angles)
  }
  function changed(){
    job?.abort()
    before?.setLighting(light.value)
    report('设置已修改，请重新烘焙后应用。')
    sync()
  }
  for(const el of [light,size,strength])on(el.id,'input',changed)
  for(const id of ['bakeBefore','bakeAfter']){
    on(id,'pointerdown',e=>{
      drag={x:e.clientX,y:e.clientY,from:angles}
      $(id).setPointerCapture(e.pointerId)
    })
    on(id,'pointermove',e=>{
      if(!drag)return
      angles={...drag.from,x:drag.from.x+(e.clientY-drag.y)*.64,y:drag.from.y+(e.clientX-drag.x)*.64}
      redraw()
    })
    on(id,'lostpointercapture',()=>drag=null)
  }
  function zoom(value){
    $('bakeZoom').value=value
    $('bakeZoomLabel').value=value+'%'
    $('bakePair').style.setProperty('--zoom',value/100)
  }
  zoom(100)
  on('bakeZoom','input',e=>zoom(e.target.value))
  on('bakeReset','click',()=>{angles=initial;zoom(100);redraw()})
  on('bakeBackground','click',()=>$('bakePair').classList.toggle('dark'))
  on('closeBake','click',()=>modal.close())
  on('cancelBake','click',()=>job?.abort())
  on('saveBaked','click',()=>saveBakedModel(result,name))
  modal.onclose=()=>{
    lifetime.abort()
    job?.abort()
    for(const view of [before,after])view?.dispose()
    for(const id of ['bakeBefore','bakeAfter'])$(id).replaceChildren()
    modal.onclose=null
  }
  async function task(fn){
    if(job)return
    job=new AbortController()
    meter.value=0
    sync()
    let error
    try{await fn(job.signal)}catch(e){error=e}
    finally{
      job=null
      applying=false
      if(modal.open&&!lifetime.signal.aborted){
        sync()
        if(error)report(error.name==='AbortError'?'已取消，工程未修改。':error.message,error.name!=='AbortError')
      }
    }
  }
  async function show(model,id,signal){
    const viewer=await modelViewer(model)
    if(signal.aborted||!modal.open){viewer.dispose();throw new DOMException('已取消','AbortError')}
    $(id).replaceChildren(viewer.canvas)
    return viewer
  }
  function calculate(current){
    return task(async signal=>{
      report('正在读取模型…')
      if(!before)before=await show({...original,lighting:light.value},'bakeBefore',signal)
      redraw()
      const labels={load:'读取模型',unwrap:'自动展开网格',light:'计算光照和遮蔽',pad:'填充贴图边缘',pack:'写入 GLB',preview:'重绘预览',done:'载入结果'}
      const next=current||await bakeModel(source,{...settings(),signal,onProgress:({stage,percent})=>{
        meter.value=percent
        report(labels[stage]+' · '+percent+'%')
      }})
      const preview=next.lighting==='material'?next:await poseModel(next,initial,{lighting:'material'})
      signal.throwIfAborted()
      const viewer=await show(preview,'bakeAfter',signal)
      after?.dispose()
      result=preview
      after=viewer
      redraw()
    })
  }
  function apply(restore){
    return task(async signal=>{
      applying=true
      sync()
      report('准备应用模型…')
      const layers=$('bakeSync').checked?matches:[target]
      const changes=[]
      for(const [i,layer] of layers.entries()){
        const m=layer?modelInfo(layer):source
        const posterSize=await modelPosterSize(m)
        signal.throwIfAborted()
        if(restore)changes.push(await poseModel(originalModel(m),m.rotation,{posterSize}))
        else if(layer===target)changes.push(result)
        else{
          // No second bake. Keep a single GLB across slides for Morph and
          // regenerate only the pose-specific preview, sharing the renderer.
          const rotation=modelAngles(m.rotation)
          drawPose(after,rotation)
          changes.push({...after.result(posterSize),data:result.data,rotation,
            bake:{...result.bake,original:originalModel(m)}})
        }
        meter.value=100*(i+1)/layers.length
        signal.throwIfAborted()
      }
      if(!modal.open||page!==slideNow()||target&&(layerRef(target.id)?.l!==target||modelInfo(target)!==source))
        throw Error('当前页面或模型已更改，请重新打开光照烘焙')
      if(target)mutate(()=>{
        layers.forEach((layer,i)=>{
          layer.model=changes[i]
          if(!restore)delete layer.officePreview
        })
      },true)
      else addLayer({type:'model3d',model:changes[0],x:340,y:60,w:600,h:600,name})
      modal.close()
    })
  }
  on('runBake','click',()=>calculate())
  on('applyBake','click',()=>apply(false))
  on('bakeOriginal','click',()=>apply(true))
  modal.showModal()
  await calculate(source.bake?source:undefined)
}
