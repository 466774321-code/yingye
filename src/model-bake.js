import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'

// Only a static surface can keep a light map through every pose. Never
// silently flatten a rig, an animation, or alternate scenes on export.
export function checkBakeSource(json){
  if(json.asset?.extras?.yingyeBake)throw Error('这份 GLB 已烘焙，请使用保存有原模型的映页工程或重新导入原始 GLB')
  if(json.skins?.length||json.animations?.length||json.meshes?.some(m=>m.primitives.some(p=>p.targets?.length)))
    throw Error('骨骼、变形和动画模型请保留原材质，光照烘焙仅支持静态模型')
  if(json.scenes?.length!==1)throw Error('光照烘焙需要单场景 GLB')
  const materials=['clearcoat','dispersion','ior','sheen','specular','transmission','iridescence',
    'anisotropy','unlit','volume','emissive_strength']
  const supported=new Set(['KHR_texture_transform','KHR_mesh_quantization',...materials.map(k=>'KHR_materials_'+k)])
  const extension=[...json.extensionsUsed||[],...json.extensionsRequired||[]].find(k=>!supported.has(k))
  if(extension)throw Error('该 GLB 使用了暂不支持烘焙的扩展 '+extension+'，请保留原模型')
}

function runWorker(worker,message,transfer,signal,progress){
  return new Promise((resolve,reject)=>{
    signal?.throwIfAborted()
    function end(fn,value){
      worker.onmessage=worker.onerror=null
      signal?.removeEventListener('abort',cancel)
      fn(value)
    }
    function cancel(){end(reject,signal.reason)}
    signal?.addEventListener('abort',cancel,{once:true})
    worker.onerror=e=>{e.preventDefault();end(reject,Error('贴图计算中断，请降低分辨率或简化网格'))}
    worker.onmessage=({data})=>{
      if(data.error)return end(reject,Error(data.error))
      if(data.result)return end(resolve,data.result)
      try{progress(data.progress)}catch(e){end(reject,e)}
    }
    try{worker.postMessage(message,transfer)}catch(e){end(reject,e)}
  })
}

// Read through BufferAttribute instead of assuming a packed Float32Array.
// Interleaved, normalized, non-indexed and instanced node references all
// receive separate light map coordinates in their actual world positions.
function surfaceOf(mesh){
  let g=mesh.geometry
  if(!g.attributes.normal){
    g=g.index?g.toNonIndexed():g.clone()
    g.computeVertexNormals()
  }
  const {position,normal}=g.attributes,count=position.count
  const indices=g.index?new Uint32Array(g.index.array):Uint32Array.from({length:count},(_,i)=>i)
  if(!count||normal.count!==count||!indices.length||indices.length%3||indices.some(i=>i>=count))
    throw Error('无效的三角网格，已保留原模型')
  const positions=new Float32Array(3*count),normals=new Float32Array(3*count)
  const v=new T.Vector3(),matrix=new T.Matrix3().getNormalMatrix(mesh.matrixWorld)
  for(let i=0;i<count;i++){
    v.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld).multiplyScalar(100).toArray(positions,3*i)
    v.fromBufferAttribute(normal,i).applyNormalMatrix(matrix).toArray(normals,3*i)
  }
  if(!positions.every(Number.isFinite)||!normals.every(Number.isFinite))throw Error('网格含有无效的顶点或法线')
  return {mesh,g,material:mesh.material,input:{positions,normals,indices}}
}

function remap({g},{index,xref,uv}){
  const out=new T.BufferGeometry()
  for(const [name,attr] of Object.entries(g.attributes)){
    if(!/^(position|normal|tangent|color|uv[0-3]?)$/.test(name))continue
    const width=attr.itemSize,data=new Float32Array(xref.length*width)
    for(let i=0;i<xref.length;i++)for(let j=0;j<width;j++)data[i*width+j]=attr.getComponent(xref[i],j)
    out.setAttribute(name,new T.BufferAttribute(data,width))
  }
  out.setIndex(new T.BufferAttribute(index,1))
  out.setAttribute('bakeUv',new T.BufferAttribute(uv,2))
  return out
}

// Derivatives in a UV-space render do not have the same handedness as a
// camera render. Build the tangent frame from the original normal map UVs
// and store it in the GLB so the host need not guess it at run time.
function addTangents(g,map){
  const {normal,tangent}=g.attributes
  if(!map||tangent)return
  const coords=g.attributes[map.channel?'uv'+map.channel:'uv']
  if(!coords)throw Error('原始法线贴图缺少坐标')
  const original=g.attributes.uv
  g.setAttribute('uv',coords)
  g.computeTangents()
  if(original)g.setAttribute('uv',original)
  else g.deleteAttribute('uv')
  const attr=g.attributes.tangent,n=new T.Vector3(),v=new T.Vector3()
  for(let i=0;i<attr.count;i++){
    if(v.fromBufferAttribute(attr,i).lengthSq()>.99)continue
    n.fromBufferAttribute(normal,i)
    if(Math.abs(n.x)>.9)v.set(0,1,0)
    else v.set(1,0,0)
    v.cross(n).normalize()
    attr.setXYZW(i,v.x,v.y,v.z,1)
  }
}

