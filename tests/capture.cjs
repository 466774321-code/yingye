const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const assert=require('node:assert/strict')
const {capturePowerPoint,validateCapture,saveCapture}=require('../scripts/capture.cjs')
const {proofArgs}=require('../scripts/proof.cjs')
const {withStudio,exportPptx,writeBlob}=require('../scripts/browser.cjs')
async function test(folder){
  const input=path.join(folder,'deck.pptx'),dir=path.join(folder,'screens')
  const files=[0,1].map(i=>path.join(folder,i+'.png'))
  await withStudio(async page=>{
    await page.evaluate(()=>Yingye.preview(clickStudy))
    await exportPptx(page,input)
    for(const i of [0,1])await writeBlob(page,files[i],id=>Yingye.renderSlide(undefined,id),i)
    await writeBlob(page,path.join(folder,'scaled.png'),()=>Yingye.renderSlide(undefined,0,{width:640}))
    const result=await page.evaluate(async()=>{
      const api=Yingye
      const layer={id:'art',type:'text',warp:'textPlain',text:'CHECK',size:88,color:'#112233',x:90,y:80,w:600,h:148}
      const p={name:'test',slides:[{id:'one',type:'canvas',layers:[layer]}]}
      const blank=await api.renderSlide({name:'empty',slides:[{type:'canvas',layers:[]}]})
      const full=await api.renderSlide(p)
      const mk=async(blob,images)=>({
        evidence:{version:1,application:'test',build:'A',environment:{fontSet:'test'},method:'renderSlide',width:1280,height:720,
          count:images.length,fingerprint:await api.revision(blob),
          screens:await Promise.all(images.map(async(v,index)=>({index,file:index+'.png',sha256:await api.revision(await (await fetch(v)).blob())})))},
        count:images.length,read:i=>images[i]
      })
      async function refine(variant){
        let saved
        const res=await api.refineExport(p,async(blob,{phase})=>{
          if(phase==='baseline'){saved=blob;return mk(blob,[blank])}
          if(variant==='interrupted')throw Error('故意中断')
          const frames=await mk(blob,phase==='trial'?[blank,full]:[full])
          if(phase==='verify'&&variant==='other')frames.evidence.build='B'
          if(phase==='verify'&&variant==='stale')frames.read=()=>blank
          return frames
        },{requireEvidence:true})
        return [res.blob===saved,res.report.patches.length,!!res.report.interrupted]
      }
      const blocked={...p,delivery:{requires:[{slideId:'one',objectId:'art',ability:'editText'}]}}
      const protectedReport=await api.compareExport(blocked,0,blank,{includeDiff:false})
      const overlap=structuredClone(p)
      overlap.slides[0].layers.push({...layer,id:'above',x:94})
      const compared=await api.compareExport(overlap,0,blank,{includeDiff:false})
      const safe=await api.refineExport(overlap,()=>[blank])
      let missing=false
      try{await api.refineExport(p,()=>[blank],{requireEvidence:true})}catch(e){missing=/EVIDENCE_MISMATCH/.test(e.message)}
      return {protectedReport,compared,missing,skip:safe.report.trials.length,pass:await refine('good'),fail:await refine('interrupted'),
        changed:await refine('other'),stale:await refine('stale')}
    })
    assert.equal(result.protectedReport.suggestions.length,0)
    assert.equal(result.compared.objects[0].confidence,'ambiguous')
    assert.equal(result.skip,0)
    assert.ok(result.missing)
    assert.deepEqual(result.pass,[false,1,false])
    for(const bad of [result.changed,result.stale,result.fail])assert.deepEqual(bad,[true,0,true])
    console.log('✓ 受保护和叠层文字不自动转图，复测中断、错软件和截图替换均返回原始文件')
  })
  const manifest=path.join(dir,'manifest.json')
  const host={application:'Test harness',build:'A',method:'renderSlide',environment:{fontSet:'fixture'}}
  const data=saveCapture(input,files,dir,host)
  const {evidence:m,shots}=data
  assert.deepEqual(validateCapture(input,manifest,2,m),data)
  assert.equal(m.actions,'NOT_RUN')
  for(const bad of [{build:'B'},{environment:{fontSet:'other'}},{method:'screen'}]){
    assert.throws(()=>validateCapture(input,manifest,2,{...m,...bad}),/环境发生/)
  }
  assert.throws(()=>validateCapture(input,manifest,3),/页数/)
  for(const patch of [{screens:[...m.screens].reverse()},{fingerprint:'stale'},{width:100},
    {screens:m.screens.map(r=>({...r,slideId:1}))},{screens:m.screens.map(r=>({...r,file:'../'+r.file}))}]){
    fs.writeFileSync(manifest,JSON.stringify({...m,...patch}))
    assert.throws(()=>validateCapture(input,manifest,2),/EVIDENCE_MISMATCH/)
  }
  fs.writeFileSync(manifest,JSON.stringify(m))
  fs.unlinkSync(shots[0])
  assert.throws(()=>validateCapture(input,manifest,2),/缺少截图/)
  fs.copyFileSync(shots[1],shots[0])
  assert.throws(()=>validateCapture(input,manifest,2),/内容或尺寸/)
  fs.copyFileSync(path.join(folder,'scaled.png'),shots[0])
  assert.throws(()=>validateCapture(input,manifest,2),/内容或尺寸/)
  fs.copyFileSync(files[0],shots[0]);fs.copyFileSync(files[0],path.join(dir,'stale.png'))
  assert.throws(()=>validateCapture(input,manifest,2),/多余截图/)
  console.log('✓ 静态采集核对指纹、环境、页序、重复 ID、尺寸与文件内容，拒绝缺页和多余截图')
  assert.ok(proofArgs([input,dir,'--powerpoint','--refine']).powerpoint)
  assert.throws(()=>proofArgs([input,dir,'--powerpoint','--screens='+dir]))
  if(process.platform!=='win32'){
    const dest=path.join(folder,'powerpoint')
    await assert.rejects(capturePowerPoint(input,dest),/HOST_NOT_RUN/)
    assert.ok(!fs.existsSync(dest))
  }
  console.log('✓ PowerPoint 采集与手工截图互斥，缺少 Windows 不生成成功记录')
}
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'yy-evidence-'))
test(tmp).catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}))
