import createXAtlas from 'xatlas-wasm'

// The atlas belongs to this job. Terminating the worker cancels even a long
// native partitioning pass and frees the WebAssembly heap.
async function unwrap(meshes,size){
  const xatlas=await createXAtlas({wasmBinary:Uint8Array.from(atob(ATLAS_WASM),ch=>ch.charCodeAt(0))})
  const atlas=xatlas.createAtlas()
  try{
    let last=-1
    atlas.setProgressCallback((step,percent)=>{
      const weights=[4,8,32,59,63]
      const progress=Math.floor(weights[step]+percent*(weights[step+1]-weights[step])/100)
      if(progress>last)postMessage({progress:last=progress})
      return true
    })
    for(const mesh of meshes){
      const error=atlas.addMesh({...mesh,meshCountHint:meshes.length})
      if(error!==xatlas.AddMeshError.Success)throw Error('无法展开三角网格 · '+xatlas.addMeshErrorString(error))
    }
    atlas.generate({normalDeviationWeight:1.75,normalSeamWeight:1.65,fixWinding:true},
      {resolution:size,padding:Math.max(2,size/1024),bilinear:true})
    const {width,height,atlasCount,chartCount}=atlas
    if(atlasCount!==1||!width||!height||!chartCount)throw Error('没有可展开的表面，请检查网格或提高贴图尺寸')
    const surfaces=meshes.map(({positions,indices},i)=>{
      const out=atlas.getMesh(i),count=out.vertexCount
      const uv=new Float32Array(count*2),xref=new Uint32Array(count)
      for(let k=0;k<count;k++){
        const v=out.vertices[k]
        if(v.xref>=positions.length/3||!Number.isFinite(v.uv[0]+v.uv[1]))throw Error('网格的贴图坐标无效')
        xref[k]=v.xref
        uv[k*2]=v.uv[0]/width
        uv[k*2+1]=v.uv[1]/height
      }
      // A seam can split one vertex into several. It must not move any
      // triangle, change winding, or change material assignment.
      if(out.indices.length!==indices.length||out.indices.some((v,k)=>xref[v]!==indices[k]))
        throw Error('展开后网格不一致，已保留原模型')
      return {uv,xref,index:count<65535?new Uint16Array(out.indices):out.indices}
    })
    postMessage({result:{surfaces,chartCount}},surfaces.flatMap(s=>[s.uv.buffer,s.xref.buffer,s.index.buffer]))
  }finally{atlas.destroy()}
}

// Fill empty texels from the nearest island (two-pass Manhattan transform).
// Without this guard lower mip levels leak transparent black along UV seams.
function pad(bytes,size){
  const pixels=new Uint32Array(bytes.buffer),n=pixels.length
  const dist=new Uint16Array(n)
  let filled=0
  function copy(i,j){
    if(dist[j]+1<dist[i]){
      pixels[i]=pixels[j]
      dist[i]=dist[j]+1
    }
  }
  for(let i=0;i<n;i++){
    if(bytes[4*i+3]>=128){bytes[4*i+3]=255;filled++;continue}
    dist[i]=65535
    if(i%size)copy(i,i-1)
    if(i>=size)copy(i,i-size)
  }
  if(!filled)throw Error('烘焙贴图为空，请检查模型及显卡资源')
  for(let i=n-1;i>=0;i--){
    if(!dist[i])continue
    if((i+1)%size)copy(i,i+1)
    if(i<n-size)copy(i,i+size)
  }
  postMessage({result:{bytes,filled}},[bytes.buffer])
}
self.onmessage=async({data})=>{
  try{
    if(data.meshes)await unwrap(data.meshes,data.size)
    else pad(data.bytes,data.size)
  }catch(e){postMessage({error:e.message||'无法创建光照贴图'})}
}
