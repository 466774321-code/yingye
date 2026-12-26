const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {spawnSync}=require('node:child_process')
const {withStudio}=require('../scripts/browser.cjs')
const ok=msg=>console.log('✓',msg)

// Two instances of one indexed primitive, one non-indexed primitive and
// a glass parent. Interleaved colour data, no UVs, and no vertex normals.
function fixture(change=()=>{}){
  const xyz=[[-.55,-.4,0],[.55,-.4,0],[0,.62,0],[0,0,.75]]
  const bin=Buffer.alloc(4*16+12*2)
  for(const [i,point] of xyz.entries()){
    point.forEach((v,j)=>bin.writeFloatLE(v,i*16+4*j))
    bin.set([255,80+50*i,128,255],i*16+12)
  }
  const ids=[0,2,1,0,1,3,1,2,3,2,0,3]
  ids.forEach((v,i)=>bin.writeUInt16LE(v,64+2*i))
  const primitive={indices:2,attributes:{POSITION:0,COLOR_0:1},material:0}
  const model={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0,2,3]}],
    nodes:[{mesh:0,translation:[-1.3,0,0]},{mesh:1,translation:[.9,0,0]},{mesh:1,translation:[.8,0,0]},{mesh:2,translation:[0,.9,0]}],
    meshes:[{primitives:[{...primitive,material:1}]},{primitives:[primitive]},
      {primitives:[{attributes:{POSITION:3},material:0}]}],
    buffers:[{byteLength:bin.length}],
    bufferViews:[{buffer:0,byteLength:64,byteStride:16},{buffer:0,byteOffset:64,byteLength:24}],
    accessors:[{bufferView:0,componentType:5126,count:4,type:'VEC3',min:[-.55,-.4,0],max:[.55,.62,.75]},
      {bufferView:0,byteOffset:12,componentType:5121,normalized:true,type:'VEC4',count:4},
      {bufferView:1,componentType:5123,count:12,type:'SCALAR'},
      {bufferView:0,componentType:5126,count:3,type:'VEC3',min:[-.55,-.4,0],max:[.55,.62,0]}],
    materials:[{name:'Metal',doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[.9,.5,.13,1],metallicFactor:.55,roughnessFactor:.65}},
      {name:'Glass',doubleSided:true,alphaMode:'BLEND',pbrMetallicRoughness:{baseColorFactor:[1,1,1,.25]}}]}
  model.nodes[0].children=[1]
  change(model)
  const json=Buffer.from(JSON.stringify(model))
  const pad=Buffer.alloc((4-json.length%4)%4,32)
  const header=(...items)=>Buffer.from(new Uint32Array(items).buffer)
  return Buffer.concat([header(0x46546c67,2,28+json.length+pad.length+bin.length,json.length+pad.length,0x4e4f534a),
    json,pad,header(bin.length,0x004e4942),bin])
}
function readGlb(bytes){
  const n=bytes.readUInt32LE(12),json=JSON.parse(bytes.subarray(20,20+n)),bin=bytes.subarray(28+n)
  assert.equal(bytes.readUInt32LE(8),bytes.length)
  assert.equal(bytes.readUInt32LE(n+24),0x004e4942)
  const part=i=>{
    const v=json.bufferViews[i]
    return bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength)
  }
  const attr=i=>{
    const a=json.accessors[i],v=json.bufferViews[a.bufferView],data=part(a.bufferView)
    const width={VEC2:2,VEC3:3,SCALAR:1}[a.type]
    const stride={5123:2,5125:4,5126:4}[a.componentType]
    const fn={5123:'readUInt16LE',5125:'readUInt32LE',5126:'readFloatLE'}[a.componentType]
    return Array.from({length:a.count},(_,k)=>Array.from({length:width},(_,j)=>
      data[fn]((a.byteOffset||0)+k*(v.byteStride||width*stride)+j*stride)))
  }
  return {json,attr,part}
}

