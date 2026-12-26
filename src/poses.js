// One GLB, any number of poses. Angles use degrees in projects and the
// exported am3d:rot transform. Posing never changes the embedded GLB.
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
function modelBytes(data){
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(data)
  const s=atob(data),out=new Uint8Array(s.length)
  for(let i=0;i<out.length;i++)out[i]=s.charCodeAt(i)
  return out
}
function modelViewer(info){
  return modelTools.openModel(modelBytes(info.data).buffer,{lighting:info.lighting})
}
// The built-in model has a tightly cropped, non-square Office poster.
// Local GLBs rendered here instead include margins in a fixed square.
const exampleView=Object.freeze({mode:'object',height:3190252,size:5418665,z:74984315,fov:2700000})
function modelView(info){
  if(!info.unit)return exampleView
  return info.sourceView??{mode:'window',...modelTools.modelCamera}
}
// A Three.js reflection map isn't available to the Office renderer.
// Leave its optional cache empty for our GLBs. Legacy readers still get
// the independent mc:Fallback picture, at the authored resolution.
function officePreview(layer){
  return layer.officePreview??(layer.model?'native':'poster')
}
function validModelRenderer(renderer){
  return !!renderer&&[renderer.name,renderer.version].every(v=>typeof v==='string'&&v.length>0&&v.length<=256)
}
function validModelView(view){
  const coord=n=>Number.isSafeInteger(n)&&n>0&&n<=27273042316900
  return !!view&&coord(view.z)&&Number.isInteger(view.fov)&&view.fov>0&&view.fov<10800000&&
    (view.mode==='window'||view.mode==='object'&&coord(view.height)&&coord(view.size))
}
function modelViewportSize(view,height){
  return Math.max(1,Math.min(27273042316900,Math.round(height/view.height*view.size)))
}
function sameModelView(a,b){
  return a.mode===b.mode&&a.z===b.z&&a.fov===b.fov&&
    (a.mode==='window'||Math.abs(modelViewportSize(a,b.height)-b.size)<=1)
}
function readModelView(model,height){
  const camera=child(model,'camera'),pos=child(camera,'pos'),look=child(camera,'lookAt'),up=child(camera,'up')
  const object=child(model,'objViewport'),windowed=child(model,'winViewport')
  if(!!object===!!windowed||!pos||!up||!look||num(pos,'x')||num(pos,'y')||
    num(up,'dx')||num(up,'dy')<=0||num(up,'dz')||['x','y','z'].some(k=>num(look,k)))return
  const view={z:num(pos,'z'),fov:num(child(camera,'perspective'),'fov'),
    ...(object?{mode:'object',height,size:num(object,'viewportSz')}:{mode:'window'})}
  if(validModelView(view))return view
}
// PowerPoint has native point sources and an ambient term. Scale by the
// squared distance to the centre so moving a lamp preserves its illuminance.
function officeRig(name){
  const {ambient,lamps}=modelTools.lightRigs[name]
  const lamp=([r,g,b,power,...pos])=>({
    rgb:[r,g,b].map(n=>Math.round(n*100000)),
    strength:Math.round(1e6*power*(pos.length?pos.reduce((s,v)=>s+v*v,0):1)),
    pos:pos.map(n=>Math.round(n*36000000))
  })
  return [ambient,...lamps].map(lamp)
}
function officeRigXML(name){
  return officeRig(name).map(({rgb:[r,g,b],strength,pos:[x,y,z]},i)=>{
    const tag=i?'ptLight':'ambientLight',value=i?'intensity':'illuminance'
    return '<am3d:'+tag+(i?' rad="0"':'')+'><am3d:clr><a:scrgbClr r="'+r+'" g="'+g+'" b="'+b+'"/></am3d:clr>'+
      '<am3d:'+value+' n="'+strength+'" d="1000000"/>'+
      (i?'<am3d:pos x="'+x+'" y="'+y+'" z="'+z+'"/>':'')+'</am3d:'+tag+'>'
  }).join('')
}
function readModelRig(model){
  const actual=[child(model,'ambientLight'),...childrenNamed(model,'ptLight')]
  if(!actual[0]||child(model,'dirLight'))return
  for(const name of Object.keys(modelTools.lightRigs)){
    const expected=officeRig(name)
    if(expected.length===actual.length&&expected.every(({rgb,strength,pos},i)=>{
      const lamp=actual[i],color=desc(lamp,'scrgbClr'),power=child(lamp,i?'intensity':'illuminance')
      return num(lamp,'rad')===0&&rgb.every((n,j)=>num(color,'rgb'[j],NaN)===n)&&
        Math.round(1e6*num(power,'n')/num(power,'d'))===strength&&
        pos.every((n,j)=>num(child(lamp,'pos'),'xyz'[j],NaN)===n)
    }))return name
  }
}
function drawPose(viewer,rotation){
  const k=Math.PI/180
  viewer.draw(k*rotation.y,k*rotation.x,k*rotation.z)
  return viewer.canvas
}
function modelImageSize(img){
  const n=img?.naturalWidth
  return n>=256&&n<=4096&&n===img.naturalHeight?n:900
}
async function modelPosterSize(model){
  if(!validPhoto(model.poster))return 900
  return modelImageSize(await getImage(sourceOf(model.poster)).promise)
}
async function poseModel(model,rotation,{posterSize,lighting=model.lighting}={}){
  const angles=modelAngles(rotation)
  modelTools.checkLighting(lighting)
  if(posterSize===undefined)posterSize=await modelPosterSize(model)
  const viewer=await modelViewer({...model,lighting})
  try{
    drawPose(viewer,angles)
    const posed={...model,...viewer.result(posterSize),rotation:angles}
    // A fresh WebGL poster belongs to the studio camera, even when the
    // original PowerPoint model had a user-specified crop and projection.
    delete posed.sourceView
    delete posed.sourceRenderer
    if(lighting==='classic')delete posed.lighting
    return posed
  }finally{viewer.dispose()}
}
async function openTurns(before,after,cache,liveAngles){
  const result=new Map()
  if(!before||!after)return result
  const items=new Map(before.layers.filter(l=>l.type==='model3d'&&l.morph).map(l=>[l.morph,l]))
  for(const target of after.layers){
    if(target.type!=='model3d'||!items.has(target.morph))continue
    const source=items.get(target.morph)
    const a=modelInfo(source),b=modelInfo(target)
    if(!a||!b||a.data!==b.data)continue
    if((a.lighting??'classic')!==(b.lighting??'classic'))continue
    const start=liveAngles?.get(source.id)??modelAngles(a.rotation),end=modelAngles(b.rotation)
    if(Object.keys(start).every(k=>start[k]===end[k]))continue
    // Lack of WebGL should still leave a working, seekable poster transition.
    try{
      if(!cache.has(a.data))cache.set(a.data,await modelViewer(a))
      const viewer=cache.get(a.data)
      result.set(target.morph,t=>{
        const angles={}
        for(const k of ['x','y','z'])angles[k]=start[k]+t*(end[k]-start[k])
        return ()=>{
          viewer.setLighting(a.lighting)
          return drawPose(viewer,angles)
        }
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