// The model is inside a sphere of diameter .88. Capture depth along a
// Fibonacci sphere into 16 tiles for cosine-weighted ambient occlusion. The
// real shadow from the selected key light is computed separately by Three.
function occlusionViews({renderer,world}){
  const size=2048
  const target=new T.WebGLRenderTarget(size,size,{depthTexture:new T.DepthTexture(size,size)})
  const depth=new T.MeshDepthMaterial({side:T.DoubleSide,colorWrite:false})
  const camera=new T.OrthographicCamera(-.5,.5,.5,-.5,.5,1.5)
  const matrices=[],lights=[]
  const shadows=renderer.shadowMap.enabled
  try{
    world.overrideMaterial=depth
    renderer.shadowMap.enabled=false
    renderer.setRenderTarget(target)
    renderer.clear()
    renderer.autoClear=false
    for(let i=0;i<16;i++){
      const y=(i+.5)/8-1,r=Math.sqrt(1-y*y),a=i*2.39996323
      camera.position.set(r*Math.cos(a),y,r*Math.sin(a))
      camera.lookAt(0,0,0)
      renderer.setViewport(i%4*512,Math.floor(i/4)*512,512,512)
      renderer.render(world,camera)
      matrices.push(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
      lights.push(camera.position.clone())
    }
    return {target,matrices,lights}
  }catch(e){target.dispose();throw e}
  finally{
    renderer.setRenderTarget(null)
    renderer.autoClear=true
    renderer.shadowMap.enabled=shadows
    world.overrideMaterial=null
    depth.dispose()
  }
}

const occlusionShader=`
varying vec3 bakePosition;
uniform sampler2D bakeDepth;
uniform mat4 bakeMatrices[16];
uniform vec3 bakeLights[16];
float visibility(vec3 n) {
  vec3 point = bakePosition + n * .002;
  float covered = 0., weight = .0001;
  for (int i = 0; i < 16; i++) {
    float w = max(dot(bakeLights[i],n),0.);
    vec3 p = (bakeMatrices[i] * vec4(point,1.)).xyz * .5 + .5;
    vec2 tile = vec2(i % 4, i / 4);
    float gap = p.z - texture2D(bakeDepth, (p.xy + tile) * .25).x;
    covered += w * smoothstep(.001,.005,gap) * (1. - smoothstep(.02,.19,gap));
    weight += w;
  }
  return 1. - .64 * covered / weight;
}
`

// Keep the physical material's textures, lights, environment filtering,
// normal and shadow calculations. Only the final projection is into UV space.
// The bake camera looks down -Z, so view and world normal axes coincide.
function paintMaterial(source,ao){
  const material=source.clone()
  if(material.normalMap)material.normalScale.y=material.normalScale.x
  Object.assign(material,{side:T.DoubleSide,depthTest:false,depthWrite:false,flatShading:false})
  material.onBeforeCompile=shader=>{
    shader.uniforms.bakeDepth={value:ao.target.depthTexture}
    shader.uniforms.bakeMatrices={value:ao.matrices}
    shader.uniforms.bakeLights={value:ao.lights}
    shader.vertexShader='attribute vec2 bakeUv; varying vec3 bakePosition;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',`#include <project_vertex>
        bakePosition = (modelMatrix * vec4(transformed,1.)).xyz;
        gl_Position = vec4(bakeUv.x*2.-1.,1.-bakeUv.y*2.,0.,1.);`)
    // UV winding is unrelated to which side of the physical surface is lit.
    const normals=T.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0','1.0')
    const lights=T.ShaderChunk.lights_fragment_begin.replace('vec3 geometryClearcoatNormal',`
      float facing = dot(geometryViewDir,geometryNormal);
      geometryViewDir = normalize(mix(geometryNormal,geometryViewDir,smoothstep(.0,.34,facing)));
      vec3 geometryClearcoatNormal`)
    shader.fragmentShader=occlusionShader+shader.fragmentShader
      .replace('#include <normal_fragment_begin>',normals)
      .replace('#include <lights_fragment_begin>',lights)
      .replace('#include <opaque_fragment>',`
        vec3 glint = reflectedLight.directSpecular + .42*reflectedLight.indirectSpecular;
        outgoingLight = max(vec3(0.),outgoingLight - glint*mix(.74,.14,smoothstep(.0,.4,facing)));
        outgoingLight = mix(totalEmissiveRadiance,outgoingLight,visibility(normalize(vNormal)));
        #include <opaque_fragment>`)
  }
  return material
}