async function apiCheck(page){
  const source=fixture(),original=source.toString('base64')
  const result=await page.evaluate(async data=>{
    const options={lighting:'orbit',size:512,posterSize:360,strength:.82,rotation:{x:13,y:28,z:-7}}
    const model=await Yingye.loadModel(new Blob([modelBytes(data)]),options)
    const events=[]
    const baked=await Yingye.bakeModel(model,{...options,onProgress:e=>events.push(e)})
    // Same camera and two different rigs, using the pixels actually
    // rendered by the viewer. Ignore anti-aliased edges and the glass.
    async function measure(m){
      const v=await modelViewer(m)
      try{
        const c=canvasOf(360,360).getContext('2d',{willReadFrequently:true})
        drawPose(v,m.rotation)
        function pixels(rig){
          v.setLighting(rig)
          c.clearRect(0,0,360,360)
          c.drawImage(v.canvas,0,0,360,360)
          return c.getImageData(0,0,360,360).data
        }
        const a=pixels('classic'),b=pixels('material')
        let sum=0,count=0,low=255,high=0
        for(let i=0;i<a.length;i+=4)if(a[i+3]>245&&b[i+3]>245){
          count++
          for(let j=i;j<i+3;j++){
            sum+=Math.abs(a[j]-b[j])
            low=Math.min(low,b[j])
            high=Math.max(high,b[j])
          }
        }
        return {count,delta:sum/count/3,range:high-low}
      }finally{v.dispose()}
    }
    const before=await measure(model),after=await measure(baked)
    const turn=await Yingye.poseModel(baked,{...model.rotation,y:118})
    const reset=await Yingye.poseModel(turn,model.rotation)
    const restored=await Yingye.restoreModel(reset)
    const repeat=await Yingye.bakeModel(baked,{lighting:'rim'})
    const slides=[baked,turn].map((m,i)=>({id:'page'+i,type:'canvas',transition:'morph',layers:[
      {id:'object',type:'model3d',morph:'object',x:260,y:0,w:720,h:720,model:m}
    ]}))
    const p={name:'测试',slides},blob=await Yingye.exportPptx(p)
    const back=(await Yingye.importPptx(blob)).project,zip=await JSZip.loadAsync(blob)
    const files=zip.file(/\.glb$/)
    const xml=await zip.file('ppt/slides/slide1.xml').async('string')
    const audit=await Yingye.auditRoundTrip(p,blob)
    const old=back.slides[0].layers[0].model
    const fresh=await Yingye.loadModel(baked.data,{posterSize:360})
    const checked=[]
    for(const fn of [()=>Yingye.bakeModel(old),()=>Yingye.restoreModel(old),()=>Yingye.bakeModel(baked.data)]){
      try{await fn();checked.push(false)}catch(e){checked.push(/原始|原模型/.test(e.message))}
    }
    return {data:baked.data,meta:baked.bake,lighting:baked.lighting,events,before,after,identity:restored.data===data&&
      restored.poster===model.poster&&model.data===data&&!model.bake&&JSON.stringify(restored.rotation)===JSON.stringify(model.rotation),
      pose:reset.poster===baked.poster&&turn.poster!==baked.poster&&turn.data===baked.data,
      repeat:repeat.bake.original.data===data&&repeat.bake.lighting==='rim'&&repeat.data!==baked.data,
      single:files.length===1&&await files[0].async('base64')===baked.data&&xml.includes('<am3d:winViewport')&&
        !xml.includes('<am3d:raster')&&xml.includes('<am3d:ptLight')&&xml.includes('<mc:Fallback'),
      audit:audit.ok&&audit.cycles.length===2,back:old.data===baked.data&&old.bake.strength===.82&&!old.bake.original&&
        fresh.bake.lighting==='orbit'&&fresh.lighting==='material',checked}
  },original)
  assert.equal(result.lighting,'material')
  assert.equal(result.meta.meshes,3)
  assert.equal(result.meta.skipped,1)
  assert.equal(result.events[0].percent,0)
  assert.equal(result.events.at(-1).percent,100)
  assert.ok(result.events.every((e,i,a)=>!i||e.percent>=a[i-1].percent))
  const raw=readGlb(source),glb=readGlb(Buffer.from(result.data,'base64'))
  const {json}=glb
  const paint=json.materials.find(m=>m.name==='Metal'),pbr=paint.pbrMetallicRoughness
  assert.ok(json.materials.some(m=>m.name==='Glass'&&m.alphaMode==='BLEND'))
  assert.equal(json.images.length,1)
  const bytes=glb.part(json.images[0].bufferView)
  assert.equal(bytes.readUInt32BE(16),512)
  assert.equal(bytes.readUInt32BE(20),512)
  assert.ok(pbr.metallicFactor>0&&pbr.roughnessFactor>0&&paint.emissiveTexture.index===pbr.baseColorTexture.index)
  assert.ok(!json.asset.extras.yingyeBake.original)
  ok('无贴图、无顶点法线和交错颜色的 GLB 生成共享光照贴图，玻璃父级保留透明，金属保留实时反射')
  const surfaces=json.meshes.flatMap(m=>m.primitives).filter(p=>json.materials[p.material].name===paint.name)
  assert.equal(surfaces.length,3)
  const expected=raw.attr(2).map(([i])=>raw.attr(0)[i])
  const maps=[]
  for(const p of surfaces){
    const points=glb.attr(p.attributes.POSITION),idx=glb.attr(p.indices)
    assert.deepEqual(idx.map(([i])=>points[i]),idx.length===3?raw.attr(3):expected)
    const uv=glb.attr(p.attributes.TEXCOORD_0)
    assert.ok(uv.flat().every(n=>n>=0&&n<=1))
    if(idx.length>3)maps.push(uv)
  }
  assert.equal(maps.length,2)
  assert.notDeepEqual(maps[0],maps[1])
  ok('有无索引两种网格逐三角面比对位置和绕序，相同几何的不同实例分配独立坐标')
  const {before,after}=result
  assert.ok(before.count>1000&&before.count===after.count&&after.range>75&&after.delta<before.delta*.65,
    JSON.stringify({before,after}))
  ok('实际渲染的模型轮廓不变，换灯后的 RGB 差值下降且保留材质明暗')
  assert.ok(result.identity&&result.pose&&result.repeat)
  ok('旋转复位后预览一致，换灯重新烘焙始终读取原 GLB，恢复后原始字节和预览不变')
  assert.ok(result.single&&result.audit&&result.back&&result.checked.every(Boolean))
  ok('两页共用一个原生 GLB，固定视口、灯光和兼容图完整，两轮回读后识别已烘焙文件并阻止叠加')
}

