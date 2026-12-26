const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process')
const {withStudio,exportPptx}=require('../scripts/browser.cjs')
const JSZip=require('jszip')
const dir=path.resolve('.build/test/data'),file=name=>path.join(dir,name),ok=t=>console.log('✓',t)
fs.mkdirSync(dir,{recursive:true})
const initial={name:'数据绑定',slides:[{type:'canvas',id:'a',layers:[{type:'text',id:'fig',text:'原文',x:45,y:25,w:480,h:80,size:36},{type:'chart',chartType:'line',id:'curve',data:[['旧',0]],x:44,y:150,w:540,h:360,size:24},{type:'table',id:'grid',x:610,y:150,w:620,h:360,rows:[['旧']],size:21}]}]}
async function spreadsheet(){
  const zip=new JSZip(),ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  zip.file('xl/workbook.xml','<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets><sheet name="进度" sheetId="1" r:id="s"/></sheets></workbook>')
  zip.file('xl/_rels/workbook.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="s" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
  zip.file('xl/styles.xml','<styleSheet xmlns="'+ns+'"><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="10"/><xf numFmtId="14"/></cellXfs></styleSheet>')
  const data=[['code','rate','amount','date'],['003',null,453,46082],['001',0,3,46023],['002',0.1665,0,46054]]
  const xml=data.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{
    if(v===null)return ''
    const addr='ABCD'[j]+(i+1)
    if(typeof v==='string')return '<c r="'+addr+'" t="inlineStr"><is><t>'+v+'</t></is></c>'
    return '<c r="'+addr+'" s="'+(j===1?1:j===3?2:0)+'">'+(v===0.1665?'<f>0.333/2</f>':'')+'<v>'+v+'</v></c>'
  }).join('')+'</row>').join('')
  zip.file('xl/worksheets/sheet1.xml','<worksheet xmlns="'+ns+'"><sheetData>'+xml+'</sheetData></worksheet>')
  fs.writeFileSync(file('source.xlsx'),await zip.generateAsync({type:'nodebuffer'}))
}
async function browser(page){
  page.setDefaultTimeout(6000)
  const proof=await page.evaluate(async p=>{
    const api=Yingye
    const patch={datasets:{series:Yingye.parseDataset('code,date,rate,amount\n001,2026-01-01,0%,20\n002,2026-02-01,24.5%,0\n003,2026-03-01,,10')},bindings:[{slideId:'a',objectId:'fig',dataset:'series',kind:'text',row:'002',template:'{{code}} 比重 {{rate}}'},{slideId:'a',objectId:'curve',dataset:'series',kind:'chart',category:'code',values:['rate']},{slideId:'a',objectId:'grid',dataset:'series',kind:'table',columns:['code','date','rate','amount'],sort:{column:'amount',order:'desc'}}]}
    const before=JSON.stringify({p,patch})
    const view=await api.previewData(p,patch),first=await api.applyDataPreview(p,view)
    const source=first.datasets.series
    const fresh=api.parseDataset('date,amount,code,rate\n2026-03-01,71,003,\n2026-01-01,10,001,0%\n2026-02-01,0,002,36.5%',source)
    const next=api.refreshData(first,{datasets:{series:fresh}})
    const unchanged=api.refreshData(next)
    const audit=await api.auditRoundTrip(next)
    const deck=await api.exportPptx(next)
    const part=await JSZip.loadAsync(deck)
    const excel=await api.readSpreadsheet(await part.file(/\.xlsx$/)[0].async('blob'))
    const errors=[]
    const fail=async fn=>{try{await fn();errors.push('')}catch(e){errors.push(e.message)}}
    const original=JSON.stringify(next)
    const bad={...fresh,rows:structuredClone(fresh.rows)}
    bad.rows[0][3]='0.42'
    const columns=structuredClone(fresh.columns)
    columns[3].type='number'
    for(const series of [
      {...fresh,rows:fresh.rows.slice(0,2)},
      {...fresh,rows:[...fresh.rows,fresh.rows[0]]},
      {...fresh,columns:fresh.columns.slice(0,3),rows:fresh.rows.map(r=>r.slice(0,3))},
      bad,{...fresh,columns}
    ])await fail(()=>api.refreshData(next,{datasets:{series}}))
    await fail(()=>api.refreshData(next,{bindings:next.bindings.concat(next.bindings[0])}))
    await fail(()=>api.refreshData(next,{bindings:[{...next.bindings[0],template:'{{不存在}}'}]}))
    await fail(()=>api.refreshData(next,{bindings:[{...next.bindings[1],values:['rate','amount']}]}))
    await fail(()=>api.parseDataset('代号,值\n01,0%\n02,2'))
    await fail(()=>api.parseDataset('date,amount,code,rate\n2026-02-29,0,002,0%',fresh))
    await fail(()=>api.applyDataPreview({...p,name:'不同版本'},view))
    const forged=structuredClone(view)
    forged.project.slides[0].layers[1].x+=100
    forged.revision=await api.revision(forged.project)
    await fail(()=>api.applyDataPreview(p,forged))
    const tampered=structuredClone(next)
    tampered.slides[0].layers[0].text='过期'
    await fail(()=>api.exportPptx(tampered))
    window.dataDeck=next
    return {first,next,same:before===JSON.stringify({p,patch})&&original===JSON.stringify(next)&&original===JSON.stringify(unchanged),
      counts:view.changes.map(d=>d.count),errors,audit,sheet:excel.text}
  },initial)
  assert.ok(proof.same);assert.ok(proof.counts.every(n=>n>0))
  const [fig,chart,grid]=proof.next.slides[0].layers
  assert.equal(fig.text,'002 比重 36.5%')
  assert.deepEqual(chart.data,[['003',null],['001',0],['002',.365]])
  assert.equal(chart.percent,true);assert.equal(chart.decimals,1)
  assert.deepEqual(grid.rows.slice(1),[['003','2026-03-01','—',71],['001','2026-01-01','0%',10],['002','2026-02-01','36.5%',0]])
  assert.match(proof.sheet,/003\t\n001\t0\.0%\n002\t36\.5%/)
  assert.equal(proof.audit.ok,true,JSON.stringify(proof.audit.issues))
  assert.ok(proof.audit.cycles.every(c=>c.workbookPoints>=3))
  assert.ok(proof.errors.every(Boolean),JSON.stringify(proof.errors));assert.match(proof.errors[10],/STALE_REVISION/)
  assert.match(proof.errors[11],/非数据修改/);assert.match(proof.errors[12],/快照不一致/)
  fs.writeFileSync(file('input.json'),JSON.stringify(proof.first))
  await exportPptx(page,file('bound.pptx'),'dataDeck')
  ok('行和列重新排序后按稳定键刷新，空值、零、百分数、日期与前导零在文字、图表、表格和真实工作簿中一致')
  ok('13 类错误整体拒绝，包括缺列、重复键、类型变化、混合单位、过期预览、额外几何修改与过期导出')
  const more=await page.evaluate(p=>{
    p.components={tag:{w:400,h:80,layers:[{id:'txt',type:'text',x:0,y:0,w:400,h:70,text:'共享默认值'}]}}
    p.slides[0].layers.push({type:'use',id:'note',x:650,y:50,w:400,h:80,component:'tag'})
    p.slides[0].layers[2].rows=[['列一','列二'],['原有',2],['原有',3]]
    const data=Yingye.refreshData(p,{datasets:{items:{key:'id',columns:[{id:'id',type:'number'},{id:'v',type:'text'}],rows:[[1,''],[2,null],[3,'$brand']]}},
      bindings:[{slideId:'a',objectId:'grid',dataset:'items',kind:'cells',cells:[{r:1,c:1,row:1,column:'v'},{r:2,c:1,row:2,column:'v',missing:'暂无'}]},
       {slideId:'a',objectId:'note/txt',dataset:'items',kind:'text',row:3,column:'v'}]})
    Yingye.preview(data);choose('note');duplicateLayers();removeLayers()
    const dup=Yingye.getProject()
    return {rows:data.slides[0].layers[2].rows,text:data.slides[0].layers[3].overrides.txt.text,
      source:data.components.tag.layers[0].text,count:dup.slides[0].layers.length,bindings:dup.bindings,copy:dup.slides[0].layers.at(-1).id}
  },initial)
  assert.deepEqual(more.rows,[['列一','列二'],['原有',''],['原有','暂无']])
  assert.equal(more.text,'$brand');assert.equal(more.source,'共享默认值')
  assert.equal(more.count,5);assert.equal(more.bindings.at(-1).objectId,more.copy+'/txt')
  ok('指定表格单元格区分空串和缺失，组件文字绑定只改实例，复制和删除保护内部引用')
  await page.evaluate(p=>Yingye.preview(p),initial)
  const open=async()=>{await page.click('#file');await page.click('#openBindings')}
  await open()
  await page.fill('#dataPaste','城市,完成率,数量\n南京,26.5%,30\n苏州,0%,0\n上海,,9')
  await page.click('#parseTable');await page.fill('#bindTemplate','{{城市}} · {{完成率}}');await page.click('#stageBinding')
  for(const target of ['1','2']){await page.selectOption('#boundObject',target);await page.click('#stageBinding')}
  await page.click('#dataPreview')
  await page.locator('#dataApply:enabled').waitFor()
  assert.equal(await page.evaluate(()=>Yingye.getProject().bindings),undefined)
  await page.click('#dataApply')
  assert.equal(await page.evaluate(()=>Yingye.getProject().slides[0].layers[0].text),'南京 · 26.5%')
  await open()
  await page.fill('#dataPaste','城市,其他,数量\n南京,10,2')
  await page.click('#dataPreview')
  assert.match(await page.textContent('#bindingStatus'),/缺少列/)
  assert.ok(await page.isDisabled('#dataApply'))
  await page.click('#dataClose');await page.click('#undo')
  assert.equal(await page.evaluate(()=>Yingye.getProject().bindings),undefined)
  await page.click('#redo');await page.click('#copy')
  const dup=await page.evaluate(()=>Yingye.getProject())
  assert.equal(dup.bindings.length,6)
  assert.ok(dup.bindings.slice(3).every(b=>b.slideId===dup.slides[1].id))
  await page.click('#delete')
  assert.equal(await page.evaluate(()=>Yingye.getProject().bindings.length),3)
  const joined=await page.evaluate(async()=>{
    const p=Yingye.getProject(),next=await Yingye.appendProject(p,p)
    return {errors:Yingye.validate(next),name:next.bindings.at(-1).dataset,sameId:next.bindings.at(-1).slideId===next.slides[1].id}
  })
  assert.deepEqual(joined,{errors:[],name:'data-2',sameId:true})
  ok('文件菜单支持粘贴、映射、预览、失败保留、撤销重做，复制页、删除页与追加工程保持绑定范围')
}
async function main(){
  await spreadsheet();await withStudio(browser)
  const dest=file('updated.json'),pptx=file('updated.pptx')
  const run=(source,extra=[])=>spawnSync(process.execPath,['scripts/refresh.cjs',file('input.json'),file(source),dest,'--pptx',...extra],{encoding:'utf8'})
  const result=run('source.xlsx',['--sheet=进度'])
  assert.equal(result.status,0,result.stderr)
  assert.equal(JSON.parse(result.stdout).verified,true)
  const [t,c,grid]=JSON.parse(fs.readFileSync(dest)).slides[0].layers
  assert.equal(t.text,'002 比重 16.65%')
  assert.deepEqual(c.data,[['003',null],['001',0],['002',0.1665]])
  assert.equal(grid.rows.at(-1)[1],'2026-02-01')
  const before=[dest,pptx].map(f=>fs.readFileSync(f))
  fs.writeFileSync(file('wrong.csv'),'code,amount\n002,3')
  assert.notEqual(run('wrong.csv').status,0)
  assert.ok([dest,pptx].every((f,i)=>fs.readFileSync(f).equals(before[i])))
  ok('命令行读取 XLSX 日期和公式缓存，核验成稿后成对写出，输入失败保留旧 JSON 与 PPTX')
}
main().catch(e=>{console.error(e);process.exitCode=1})
