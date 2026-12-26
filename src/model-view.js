import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {bakeScene,checkBakeSource} from './model-bake.js'

// Both renderers use the same square perspective frustum. DrawingML stores
// the vertical field in 1/60000 degree and the camera position in EMUs.
// Fold the original 1.83x zoom into the field instead of the frame size.
export const modelCamera=Object.freeze({
  z:Math.round(2.083*36000000),
  fov:Math.round(2*Math.atan(Math.tan(Math.PI/8)/1.83)*180/Math.PI*60000)
})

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
// Linear RGB, intensity and light position, in the camera's reference frame.
// The Office writer uses the same directions and colours for its point lamps.
export const lightRigs={
  // Use the actual point emitters from DrawingML for light-mapped assets.
  // They already contain their own bounce and occlusion.
  material:{ambient:[1,.97,.92,.38],points:true,lamps:[
    [1,.75,.45,1.68,1.69,1.12,-1.92],
    [.77,.86,1,.52,-.85,1.64,1.54],
    [1,.85,.67,.92,-1.63,-1.15,-.86]
  ]},
  studio:{ambient:[.86,.91,1,.28],exposure:1.12,environment:.84,lamps:[
    [1,.915,.82,2.2,-1.65,1.9,2.1],
    [.56,.72,1,.7,2,.1,1.2],
    [.82,.9,1,2.8,1.5,1.1,-2]
  ]},
  orbit:{ambient:[.46,.58,1,.12],exposure:1.05,environment:.56,lamps:[
    [.76,.88,1,3.1,-1.8,1.25,1.4],
    [.29,.5,1,.48,.56,-1.5,.92],
    [1,.42,.12,6,1.44,.83,-1.5]
  ]},
  rim:{ambient:[.85,.72,.58,.08],exposure:1,environment:.34,lamps:[
    [1,.62,.27,7.4,1.8,1.04,-1.97],
    [.8,.86,1,.54,-.85,1.62,1.3],
    [1,.82,.54,2.75,-1.77,-1.35,-.86]
  ]}
}
export function checkLighting(name='classic'){
  if(name!=='classic'&&!Object.hasOwn(lightRigs,name))throw Error('请选择有效的 3D 布光')
  return name
}
// An offline HDR light tent. Reflections are prefiltered by Three.js for
// each roughness level. The background stays transparent for composition.
function lightTent(name){
  const w=512,h=w/2,pixels=new Uint16Array(w*h*4)
  const warm=name==='orbit'
  const rim=name==='rim'
  const panels=(rim?[
    [.93,.66,-.87,.33,.93,17,9,2.7],
    [-.87,.72,.31,.88,.16,3.15,3.1,2.95],
    [.27,-.82,.81,.47,.029,.98,.72,.55],
    [-.95,-.42,-.8,.14,.85,8,5.3,2.1],
    [-.05,.9,-.6,.82,.06,6.2,5.5,4.2]
  ]:[
    [-.81,.69,.75,.62,.37,5.2,5.7,6.2],
    [.95,.25,.27,.125,.74,2.4,3.2,5.7],
    [-.34,.07,-1,.08,.72,1.7,2.8,5.5],
    [.47,.89,-.65,.79,.14,...(warm?[15,5.1,1.12]:[6,5.9,5.2])],
    [-.61,-.46,.07,.72,.05,2.3,2.9,4.1],
    [.44,-.21,-.66,.61,.07,...(warm?[10,2.1,.32]:[3.6,3,2.5])]
  ]).map(([x,y,z,w,h,...radiance])=>{
    const dir=new T.Vector3(x,y,z).normalize()
    const right=new T.Vector3(z,0,-x).normalize()
    return {dir,right,up:new T.Vector3().crossVectors(dir,right),w,h,radiance}
  })
  const v=new T.Vector3(),color=[0,0,0]
  let at=0
  for(let i=0;i<h;i++){
    const latitude=((i+.5)/h-.5)*Math.PI
    const y=Math.sin(latitude),radius=Math.cos(latitude)
    for(let j=0;j<w;j++){
      const phi=((j+.5)/w-.5)*2*Math.PI
      v.set(radius*Math.cos(phi),y,radius*Math.sin(phi))
      const level=rim?.012:(warm?.019:.085)+Math.max(0,y)*(warm?.13:.33)
      color[0]=level*.81;color[1]=level*.9;color[2]=level
      for(const p of panels){
        const depth=v.dot(p.dir)
        if(depth<=0)continue
        const edge=Math.max(Math.abs(v.dot(p.right))/p.w,Math.abs(v.dot(p.up))/p.h)/depth
        const strength=1-T.MathUtils.smoothstep(edge,.87,1.07)
        for(let k=0;k<3;k++)color[k]+=p.radiance[k]*strength
      }
      for(let k=0;k<3;k++)pixels[at++]=T.DataUtils.toHalfFloat(color[k])
      pixels[at++]=0x3c00
    }
  }
  const map=new T.DataTexture(pixels,w,h,T.RGBAFormat,T.HalfFloatType)
  map.mapping=T.EquirectangularReflectionMapping
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}
async function createView(buffer,{lighting='classic'}={},baking=false){
  checkLighting(lighting)
  const {json}=glbInfo(buffer)
  if(baking)checkBakeSource(json)
  const loader=new GLTFLoader(new T.LoadingManager())
  let missingTexture=false
  loader.manager.onError=()=>{missingTexture=true}
  const {scene}=await loader.parseAsync(buffer,'')
  if(baking&&missingTexture)throw Error('有贴图无法读取，已取消烘焙')
  const group=new T.Group(),model=new T.Group(),world=new T.Scene()
  model.add(scene)
  group.add(model);world.add(group)
  const camera=new T.PerspectiveCamera(modelCamera.fov/60000,1,.01,10)
  camera.position.z=modelCamera.z/36000000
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
  const lamps=new T.Group(),environments=new Map()
  world.add(lamps)
  let last,preset
  function setLighting(name='classic'){
    checkLighting(name)
    if(name===preset)return
    const rig=lightRigs[name]
    for(const lamp of lamps.children)lamp.shadow?.dispose()
    lamps.clear()
    const studio=rig&&!rig.points
    if(studio){
      if(!environments.has(name))environments.set(name,lightTent(name))
      world.environment=environments.get(name)
      world.environmentIntensity=rig.environment
      renderer.toneMapping=T.ACESFilmicToneMapping
      renderer.toneMappingExposure=rig.exposure
    }else{
      world.environment=null
      renderer.toneMapping=T.NoToneMapping;renderer.toneMappingExposure=1
    }
    if(rig){
      const [r,g,b,power]=rig.ambient
      lamps.add(new T.AmbientLight(new T.Color(r,g,b),power))
      rig.lamps.forEach(([r,g,b,power,x,y,z],i)=>{
        const color=new T.Color(r,g,b)
        const light=rig.points?new T.PointLight(color,power*(x*x+y*y+z*z)):new T.DirectionalLight(color,power)
        light.position.set(x,y,z)
        if(studio&&!i){
          light.castShadow=true
          light.shadow.mapSize.set(1536,1536)
          Object.assign(light.shadow.camera,{left:-.48,right:.48,top:.48,bottom:-.48,near:.1,far:6})
          light.shadow.camera.updateProjectionMatrix()
          light.shadow.bias=-.00008;light.shadow.normalBias=.00065
        }
        lamps.add(light)
      })
    }else{
      const key=new T.DirectionalLight(0xfff5ed,2.5),rim=new T.DirectionalLight(0xd5e8ff,1.4)
      key.position.set(2,4,5);rim.position.set(-3,1,-2)
      lamps.add(new T.HemisphereLight(0xffffff,0xb3b3d4,2),key,rim)
    }
    renderer.shadowMap.enabled=!!studio
    renderer.shadowMap.type=T.PCFSoftShadowMap
    scene.traverse(node=>{
      if(node.isMesh)node.castShadow=node.receiveShadow=!!studio
    })
    preset=name
    const angles=last||[0,0,0]
    last=undefined
    draw(...angles)
  }
  function draw(yaw=0,pitch=0,roll=0){
    if(last&&last[0]===yaw&&last[1]===pitch&&last[2]===roll)return
    last=[yaw,pitch,roll]
    group.rotation.set(pitch,yaw,roll,'YXZ')
    renderer.render(world,camera)
  }
  // Keep the interactive drawing buffer small. Consume the full-sized frame
  // synchronously so a paused orbit needn't encode and decode another PNG.
  function atResolution(size,consume){
    if(!Number.isInteger(size)||size<256||size>4096)throw Error('3D 预览边长须为 256 到 4096 的整数')
    const gl=renderer.getContext()
    try{
      if(size!==previewSize){
        renderer.setSize(size,size,false)
        renderer.render(world,camera)
      }
      if(gl.isContextLost()||gl.drawingBufferWidth!==size||gl.drawingBufferHeight!==size)
        throw Error('设备无法生成当前尺寸的 3D 预览，请减小边长')
      return consume(renderer.domElement)
    }finally{
      if(size!==previewSize){
        renderer.setSize(previewSize,previewSize,false)
        renderer.render(world,camera)
      }
    }
  }
  function result(size=previewSize){
    const poster=atResolution(size,frame=>frame.toDataURL())
    if(!poster.startsWith('data:image/png;base64,'))throw Error('生成 3D 预览失败，请减小边长')
    return {poster,unit,offset:center.toArray().map(n=>Math.round(-n*unit*36000000)),
      ...(preset==='classic'?{}:{lighting:preset})}
  }
  function dispose(){
    for(const lamp of lamps.children)lamp.shadow?.dispose()
    for(const map of environments.values())map.dispose()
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
  try{setLighting(lighting)}catch(e){dispose();throw e}
  const viewer={canvas:renderer.domElement,draw,setLighting,dispose,atResolution,result,save:()=>orientedGlb(buffer,center,group.quaternion)}
  return {viewer,world,scene,camera,renderer}
}
export async function openModel(buffer,options){
  return (await createView(buffer,options)).viewer
}
export async function bakeLighting(buffer,options){
  const view=await createView(buffer,options,true)
  try{
    const {x,y,z}=options.rotation
    const k=Math.PI/180
    view.viewer.draw(y*k,x*k,z*k)
    return await bakeScene(view,options)
  }finally{view.viewer.dispose()}
}
export async function prepareModel(buffer,options){
  const viewer=await openModel(buffer,options)
  try{return viewer.result()}finally{viewer.dispose()}
}