async function rejectionChecks(page){
  const bad=[
    d=>{d.images=[{uri:'https://example.invalid/no.png'}]},
    d=>{d.animations=[{}]},
    d=>{d.skins=[{}]},
    d=>{d.meshes[0].primitives[0].targets=[{}]},
    d=>d.scenes.push({nodes:[]}),
    d=>{d.extensionsUsed=['KHR_draco_mesh_compression']},
    d=>{d.materials[0].alphaMode='BLEND'}
  ].map(fn=>fixture(fn).toString('base64'))
  const checks=await page.evaluate(async({data,bad})=>{
    const api=Yingye,events=[]
    for(const options of [{size:4095},{size:'2048'},{strength:1},{strength:0},{strength:NaN},{lighting:'material'},{posterSize:70},{rotation:{x:9999}}]){
      try{await api.bakeModel(data,options);events.push('')}catch(e){events.push(e.message)}
    }
    for(const input of bad){
      try{await api.bakeModel(input);events.push('')}catch(e){events.push(e.message)}
    }
    const aborted=[]
    for(const stage of ['load','unwrap','pack']){
      const controller=new AbortController()
      try{
        await api.bakeModel(data,{size:512,signal:controller.signal,onProgress:m=>{
          if(m.stage===stage&&(m.stage!=='unwrap'||m.percent>=8))controller.abort()
        }})
        aborted.push(false)
      }catch(e){aborted.push(e.name==='AbortError')}
    }
    const job=await api.bakeModel(data,{size:512})
    const broken=['original','strength','size','rotation'].map(key=>{
      const model={...job,bake:{...job.bake,[key]:null}}
      return !!api.validate({name:'无效烘焙记录',slides:[{type:'canvas',layers:[{type:'model3d',model,x:0,y:0,w:720,h:720}]}]}).length
    })
    return {events,aborted,broken,settings:api.capabilities('pptx').modelBake}
  },{data:fixture().toString('base64'),bad})
  assert.ok(checks.events.every(Boolean)&&checks.broken.every(Boolean))
  assert.match(checks.events.at(-1),/不透明/)
  assert.ok(checks.aborted.every(Boolean))
  assert.deepEqual(checks.settings.sizes,[512,1024,2048,4096])
  ok('拒绝无效参数、损坏的烘焙记录、外链、动画、压缩网格和全透明模型，载入、展开和打包均可取消后再试')
}

