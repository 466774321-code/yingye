const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {spawnSync}=require('node:child_process')
const {withStudio}=require('../scripts/browser.cjs')
const {stageOutput}=require('../scripts/output.cjs')
const dir=path.resolve('.build/test/delivery'),out=f=>path.join(dir,f)
const ok=title=>console.log('✓',title)
fs.mkdirSync(dir,{recursive:true})
async function main(page){
  const run=fn=>page.evaluate(fn)
  const info=await run(()=>{
    const api=Yingye,raw={name:'A',slides:[{type:'canvas',layers:[{type:'rect',x:0,y:0,w:100,h:100}]}]}
    const prepared=api.prepareProject(raw)
    const html=api.parse('<article data-id="test"><div data-id="body" style="font-size:24px;width:220px">正文标题</div></article>')
    const catalog=api.capabilities()
    catalog.interactions.items.properties.mode.const='changed'
    const plan=api.planExport(html)
    return {raw,prepared,second:api.prepareProject(raw),third:api.prepareProject(prepared),catalog:api.capabilities(),sources:plan.pages[0].sources,
      outputs:plan.pages[0].objects.map(o=>o.objectId)}
  })
  assert.equal(info.raw.slides[0].layers[0].id,undefined)
  assert.ok(info.prepared.slides[0].layers[0].id)
  assert.deepEqual(info.prepared,info.second)
  assert.deepEqual(info.prepared,info.third)
  assert.equal(info.catalog.interactions.items.properties.mode.const,'once')
  assert.ok(info.sources.find(n=>n.id==='body')?.outputs.some(id=>info.outputs.includes(id)))
  ok('准备工程时固定匿名对象标识，HTML 来源可追溯，能力表独立复制')
  const reports=await run(async()=>{
    const api=Yingye,p=structuredClone(clickStudy)
    p.slides[0].layers.push(
      {id:'web',type:'webview',x:16,y:240,w:400,h:180,html:'<b>secretmarkup</b>',javascript:'void "secretcode"'},
      {id:'url',type:'webview',x:590,y:240,w:400,h:180,url:'https://example.org/?secret=xy'},
      {id:'graph',type:'chart',x:200,y:200,w:480,h:240,data:[['甲',2],['乙',0]]},
      {id:'formula',type:'formula',x:300,y:440,w:200,h:60,formula:'x^2'},
      {id:'table',type:'table',x:400,y:230,w:500,h:180,rows:[['A','B'],['1','2']]})
    p.slides[0].layers[0].jump='independent';p.slides[1].layers[0].jump='reveal'
    window.mixed=p
    const strict={requireInteractive:true}
    const need=ability=>[{slideId:'reveal',objectId:'title',ability}]
    const list=[{},strict,{requires:need('editText')},{requires:need('editShape')},
      {target:'viewer'},{target:'officeBundle',...strict},{target:'officeBundle',allowExternalRuntime:false},
      {target:'interactiveHtml',offline:true},{target:'interactiveHtml',requires:[{slideId:'reveal',objectId:'web',ability:'runWeb'}]}]
    const plans=list.map(o=>api.planExport(p,o))
    const messages=[]
    for(const operation of [
      ()=>api.exportPptx(p,strict),()=>api.exportViewer(p,strict),
      ()=>api.exportPdf({...p,delivery:{requires:need('editText')}}),()=>api.exportPptx(p,{mode:'visual',requires:[{slideId:'reveal',objectId:'graph',ability:'editData'}]}),
      ()=>api.planExport({...p,delivery:{requireInteractiv:true}})]){
      try{await operation();messages.push('')}catch(e){messages.push(e.message)}
    }
    return {messages,plans}
  })
  assert.deepEqual(reports.plans.map(p=>p.canExport),[true,false,true,false,true,true,false,false,true])
  assert.equal(reports.plans[0].summary.posters,2)
  assert.equal(reports.plans[5].summary.online,1)
  assert.doesNotMatch(JSON.stringify(reports),/secretmarkup|secretcode|secret=xy/)
  assert.ok(reports.messages.every(Boolean),reports.messages.join(' / '))
  assert.match(reports.messages[0],/第 1 页 web/)
  ok('混合演示区分网页运行、封面、网络和依赖，强制要求失败时按对象拒绝')
  const result=await run(async()=>{
    const api=Yingye,p=window.mixed,plan=api.planExport(p,{target:'officeBundle'})
    const file=await api.exportPptx(p,{office:{},requireInteractive:true})
    const report=await api.verifyExport(file,{plan})
    const evidence={application:'test',build:'1',fingerprint:report.fingerprint,count:2,screens:[{index:0,file:'a.png'},{index:1,file:'b.png'}]}
    const matched=await api.verifyExport(file,{plan,evidence})
    const zip=await JSZip.loadAsync(file)
    const a='ppt/slides/slide1.xml',xml=await zip.file(a).async('string')
    zip.file(a,xml.replace('evt="onClick"','evt="onMouseOver"').replace('key="title"','key="different"'))
    const rel='ppt/slides/_rels/slide2.xml.rels'
    zip.file(rel,(await zip.file(rel).async('string')).replace('slide1.xml','slide2.xml'))
    zip.remove(Object.keys(zip.files).find(k=>k.endsWith('.xlsx')))
    zip.file('ppt/webextensions/webextension1.xml','<bad/>')
    const changed=await api.verifyExport(await zip.generateAsync({type:'blob'}),{plan,evidence})
    return {errors:report.errors,host:report.host,matched:matched.host,bad:changed.errors,wrong:changed.host}
  })
  assert.deepEqual(result.errors,[])
  assert.equal(result.host.status,'HOST_NOT_RUN')
  assert.equal(result.matched.status,'STATIC_CAPTURED')
  assert.equal(result.matched.actions,'NOT_RUN')
  assert.equal(result.wrong.status,'EVIDENCE_MISMATCH')
  for(const msg of ['触发','网页控件','工作簿','title','跳转'])assert.ok(result.bad.some(e=>e.includes(msg)),JSON.stringify(result.bad))
  ok('回读实际 PPTX 核对触发、正文、返回跳转、网页和数据工作簿，静态证据与放映结果分开')
  await run(()=>Yingye.preview(window.mixed))
  await page.click('[data-tab="review"]')
  await page.getByText('按交付格式检查',{exact:true}).click()
  await page.locator('#deliveryTarget').selectOption('officeBundle')
  assert.match(await page.locator('#deliveryReport').textContent(),/网页 2 个，0 个仅显示封面/)
  await page.locator('#deliveryTarget').selectOption('pptx')
  assert.match(await page.locator('#deliveryReport').textContent(),/2 个仅显示封面/)
  ok('编辑器按目标格式切换交付预检')
  const scoped=await run(async()=>{
    const api=Yingye,editing={slideId:'one',objectId:'title',ability:'editText',targets:['pptx','officeBundle']}
    const link={slideId:'one',objectId:'title',ability:'jump',targets:['pdf','viewer','interactiveHtml']}
    const p={name:'同稿多格式',delivery:{requires:[editing,link]},slides:[
      {id:'one',type:'canvas',layers:[{id:'title',type:'text',text:'前往结论',x:50,y:90,w:480,h:90,jump:'two'}]},
      {id:'two',type:'canvas',layers:[]}]}
    const before=JSON.stringify(p)
    const results=['pptx','pdf','viewer','interactiveHtml','video'].map(target=>{
      const plan=api.planExport(p,{target})
      return [plan.canExport,plan.requirements.active,plan.requirements.total]
    })
    const files=await Promise.all([api.exportPptx(p),api.exportPdf(p,{width:480}),api.exportViewer(p,{width:480}),api.exportInteractive(p,{width:480})])
    const invalid=[]
    for(const targets of [null,[],['unknown'],['pptx','pptx'],'pptx',[['pptx']]]){
      try{api.planExport(p,{requires:[{...editing,targets}]});invalid.push(false)}
      catch(e){invalid.push(/targets/.test(e.message))}
    }
    const always=api.planExport(p,{target:'pdf',requires:[{...editing,targets:undefined}]})
    const blocked=api.planExport(p,{target:'pdf',requires:[{...link,objectId:'missing'}]})
    const copy=await api.appendProject(p,p)
    const merged=api.planExport(copy,{target:'pdf'})
    window.scopedTest=p
    return {results,retained:JSON.stringify(p)===before,invalid,sizes:files.map(b=>b.size),
      always:always.canExport,blocked:blocked.canExport,merged:[merged.canExport,merged.requirements]}
  })
  assert.deepEqual(scoped.results,[[true,1,2],[true,1,2],[true,1,2],[true,1,2],[true,0,2]])
  assert.ok(scoped.retained&&scoped.invalid.every(Boolean)&&scoped.sizes.every(n=>n>1500))
  assert.equal(scoped.always,false)
  assert.equal(scoped.blocked,false)
  assert.deepEqual(scoped.merged,[true,{active:2,total:4}])
  await run(()=>Yingye.preview(window.scopedTest))
  await page.click('[data-tab="review"]')
  assert.ok(await page.isVisible('#deliveryTarget'))
  await page.selectOption('#deliveryTarget','pdf')
  assert.match(await page.textContent('#deliveryReport'),/本格式检查 1 \/ 2 项对象要求/)
  await page.selectOption('#deliveryTarget','video')
  assert.match(await page.textContent('#deliveryReport'),/本格式检查 0 \/ 2 项对象要求/)
  fs.writeFileSync(out('scoped.json'),JSON.stringify(await run(()=>window.scopedTest)))
  ok('同稿分格式要求可编辑与跳转，拼稿和预检保留适用范围，空列表、重复、拼错及旧约束均严格处理')
  const p=await run(()=>window.mixed)
  fs.writeFileSync(out('src.json'),JSON.stringify(p))
}
function invoke(script,args,code){
  const v=spawnSync(process.execPath,['scripts/'+script+'.cjs',...args],{encoding:'utf8'})
  assert.equal(v.status,code,(v.stderr||v.stdout||'').slice(-700))
}
async function cli(){
  invoke('export',[out('scoped.json'),out('scoped.pptx'),'--plan','--pdf','--viewer','--interactive'],0)
  for(const f of ['scoped.pptx','scoped.pdf','scoped-viewer.html','scoped-interactive.html'])assert.ok(fs.statSync(out(f)).size>1500)
  assert.deepEqual(JSON.parse(fs.readFileSync(out('scoped.plan.json'))).requirements,{active:1,total:2})
  ok('命令行按对象约定，在一次导出中同时生成可编辑 PPTX、PDF、静态和交互 HTML')
  invoke('plan',[out('src.json'),'--require-interactive','--out='+out('blocked.json')],2)
  assert.equal(JSON.parse(fs.readFileSync(out('blocked.json'))).canExport,false)
  invoke('export',[out('src.json'),out('test.pptx'),'--live','--plan','--require-interactive'],0)
  invoke('plan',[out('src.json'),'--target=officeBundle','--verify='+out('test.pptx'),'--out='+out('check.json')],0)
  assert.ok(JSON.parse(fs.readFileSync(out('check.json'))).verification.ok)
  const files=['test.pptx','test.png','test.review.json','test.plan.json']
  const before=files.map(f=>fs.readFileSync(out(f)))
  invoke('export',[out('src.json'),out('test.pptx'),'--live','--pdf','--require-interactive'],1)
  await assert.rejects(stageOutput(out('test.pptx'),async file=>{fs.writeFileSync(file,'half');throw Error('cancel')}),/cancel/)
  assert.deepEqual(files.map(f=>fs.readFileSync(out(f))),before)
  assert.equal(fs.readdirSync(dir).filter(f=>f.startsWith('.yingye-')).length,0)
  ok('CLI 预检退出码和真实成稿一致，多格式中途失败时保留全部旧文件')
}
withStudio(main).then(cli).catch(e=>{console.error(e);process.exitCode=1})
