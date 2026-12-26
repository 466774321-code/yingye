const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process')
const {withStudio,exportPptx}=require('../scripts/browser.cjs')
const dir=path.resolve('.build/test/roundtrip'),file=n=>path.join(dir,n)
fs.mkdirSync(dir,{recursive:true})
const ok=t=>console.log('✓',t)
const input={name:'重开测试',master:[{type:'text',id:'foot',text:'共享底栏',x:50,y:650,w:450,h:40,size:22,jump:'one'}],slides:[
 {id:'one',type:'canvas',title:'首页',notes:'保留讲稿\n\n第二段<&>',layers:[
 {type:'text',id:'link',text:'下一页',x:40,y:40,w:350,h:80,size:40,jump:'two'},
 {type:'chart',id:'values',chartType:'line',data:[['甲',0,0.6],['乙',null,0.3],['丙',1,0]],percent:true,series:['甲比重','乙比重'],x:40,y:140,w:600,h:410},
 {type:'table',id:'grid',x:720,y:140,w:440,h:290,rows:[['地区','数量'],['甲',0],['乙','—']]}]},
 {id:'two',type:'canvas',title:'说明',master:false,notes:'返回',layers:[
 {type:'text',id:'back',text:'返回首页',x:100,y:200,w:350,h:60,size:24,jump:'one'}]}]}
