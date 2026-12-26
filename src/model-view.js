import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

function glbInfo(buffer){
  const view=new DataView(buffer)
  if(buffer.byteLength<20||view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||
    view.getUint32(8,true)!==buffer.byteLength||view.getUint32(16,true)!==0x4e4f534a) throw Error('请选择有效的 GLB 2.0 文件')
  const size=view.getUint32(12,true)
  const json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,size)))
  if([...(json.images||[]),...(json.buffers||[])].some(r=>r.uri&&!r.uri.startsWith('data:'))) throw Error('请使用内嵌全部资源的 GLB')
  return {json,size}
}
// Rotate one new parent node around the bounds center. Binary meshes, materials,
// skin bindings and animation channels are preserved byte for byte.
function orientedGlb(buffer,center,rotation){
  const {json,size}=glbInfo(buffer)
  const scene=json.scenes[json.scene||0]
  const translation=center.clone().sub(center.clone().applyQuaternion(rotation))
  const wrapper={name:'Yingye Pose',rotation:rotation.toArray(),translation:translation.toArray(),children:scene.nodes}
  scene.nodes=[json.nodes.length]
  json.nodes.push(wrapper)
  const data=new TextEncoder().encode(JSON.stringify(json))
  const padded=Math.ceil(data.length/4)*4
  const bytes=new Uint8Array(buffer.byteLength-size+padded)
  bytes.set(new Uint8Array(buffer,0,20))
  bytes.fill(32,20,20+padded)
  bytes.set(data,20);bytes.set(new Uint8Array(buffer,20+size),20+padded)
  const view=new DataView(bytes.buffer)
  view.setUint32(8,bytes.length,true);view.setUint32(12,padded,true)
  return bytes.buffer
}
export async function openModel(buffer){
  glbInfo(buffer)
  const {scene}=await new GLTFLoader().parseAsync(buffer,'')
  const group=new T.Group(),model=new T.Group(),world=new T.Scene()
  model.add(scene)
  group.add(model);world.add(group)
  world.add(new T.HemisphereLight(0xffffff,0xb3b3d4,2))
  const light=new T.DirectionalLight(0xfff5ed,2.5)
  light.position.set(2,4,5)
  world.add(light)
  const rim=new T.DirectionalLight(0xd5e8ff,1.4)
  rim.position.set(-3,1,-2);world.add(rim)
  const camera=new T.PerspectiveCamera(45,1,.01,10)
  camera.position.z=2.083
  camera.zoom=1.83
  camera.updateProjectionMatrix()
  const bounds=new T.Box3().setFromObject(model,true)
  const center=bounds.getCenter(new T.Vector3())
  const size=bounds.getSize(new T.Vector3())
  if(!Number.isFinite(size.length())||!size.length()) throw Error('模型没有可显示的网格')
  const unit=.88/size.length()
  model.position.sub(center)
  group.scale.setScalar(unit)
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
  const previewSize=900
  renderer.setSize(previewSize,previewSize,false)
  let last
  function draw(yaw=0,pitch=0,roll=0){
    if(last&&last[0]===yaw&&last[1]===pitch&&last[2]===roll)return
    last=[yaw,pitch,roll]
    group.rotation.set(pitch,yaw,roll,'YXZ')
    renderer.render(world,camera)
  }
  function result(size=previewSize){
    if(!Number.isInteger(size)||size<256||size>4096)throw Error('3D 预览边长须为 256 到 4096 的整数')
    // Use the requested resolution only for the saved poster. Dragging and
    // Morph transitions continue to use the interactive render target.
    const gl=renderer.getContext()
    try{
      if(size!==previewSize){
        renderer.setSize(size,size,false)
        renderer.render(world,camera)
      }
      if(gl.isContextLost()||gl.drawingBufferWidth!==size||gl.drawingBufferHeight!==size)
        throw Error('设备无法生成当前尺寸的 3D 预览，请减小边长')
      const poster=renderer.domElement.toDataURL()
      if(!poster.startsWith('data:image/png;base64,'))throw Error('生成 3D 预览失败，请减小边长')
      return {poster,unit,offset:center.toArray().map(n=>Math.round(-n*unit*36000000))}
    }finally{
      if(size!==previewSize){
        renderer.setSize(previewSize,previewSize,false)
        renderer.render(world,camera)
      }
    }
  }
  function dispose(){
    scene.traverse(obj=>{
      obj.geometry?.dispose()
      const mats=Array.isArray(obj.material)?obj.material:[obj.material]
      for(const mat of mats) if(mat){
        for(const v of Object.values(mat)) if(v?.isTexture) v.dispose()
        mat.dispose()
      }
    })
    renderer.dispose();renderer.forceContextLoss()
  }
  draw()
  return {canvas:renderer.domElement,draw,dispose,result,save:()=>orientedGlb(buffer,center,group.quaternion)}
}
export async function prepareModel(buffer){
  const viewer=await openModel(buffer)
  try{return viewer.result()}finally{viewer.dispose()}
}
