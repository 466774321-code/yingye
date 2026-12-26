// One GLB, any number of poses. Angles use degrees in projects and the
// exported am3d:rot transform. The GLB binary is never changed by the editor.
function modelAngles(rotation={}){
  if(!rotation||typeof rotation!=='object'||Array.isArray(rotation))throw Error('请提供 3D 姿态角度')
  const result={}
  for(const k of ['x','y','z']){
    const a=rotation[k]??0
    if(!Number.isFinite(a)||Math.abs(a)>3600)throw Error('模型角度须在 ±3600 度以内')
    result[k]=a
  }
  return result
}
function modelViewer(info){
  const bytes=Uint8Array.from(atob(info.data),ch=>ch.charCodeAt(0))
  return modelTools.openModel(bytes.buffer)
}
function drawPose(viewer,rotation){
  const k=Math.PI/180
  viewer.draw(k*rotation.y,k*rotation.x,k*rotation.z)
  return viewer.canvas
}
async function modelPosterSize(model){
  if(!validPhoto(model.poster))return 900
  const img=await getImage(sourceOf(model.poster)).promise
  const n=img?.naturalWidth
  return n>=256&&n<=4096&&n===img.naturalHeight?n:900
}
async function poseModel(model,rotation,{posterSize}={}){
  const angles=modelAngles(rotation)
  if(posterSize===undefined)posterSize=await modelPosterSize(model)
  const viewer=await modelViewer(model)
  try{
    drawPose(viewer,angles)
    return {...model,...viewer.result(posterSize),rotation:angles}
  }finally{viewer.dispose()}
}
async function openTurns(before,after,cache){
  const result=new Map()
  if(!before||!after)return result
  const items=new Map(before.layers.filter(l=>l.type==='model3d'&&l.morph).map(l=>[l.morph,l]))
  for(const target of after.layers){
    if(target.type!=='model3d'||!items.has(target.morph))continue
    const a=modelInfo(items.get(target.morph)),b=modelInfo(target)
    if(!a||!b||a.data!==b.data)continue
    const start=modelAngles(a.rotation),end=modelAngles(b.rotation)
    if(Object.keys(start).every(k=>start[k]===end[k]))continue
    // Lack of WebGL should still leave a working, seekable poster transition.
    try{
      if(!cache.has(a.data))cache.set(a.data,await modelViewer(a))
      const viewer=cache.get(a.data)
      result.set(target.morph,t=>{
        const angles={}
        for(const k of ['x','y','z'])angles[k]=start[k]+t*(end[k]-start[k])
        return ()=>drawPose(viewer,angles)
      })
    }catch(e){console.warn('3D 转场使用预览图',e.message)}
  }
  return result
}
function disposeTurns(cache){
  if(!cache)return
  for(const v of cache.values())v.dispose()
  cache.clear()
}
