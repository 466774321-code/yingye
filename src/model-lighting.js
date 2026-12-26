const bakeSizes=[512,1024,2048,4096]
const bakeLights={studio:'柔光棚拍',orbit:'冷暖侧光',rim:'暖金轮廓'}
const defaultBake={lighting:'studio',size:2048,strength:.8}

function checkBakeSettings({lighting,size,strength}){
  if(!Object.hasOwn(bakeLights,lighting)||typeof lighting!=='string')throw Error('烘焙布光请选择柔光棚拍、冷暖侧光或暖金轮廓')
  if(!bakeSizes.includes(size))throw Error('烘焙贴图边长请选择 512、1024、2048 或 4096')
  if(!Number.isFinite(strength)||strength<.1||strength>.95)throw Error('烘焙强度须在 10% 到 95% 之间')
}
function checkModelBake(bake){
  checkBakeSettings(bake)
  modelAngles(bake.rotation)
  if(bake.version!==1||![bake.meshes,bake.charts,bake.skipped].every(n=>Number.isSafeInteger(n)&&n>=0))
    throw Error('无效的模型烘焙记录')
  if(bake.original!==undefined){
    if(!/^Z2xURg[A-Za-z0-9+/=]+$/.test(bake.original?.data))throw Error('请保留有效的烘焙前 GLB')
    modelTools.checkLighting(bake.original.lighting)
  }
}
// Our exporter writes the stamp first, inside asset.extras. Read only the
// JSON chunk for marked models. Never take a source GLB from file metadata.
function embeddedBake(data){
  try{
    if(!atob(data.slice(0,2048)).includes('"yingyeBake"'))return
    const n=new DataView(modelBytes(data.slice(0,28)).buffer).getUint32(12,true)
    const bytes=modelBytes(data.slice(0,Math.ceil((20+n)/3)*4))
    const asset=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+n))).asset
    const {version,lighting,size,strength,rotation,meshes,charts,skipped}=asset.extras.yingyeBake
    const stamp={version,lighting,size,strength,rotation:modelAngles(rotation),meshes,charts,skipped}
    checkModelBake(stamp)
    return stamp
  }catch{return}
}
async function modelSource(input){
  if(input instanceof ArrayBuffer||ArrayBuffer.isView(input))input=new Blob([input])
  if(input instanceof Blob)input=(await readURL(input)).split(',')[1]
  if(typeof input==='string')input={data:input}
  if(typeof input?.data!=='string'||!input.data.startsWith('Z2xURg'))throw Error('请选择内嵌资源的 GLB 2.0 文件或映页模型')
  const bake=input.bake??embeddedBake(input.data)
  if(bake)checkModelBake(bake)
  // In existing projects an absent preset means classic. Only newly
  // selected, unlit files should get the studio preset by default.
  const lighting=input.lighting??(bake?'material':input.poster?'classic':'studio')
  return {...input,lighting,...(bake?{bake}:{})}
}
async function loadModel(input,options={}){
  const model=await modelSource(input)
  return poseModel(model,options.rotation??model.rotation,options)
}
function originalModel(model){
  if(!model.bake)return {data:model.data,lighting:model.lighting??'classic'}
  if(!model.bake.original)throw Error('此模型已烘焙。请打开保留原始 GLB 的映页工程，或替换为原始 GLB')
  return {data:model.bake.original.data,lighting:model.bake.original.lighting}
}
async function restoreModel(model){
  if(!model?.bake)throw Error('该模型没有烘焙记录')
  checkModelBake(model.bake)
  const source=originalModel(model)
  return poseModel(source,model.rotation,{posterSize:await modelPosterSize(model)})
}

async function bakeModel(input,options={}){
  const {signal,onProgress}=options
  function progress(percent){
    signal?.throwIfAborted()
    const stage=percent<4?'load':percent<64?'unwrap':percent<80?'light':percent<86?'pad':percent<93?'pack':percent<100?'preview':'done'
    onProgress?.({stage,percent})
    signal?.throwIfAborted()
  }
  progress(0)
  const model=await modelSource(input)
  const original=originalModel(model)
  const rotation=modelAngles(options.rotation??model.rotation)
  const {lighting=model.bake?.lighting??(Object.hasOwn(bakeLights,model.lighting)?model.lighting:defaultBake.lighting),
    size=model.bake?.size??defaultBake.size,strength=model.bake?.strength??defaultBake.strength}=options
  checkBakeSettings({lighting,size,strength})
  const posterSize=options.posterSize??await modelPosterSize(model)
  if(!Number.isInteger(posterSize)||posterSize<256||posterSize>4096)throw Error('3D 预览边长须为 256 到 4096 的整数')
  progress(2)
  const {buffer,bake}=await modelTools.bakeLighting(modelBytes(original.data).buffer,
    {lighting,size,strength,rotation,progress,signal})
  const data=(await readURL(new Blob([buffer]))).split(',')[1]
  progress(95)
  const result=await poseModel({data,lighting:'material',bake:{...bake,original}},rotation,{posterSize})
  progress(100)
  return result
}