async function tests(page){
  const data=await page.evaluate(async p=>{
    const api=Yingye,blob=await api.exportPptx(p),plan=api.planExport(p),s=JSON.stringify(p)
    const report=await api.auditRoundTrip(p,blob)
    const zip=await JSZip.loadAsync(blob)
    const sheet='xl/worksheets/sheet1.xml',entry=zip.file(/\.xlsx$/)[0]
    const book=await JSZip.loadAsync(await entry.async('uint8array'))
    const cells=xmlDoc(await book.file(sheet).async('string'))
    const cell=Array.from(cells.getElementsByTagNameNS('*','c')).find(c=>attr(c,'r')==='B2')
    child(cell,'v').textContent='42'
    book.file(sheet,xmlSerializer.serializeToString(cells))
    zip.file(entry.name,await book.generateAsync({type:'uint8array'}))
    const master='ppt/slideMasters/slideMaster1.xml'
    zip.file(master,(await zip.file(master).async('string')).replace('key="master/foot"','key="changed"'))
    const part='ppt/slides/slide1.xml'
    zip.file(part,(await zip.file(part).async('string')).replace('下一页','外部修订').replace('<a:t>地区</a:t>','<a:t>地点</a:t>').replace(/(<a:t>)下一页(<\/a:t>)/,'$1外部修订$2'))
    const notes='ppt/notesSlides/notesSlide2.xml'
    const original=await zip.file(notes).async('string')
    zip.file(notes,original.replace('返回','外部改动'))
    const altered=await zip.generateAsync({type:'blob'})
    const modified=await api.auditRoundTrip(p,altered)
    const same=await JSZip.loadAsync(blob)
    same.file(notes,original.replace('<a:t>返回</a:t>','<a:t>返</a:t></a:r><a:r><a:t>回</a:t>'))
    const runs=(await api.importPptx(await same.generateAsync({type:'blob'}))).project
    window.roundtrip=p
    return {report,modified,runs:runs.slides[1].notes,keys:runs.master.map(l=>l.id),untouched:s===JSON.stringify(p)}
  },input)
  assert.equal(data.report.ok,true,JSON.stringify(data.report.issues))
  assert.equal(data.report.host,'HOST_NOT_RUN')
  assert.deepEqual(data.report.cycles.map(c=>c.workbookPoints),[14,14])
  assert.deepEqual(data.report.cycles.map(c=>c.summary.links),[3,3])
  assert.deepEqual(data.keys,['foot']);assert.equal(data.runs,'返回')
  assert.ok(data.untouched)
  assert.doesNotMatch(JSON.stringify(data.report),/保留讲稿|共享底栏|甲比重|返回首页/)
  assert.equal(data.modified.ok,false)
  assert.ok(data.modified.issues.some(d=>d.message.includes('B2')))
  assert.ok(data.modified.issues.some(d=>d.message.includes('master/foot')))
  for(const code of ['TEXT_CHANGED','TABLE_CHANGED','NOTES_CHANGED'])assert.ok(data.modified.issues.some(d=>d.code===code),JSON.stringify(data.modified.issues))
  await exportPptx(page,file('roundtrip.pptx'),'roundtrip')
  ok('母版 ID、双向跳转、讲稿分段、数字表格和图表空值经两轮回读不变，报告不带正文')
  ok('校验能定位篡改的 B2、缺失的母版对象、外部修改的正文、单元格和讲稿')
  const flow=await page.evaluate(async()=>{
    const api=Yingye
    const p=api.parse('<article data-slide="first"><p data-id="body" style="width:180px;font:24px/34px Arial,sans-serif">English and 中文 <b>mix</b> multiple words<br>new line</p></article>')
    const before=api.inspectLayout(p).elements[0],blob=await api.exportPptx(p)
    const first=await api.importPptx(blob),after=api.inspectLayout(first.project).elements[0]
    first.project.slides[0].layers[0].w=1200
    const wide=api.inspectLayout(first.project).elements[0]
    const zip=await JSZip.loadAsync(blob),part='ppt/slides/slide1.xml'
    zip.file(part,(await zip.file(part).async('string')).replace(/(<a:t>)English/,'$1Changed'))
    const changed=await api.importPptx(await zip.generateAsync({type:'blob'}))
    const edited=changed.project.slides[0].layers[0]
    return {text:before.text,original:before.lines,after:after.text,restored:after.lines,wide:wide.lines,changed:edited.text,usesOldHints:!!edited.webWrap}
  })
  assert.deepEqual(flow.restored,flow.original)
  assert.equal(flow.text,flow.after)
  assert.equal(flow.wide.length,2)
  assert.ok(flow.wide.length<flow.original.length)
  assert.ok(!flow.usesOldHints&&flow.changed.startsWith('Changed'))
  ok('未修改的软折行可继续重排，用户换行保留，外部正文修改优先并使旧折行信息失效')
  const frame=await page.evaluate(async()=>{
    const api=Yingye,p=api.prepareProject({name:'取景',slides:[{type:'canvas',layers:[
      {id:'contained',type:'image',src:'lake',fit:'contain',x:50,y:50,w:250,h:520,focusY:.15,rotate:10},
      {id:'covered',type:'image',src:'lake',fit:'cover',x:350,y:40,w:180,h:420,focusX:.3},
      {id:'volume',type:'model3d',x:600,y:20,w:590,h:640}
    ]}]})
    const file=await api.exportPptx(p),report=await api.auditRoundTrip(p,file)
    const items=(await api.importPptx(file)).project.slides[0].layers
    const zip=await JSZip.loadAsync(file),part='ppt/slides/slide1.xml'
    const xml=xmlDoc(await zip.file(part).async('string'))
    const first=desc(xml,'pic')
    child(desc(first,'xfrm'),'off').setAttribute('x',String(emu(321)))
    zip.file(part,xmlSerializer.serializeToString(xml))
    const changed=(await api.importPptx(await zip.generateAsync({type:'blob'}))).project.slides[0].layers[0]
    const online={name:'可操作',slides:[{type:'canvas',layers:[{type:'webview',id:'local',x:0,y:0,w:600,h:300,html:'<button>Secret local HTML</button>'}]}]}
    const live=await api.auditRoundTrip(online,null,{target:'officeBundle'}),staticReport=await api.auditRoundTrip(online)
    return {frames:items.map(l=>[l.w,l.h,l.focusX,l.focusY]),issues:report.issues,assets:report.cycles[0]?.summary?.assets,changed:changed.x,live,staticReport}
  })
  assert.deepEqual(frame.issues,[])
  assert.deepEqual(frame.frames,[[250,520,undefined,.15],[180,420,.3,undefined],[590,640,undefined,undefined]])
  assert.equal(frame.assets,3);assert.ok(Math.abs(frame.changed-321)<.01)
  assert.ok(frame.live.ok,JSON.stringify(frame.live.issues))
  assert.ok(frame.staticReport.ok&&frame.staticReport.issues.some(i=>i.code==='STATIC_FALLBACK'))
  assert.doesNotMatch(JSON.stringify(frame.live),/Secret local HTML/)
  ok('图片焦点、取景框、3D 模型与交互网页按内容核对，真实位置编辑不会被旧框覆盖，封面替代明确标记')
  await page.evaluate(()=>Yingye.preview(roundtrip))
  await page.click('[data-tab="review"]')
  await page.getByText('按交付格式检查',{exact:true}).click()
  await page.click('#auditRoundTrip')
  await page.locator('#deliveryReport').getByText(/两轮回读完成/).waitFor()
  assert.equal(await page.locator('#deliveryReport').getByText('保存往返报告 JSON').count(),1)
}
async function main(){
  await withStudio(tests)
  fs.writeFileSync(file('source.json'),JSON.stringify(input))
  const cmd=spawnSync(process.execPath,['scripts/plan.cjs',file('source.json'),'--roundtrip','--verify='+file('roundtrip.pptx'),'--out='+file('result.json')],{encoding:'utf8'})
  assert.equal(cmd.status,0,cmd.stderr)
  const out=JSON.parse(fs.readFileSync(file('result.json')))
  assert.ok(out.roundTrip.ok&&out.verification.ok)
  assert.equal(out.verification.fingerprint,out.roundTrip.cycles[0].fingerprint)
  ok('检查面板与 CLI 均可核对实际成稿，文件指纹和两轮结果一致')
}
main().catch(e=>{console.error(e);process.exitCode=1})