async function editorChecks(page,dir){
  await page.evaluate(()=>Yingye.preview({name:'烘焙',slides:[{type:'canvas',layers:[]}]}))
  await page.click('[data-menu="more"]')
  const [picker]=await Promise.all([page.waitForEvent('filechooser'),page.click('#bakeGlb')])
  await picker.setFiles(path.join(dir,'original.glb'))
  await page.locator('#bakeDialog').waitFor()
  const ready=async()=>{
    await page.locator('#applyBake:enabled,#bakeStatus[data-error]').first().waitFor()
    assert.ok(await page.locator('#applyBake').isEnabled(),await page.textContent('#bakeStatus'))
  }
  await ready()
  const canvases=()=>page.evaluate(()=>Array.from(document.querySelectorAll('#bakePair canvas'),c=>c.toDataURL()))
  const start=await canvases()
  assert.equal(start.length,2)
  const rect=await page.locator('#bakeAfter').boundingBox()
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x+87,y+21,{steps:3})
  await page.mouse.up()
  assert.ok((await canvases()).every((v,i)=>v!==start[i]))
  await page.click('#bakeReset')
  assert.ok((await canvases()).every((v,i)=>v===start[i]))
  const [file]=await Promise.all([page.waitForEvent('download'),page.click('#saveBaked')])
  await file.saveAs(path.join(dir,'ui.glb'))
  await page.click('#applyBake')
  const baked=await page.evaluate(()=>slideNow().layers[0].model.data)
  assert.equal(fs.readFileSync(path.join(dir,'ui.glb'),'base64'),baked)
  ok('编辑器从文件选择器自动烘焙，双预览同步旋转和逐像素复位，下载的 GLB 与页面实际使用的模型一致')
  await page.getByText('复制本页并旋转 90°',{exact:true}).click()
  const edit=page.getByText('调整烘焙与恢复原材质',{exact:true})
  await page.locator('#count').filter({hasText:'2'}).waitFor()
  await edit.click()
  await ready()
  await page.selectOption('#bakeSize','512')
  assert.equal(await page.locator('#applyBake').isDisabled(),true)
  await page.selectOption('#bakeLight','rim')
  await page.click('#runBake')
  await ready()
  await page.check('#bakeSync')
  await page.click('#applyBake')
  await page.locator('#bakeDialog').waitFor({state:'hidden'})
  const read=()=>page.evaluate(()=>project.slides.map(s=>{
    const m=s.layers[0].model
    return {data:m.data,y:m.rotation.y,light:m.bake?.lighting,size:m.bake?.size}
  }))
  const same=await read()
  assert.equal(same.length,2)
  assert.ok(same.every((m,i)=>m.data===same[0].data&&m.data!==baked&&m.y===90*i&&m.light==='rim'&&m.size===512))
  await edit.click()
  await ready()
  await page.check('#bakeSync')
  await page.click('#bakeOriginal')
  await page.locator('#bakeDialog').waitFor({state:'hidden'})
  assert.ok((await read()).every((m,i)=>m.data===fixture().toString('base64')&&m.y===90*i&&!m.light))
  await page.click('#undo')
  assert.ok(JSON.stringify(await read())===JSON.stringify(same))
  ok('修改设置使旧预览失效，两个不同朝向共用新 GLB，批量恢复原材质可整步撤销')
}
async function main(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'yingye-bake-'))
  try{
    const input=path.join(dir,'original.glb'),output=path.join(dir,'ready.glb')
    fs.writeFileSync(input,fixture())
    await withStudio(async page=>{
      await apiCheck(page)
      await rejectionChecks(page)
      await editorChecks(page,dir)
    })
    const cli=(...args)=>spawnSync(process.execPath,[path.resolve(__dirname,'../scripts/bake.cjs'),input,...args],{encoding:'utf8'})
    assert.ok(cli(input).status!==0&&fs.readFileSync(input).equals(fixture()))
    const proc=cli(output,'--project','--size=512','--lighting=rim','--strength=0.75')
    assert.equal(proc.status,0,proc.stderr)
    const json=JSON.parse(fs.readFileSync(path.join(dir,'ready.json'),'utf8'))
    const model=json.slides[0].layers[0].model
    assert.ok(model.data===fs.readFileSync(output,'base64')&&model.bake.original.data===fixture().toString('base64'))
    assert.equal(model.bake.strength,.75)
    ok('命令行生成 GLB 和可恢复工程，禁止覆盖输入文件')
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1})