// Use one sRGB atlas for both stable radiance and live PBR shading. The two
// factors are linear. Keep the original normal and metal/roughness textures
// on their own coordinates. Vertex colours are already in the baked image.
function finishSurfaces(parts,canvas,strength){
  const atlas=new T.CanvasTexture(canvas)
  atlas.flipY=false
  atlas.colorSpace=T.SRGBColorSpace
  atlas.name='Yingye Light Map'
  const materials=new Map()
  for(const {mesh,material:src} of parts){
    const g=mesh.geometry,uv=g.attributes.bakeUv
    const channels=[...new Set([src.normalMap,src.metalnessMap,src.roughnessMap].filter(Boolean).map(m=>m.channel))]
    const coords=channels.map(i=>g.attributes[i?'uv'+i:'uv'])
    for(const key of Object.keys(g.attributes)){
      if(!['position','normal',...(src.normalMap?['tangent']:[])].includes(key))g.deleteAttribute(key)
    }
    g.setAttribute('uv',uv)
    coords.forEach((v,i)=>{
      if(!v)throw Error('原始法线或金属贴图缺少坐标')
      g.setAttribute('uv'+(i+1),v)
    })
    if(!materials.has(src)){
      const metal=Math.min(.78,src.metalness*.95)
      const live=Math.min(1,(1-strength)*(1.1+.48*metal))
      const pbr=new T.MeshStandardMaterial({
        name:src.name,side:src.side,map:atlas,emissiveMap:atlas,
        color:new T.Color(live,live,live),emissive:new T.Color(strength,strength,strength),
        metalness:metal,roughness:Math.max(.33,src.roughness),normalScale:src.normalScale.clone()
      })
      const maps=new Map()
      for(const key of ['normalMap','metalnessMap','roughnessMap']){
        const map=src[key]
        if(!map)continue
        if(!maps.has(map)){
          const copy=map.clone()
          copy.channel=channels.indexOf(map.channel)+1
          maps.set(map,copy)
        }
        pbr[key]=maps.get(map)
      }
      materials.set(src,pbr)
    }
    mesh.material.dispose()
    mesh.material=materials.get(src)
  }
}

async function renderAtlas(view,parts,worker,{size,signal,progress}){
  const {renderer,world,camera}=view
  const gl=renderer.getContext()
  if(size>renderer.capabilities.maxTextureSize)throw Error('贴图超过显卡上限，请降低分辨率')
  const ao=occlusionViews(view)
  try{
    progress(72)
    const paints=new Map()
    for(const {mesh,material} of parts){
      if(!paints.has(material))paints.set(material,paintMaterial(material,ao))
      mesh.material=paints.get(material)
    }
    renderer.setSize(size,size,false)
    renderer.render(world,camera)
    if(gl.isContextLost()||gl.drawingBufferWidth!==size||gl.drawingBufferHeight!==size)
      throw Error('设备无法烘焙当前尺寸，请降低分辨率')
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=size
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    ctx.drawImage(renderer.domElement,0,0)
    const pixels=ctx.getImageData(0,0,size,size).data
    progress(80)
    const {bytes}=await runWorker(worker,{bytes:pixels,size},[pixels.buffer],signal,progress)
    ctx.putImageData(new ImageData(bytes,size,size),0,0)
    return canvas
  }finally{ao.target.dispose()}
}

export async function bakeScene(view,options){
  const {scene}=view
  const {size,lighting,strength,rotation,signal,progress}=options
  progress(4)
  const parts=[],skipped=[]
  scene.traverse(node=>{
    if(!node.isMesh&&!node.isLine&&!node.isPoints)return
    const m=node.material
    if(!node.isMesh||!m.isMeshStandardMaterial||m.transparent||m.alphaTest||m.transmission){
      skipped.push(m)
      return
    }
    parts.push(surfaceOf(node))
  })
  if(!parts.length)throw Error('模型没有可烘焙的不透明 PBR 表面。透明、镂空和无光照材质将保留原样')
  const url=URL.createObjectURL(new Blob([ATLAS_WORKER],{type:'text/javascript'}))
  let worker,canvas
  try{
    worker=new Worker(url)
    const meshes=parts.map(p=>p.input)
    const arrays=meshes.flatMap(m=>[m.positions.buffer,m.normals.buffer,m.indices.buffer])
    const {surfaces,chartCount}=await runWorker(worker,{meshes,size},arrays,signal,progress)
    progress(64)
    parts.forEach((part,i)=>{
      part.mesh.geometry.dispose()
      part.mesh.geometry=remap(part,surfaces[i])
      addTangents(part.mesh.geometry,part.material.normalMap)
    })
    // Hide materials, not nodes. A glass parent may have opaque children.
    for(const m of skipped)m.visible=false
    canvas=await renderAtlas(view,parts,worker,options)
    progress(86)
    for(const m of skipped)m.visible=true
    finishSurfaces(parts,canvas,strength)
    const bake={version:1,lighting,size,strength,rotation,meshes:parts.length,skipped:skipped.length,charts:chartCount}
    const exporter=new GLTFExporter()
    exporter.register(writer=>({afterParse(){writer.json.asset.extras={yingyeBake:bake}}}))
    const buffer=await exporter.parseAsync(scene,{binary:true,onlyVisible:false})
    progress(93)
    return {buffer,bake}
  }finally{
    worker?.terminate()
    URL.revokeObjectURL(url)
    if(canvas)canvas.width=canvas.height=1
    for(const {g,material} of parts){
      g.dispose()
      for(const value of Object.values(material))if(value?.isTexture)value.dispose()
      material.dispose()
    }
  }
}
