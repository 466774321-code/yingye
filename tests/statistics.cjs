const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {execFileSync}=require('node:child_process')
const JSZip=require('jszip')
const {withStudio,exportPptx}=require('../scripts/browser.cjs')

const root=path.resolve(__dirname,'..'),dir=path.join(root,'.build/test/statistics')
fs.mkdirSync(dir,{recursive:true})
const out=f=>path.join(dir,f)
const NS='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const sheetNS='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
async function makeBook(){
  const zip=new JSZip()
  const sheets=['总量','增速','等待计算','隐藏页']
  zip.file('xl/workbook.xml','<workbook xmlns="'+sheetNS+'" xmlns:r="'+NS+'"><sheets>'+
    sheets.map((name,i)=>'<sheet name="'+name+'" sheetId="'+(i+1)+'" r:id="rId'+i+'"'+(i===3?' state="hidden"':'')+'/>').join('')+'</sheets></workbook>')
  zip.file('xl/_rels/workbook.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
    sheets.map((_,i)=>'<Relationship Id="rId'+i+'" Type="'+NS+'/worksheet" Target="worksheets/sheet'+i+'.xml"/>').join('')+'</Relationships>')
  zip.file('xl/styles.xml','<styleSheet xmlns="'+sheetNS+'"><numFmts count="2">'+
    '<numFmt numFmtId="164" formatCode="0.0%"/><numFmt numFmtId="165" formatCode="yyyy-mm"/></numFmts>'+
    '<cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="165"/></cellXfs></styleSheet>')
  zip.file('xl/sharedStrings.xml','<sst xmlns="'+sheetNS+'"><si><r><t>年</t></r><r><t>份</t></r></si><si><t>产量（吨）</t></si></sst>')
  const sheet=body=>'<worksheet xmlns="'+sheetNS+'"><sheetData>'+body+'</sheetData></worksheet>'
  const str=(key,value)=>'<c r="'+key+'" t="inlineStr"><is><t>'+value+'</t></is></c>'
  zip.file('xl/worksheets/sheet0.xml',sheet('<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>'+
    '<row r="2"><c r="A2"><v>2025</v></c><c r="B2"><v>0</v></c></row><row r="3"><c r="A3"><v>2024</v></c><c r="B3"><v>125</v></c></row>'))
  zip.file('xl/worksheets/sheet1.xml',sheet('<row r="1">'+str('A1','月份')+str('B1','甲增速')+str('C1','乙增速')+'</row>'+
    '<row r="2"><c r="A2" s="2"><v>45352</v></c><c r="B2" s="1"><v>0</v></c><c r="C2" s="1"><f>0.05</f><v>0.05</v></c></row>'+
    '<row r="3"><c r="A3" s="2"><v>45323</v></c><c r="C3" s="1"><v>-0.04</v></c></row>'+
    '<row r="4"><c r="A4" s="2"><v>45292</v></c><c r="B4" s="1"><v>0.025</v></c><c r="C4" s="1"><v>0</v></c></row>'))
  zip.file('xl/worksheets/sheet2.xml',sheet('<row r="2"><c r="D2"><f>1+1</f></c></row>'))
  zip.file('xl/worksheets/sheet3.xml',sheet('<row r="1">'+str('A1','UNRELATED')+'</row>'))
  fs.writeFileSync(out('input.xlsx'),await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'}))
}
async function parser(page){
  const result=await page.evaluate(async()=>{
    const {parseStatistics:parse,statisticsProject:project,parseData}=Yingye
    const raw='\ufeff工业生产\r\n指标,单位,2025年,2024年,2023年\r\n产量,万吨,"1,234.50",—,0\r\n增速,%,-2.5,１２．３％,0\r\n数据来源：统计公报\r\n注：示例数据'
    const parsed=parse(raw)
    const deck=project(raw)
    const byCol=parse('时间\t甲（万元）\t乙（%）\n2025年1月\t1,234\t20％\n2024年12月\t−3.14\t4.4')
    const q=parse([['指标','2025年第一季度','2024Q4'],['产量（吨）','20','18']])
    const order=parse(raw,{order:'source'})
    const noTime=parse('地区,收入(元)\n江苏,235\n安徽,238')
    const sparse=parseData('省份,增长\n甲,0%\n乙,—\n丙,2.5%',{chart:true,gaps:true})
    const wrong=['指标,年度\n总计,无说明','地区,数量\n苏,1\n苏,3','指标,2025年\n产量（元）,20%',
      '指标,2025年,2024年\n产量,1','指标,2025年,2024年\n量,—,','指标,2025年,2024年\n收入,20%,30',
      '时间,收入\n2024年,1,200','指标,单位,2024年\n产量（吨）,元,200']
    const errors=wrong.map(s=>{try{parse(s);return ''}catch(e){return e.message}})
    const long=project([['指标',...Array.from({length:30},(_,i)=>String(2001+i))],['总量（元）',...Array.from({length:30},(_,i)=>i)]])
    const chunks=long.slides.flatMap(s=>s.layers.filter(l=>l.type==='chart').flatMap(l=>l.data.map(row=>row[0])))
    return {parsed,byCol,order,q,noTime,sparse,errors,chunks,slideCount:deck.slides.length,
      types:deck.slides.map(s=>s.layers.find(l=>l.type==='chart'||l.type==='table').type)}
  })
  const {parsed:p,byCol:c,q,order,noTime,sparse}=result
  assert.deepEqual([p.title,p.source,p.sorted,p.missing,p.orientation],['工业生产','统计公报',true,1,'rows'])
  assert.deepEqual(p.notes,['注：示例数据'])
  assert.deepEqual(p.labels,['2023年','2024年','2025年'])
  assert.deepEqual(p.series.map(s=>s.values),[[0,null,1234.5],[0,0.123,-0.025]])
  assert.deepEqual(p.series.map(s=>s.unit),['万吨','%'])
  assert.deepEqual(order.series[0].values,[1234.5,null,0])
  assert.deepEqual(q.labels,['2024Q4','2025年第一季度'])
  assert.deepEqual(c.series.map(s=>s.values),[[-3.14,1234],[0.044,0.2]])
  assert.equal(c.time,'月')
  assert.deepEqual(noTime.labels,['江苏','安徽'])
  console.log('✓ 统计矩阵识别行列、年季月、千分位与百分数，保留来源和说明')
  assert.equal(sparse.percent,true)
  assert.deepEqual(sparse.data,[['甲',0],['乙',null],['丙',.025]])
  assert.ok(result.errors.every(Boolean),JSON.stringify(result.errors))
  assert.match(result.errors[0],/年度.*总计/)
  console.log('✓ 真零、负数和缺失值有区别，单位冲突、重复标签、无效数字均明确报错')
  assert.deepEqual(result.types,['chart','chart','table'])
  assert.deepEqual(result.chunks,Array.from({length:30},(_,i)=>String(2001+i)))
  console.log('✓ 不同单位分图，长时间序列自动分页，数据点完整且不重复')
}
async function workbook(page){
  const data=await page.evaluate(async bytes=>{
    const file=new File([new Uint8Array(bytes)],'test.xlsx')
    const a=await Yingye.readSpreadsheet(file)
    const b=await Yingye.readSpreadsheet(file,{sheet:'增速'})
    const errors=[]
    for(const sheet of ['等待计算','隐藏页']){
      try{await Yingye.readSpreadsheet(file,{sheet})}catch(e){errors.push(e.message)}
    }
    const deck=window.sparseReport=Yingye.statisticsProject(b.text)
    const blob=await Yingye.exportPptx(deck)
    const back=await Yingye.importPptx(blob)
    const zip=await JSZip.loadAsync(blob)
    const xlsx=await zip.file(/\.xlsx$/)[0].async('blob')
    const raw=await Yingye.readSpreadsheet(xlsx)
    const x=await JSZip.loadAsync(xlsx)
    const sheet=xmlDoc(await x.file('xl/worksheets/sheet1.xml').async('string'))
    const value=r=>sheet.querySelector('c[r="'+r+'"] v')?.textContent??null
    const chart=xmlDoc(await zip.file(/charts\/chart\d+\.xml$/)[0].async('string'))
    const points=childrenNamed(desc(child(desc(chart,'ser'),'val'),'numCache'),'pt').map(p=>attr(p,'idx'))
    return {a:a.text,b:b.text,sheets:b.sheets,errors,chart:back.project.slides[0].layers.find(l=>l.type==='chart'),
      points,cells:['B3','B4','C2'].map(value),table:Yingye.parseStatistics(raw.text),empty:attr(desc(chart,'dispBlanksAs'),'val')}
  },Array.from(fs.readFileSync(out('input.xlsx'))))
  assert.deepEqual(data.sheets,['总量','增速','等待计算'])
  assert.match(data.a,/年份\t产量（吨）/)
  assert.match(data.b,/2024-03\t0.0%\t5.0%/)
  assert.match(data.errors[0],/D2.*缓存/)
  assert.match(data.errors[1],/工作表/)
  console.log('✓ XLSX 切换工作表，读取稀疏列、日期、百分比、共享文本和缓存公式，排除隐藏表')
  assert.deepEqual(data.chart.data,[['2024-01',.025,0],['2024-02',null,-.04],['2024-03',0,.05]])
  assert.equal(data.chart.percent,true)
  assert.deepEqual(data.table.series.map(s=>s.values),[[.025,null,0],[0,-.04,.05]])
  assert.deepEqual(data.points,['0','2'])
  assert.deepEqual(data.cells,[null,'0','0'])
  assert.equal(data.empty,'gap')
  await exportPptx(page,out('gaps.pptx'),'sparseReport')
  console.log('✓ PPTX 图表缓存断线、工作簿保留空单元格和数字 0，回读后百分数仍正确')
}
async function publication(page){
  // Synthetic numbers, using the layout of a statistical bulletin. The
  // same table can appear twice in desktop and mobile views of a report.
  const head='<tr><th>指标</th><th>绝对量（元）</th><th>同比增长（%）<br>（括号内为实际增速）</th></tr>'
  const row=(a,b='',c='')=>'<tr><td>'+a+'</td><td>'+b+'</td><td>'+c+'</td></tr>'
  const table='<table>'+head+row('（一）全国居民人均收入','200','6.4（4.2）')+
    row('按常住地分：')+row('城镇居民','250','5.0 (4.0)')+row('农村居民','150','7.2（6.0）')+
    row('按收入来源分：')+row('工资收入','90','5.5')+row('其他','110','—')+
    row('（二）全国居民人均支出','120','5.2（3.4）')+row('按常住地分：')+row('城镇居民','160','3.0（2.0）')+
    row('农村居民','80','6.0（4.0）')+'<tr><td colspan="3">注：测试表</td></tr></table>'
  const html='<!doctype html><script>throw Error("不执行")</script><img src="https://example.org/no.png">'+
    '<p>表1　居民收支</p><div>'+table+'</div>'+table+'<table><caption>地区</caption><tr><td>地区</td><td>总额</td></tr><tr><td>甲</td><td>5</td></tr></table>'
  const result=await page.evaluate(async html=>{
    const file=new File([html],'报表.xls')
    const {text,sheets}=await Yingye.readSpreadsheet(file)
    const info=Yingye.parseStatistics(text)
    const p=Yingye.statisticsProject(text)
    const {project:q,warnings}=await Yingye.importPptx(await Yingye.exportPptx(p))
    const report=await Yingye.review(p)
    const charts=q.slides.flatMap(s=>s.layers.filter(l=>l.type==='chart'))
    const other=await Yingye.readSpreadsheet(file,{sheet:2})
    return {info,sheets,warnings,other:other.text,issues:report.pages.flatMap(s=>s.problems),
      chart:charts[1].data,source:charts[3].series,groups:charts[0].data.map(r=>r[0]),
      combined:charts.find(c=>c.data.some(d=>d[0]==='工资收入'))?.data.map(d=>d[0])}
  },html)
  assert.equal(result.sheets.length,2)
  assert.equal(result.info.sections.length,2)
  assert.equal(result.info.title,'表1 居民收支')
  assert.equal(result.info.notes[0],'注：测试表')
  assert.deepEqual(result.info.series.map(s=>s.name),['绝对量','名义增速','实际增速'])
  assert.deepEqual(result.info.series[2].values,[.042,.04,.06,null,null,.034,.02,.04])
  assert.deepEqual(result.groups,['全国居民','城镇居民','农村居民'])
  assert.deepEqual(result.chart[0],['全国居民',.064,.042])
  assert.deepEqual(result.combined,['工资收入','其他'])
  assert.deepEqual(result.source,['名义增速'])
  assert.deepEqual([...result.warnings,...result.issues],[])
  assert.match(result.other,/甲\t5/)
  console.log('✓ 网页表格去重，按发布表头拆分名义和实际增速，跨分组同名类别分别成图')
  await page.click('#file');await page.click('#openStatistics')
  await page.locator('#statsInput').evaluate((el,html)=>{
    const data=new DataTransfer()
    data.setData('text/html',html)
    el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,cancelable:true}))
  },html)
  await page.locator('#statsStatus').filter({hasText:'2 个分组'}).waitFor()
  assert.equal(await page.locator('#statsSheet option').count(),2)
  await page.selectOption('#statsSheet',result.sheets[1])
  await page.locator('#statsStatus').filter({hasText:'1 个类别'}).waitFor()
  await page.click('#statsClose')
  console.log('✓ 从浏览器粘贴多张表可选表，导入过程不执行网页脚本也不加载外链')
}
async function editor(page){
  const open=async()=>{await page.click('#file');await page.click('#openStatistics')}
  await page.click('#file');await page.click('#newDeck')
  await open()
  await page.click('#statsExample')
  await page.waitForSelector('#statsPreview:visible')
  assert.equal(await page.innerText('#statsPage'),'1 / 3')
  await page.click('#statsNext')
  await page.click('#statsSingle')
  const layer=await page.evaluate(()=>Yingye.getProject().slides[0].layers[0])
  assert.equal(layer.type,'chart')
  assert.ok(layer.legend&&layer.percent)
  assert.deepEqual(layer.data.at(-1),['2025年',.05,.044])
  await page.click('#undo')
  await page.click('[data-menu=more]');await page.click('#addStatistics')
  const [picker]=await Promise.all([page.waitForEvent('filechooser'),page.click('#statsFile')])
  await picker.setFiles(out('input.xlsx'))
  await page.locator('#statsSheet').waitFor()
  await page.selectOption('#statsSheet','增速')
  await page.locator('#statsStatus').filter({hasText:'1 处缺数'}).waitFor()
  await page.fill('#statsTitle','月度记录')
  await page.click('#statsAppend')
  await page.waitForSelector('#statistics',{state:'hidden'})
  const saved=await page.evaluate(()=>Yingye.getProject())
  assert.equal(saved.slides.length,3)
  assert.equal(saved.slides[0].layers.length,0)
  assert.equal(saved.slides[1].layers.find(l=>l.type==='chart').data[1][1],null)
  assert.equal(saved.slides[1].layers.find(l=>l.id==='topic').text,'月度记录')
  await page.click('#undo')
  assert.equal(await page.evaluate(()=>Yingye.getProject().slides.length),1)
  console.log('✓ 编辑器从样例单独插图或从指定工作表追加整稿，两种操作都能撤销')
  await open()
  await page.fill('#statsInput','年份,收入\n2024,坏值\n2025,13')
  await page.waitForSelector('#statsStatus.warning')
  assert.ok(await page.isDisabled('#statsReplace'))
  await page.click('#statsExample')
  await page.click('#statsReplace')
  await page.waitForSelector('#statistics',{state:'hidden'})
  const report=await page.evaluate(async()=>{
    const result=await Yingye.review()
    const p=Yingye.getProject()
    const {project:q,warnings}=await Yingye.importPptx(await Yingye.exportPptx(p))
    return {errors:result.errors,layout:result.pages.flatMap(s=>[...s.warnings,...s.problems]),raster:result.export.raster,warnings,
      charts:q.slides.flatMap(s=>s.layers.filter(l=>l.type==='chart').map(l=>l.data)),
      table:q.slides[2].layers.find(l=>l.type==='table').rows,
      sources:q.slides.map(s=>s.layers.filter(l=>l.href?.startsWith('https://www.stats.gov.cn/')).length)}
  })
  assert.deepEqual([...report.errors,...report.layout,...report.warnings],[])
  assert.equal(report.raster,0)
  assert.deepEqual(report.charts[0].at(-1),['2025年',43377,29476])
  assert.deepEqual(report.charts[1][0],['2021年',.091,.136])
  assert.equal(report.table[4].at(-1),'4.4%')
  assert.deepEqual(report.sources,[5,5,5])
  await exportPptx(page,out('statistics.pptx'))
  console.log('✓ 三页国家统计局数据示例全原生，图表、明细表和各年来源链接回读准确')
}
async function main(){
  await makeBook()
  await withStudio(async page=>{
    page.setDefaultTimeout(6500)
    await parser(page)
    await workbook(page)
    await publication(page)
    await editor(page)
  })
  fs.writeFileSync(out('regions.csv'),Buffer.from('b5d8c7f82ccafdc1bf0abdadcbd52c31300ad5e3bdad2c3230','hex'))
  for(const [file,key,options] of [['input.xlsx','乙增速',['--sheet=增速']],['regions.csv','江苏',['--output=chart']]]){
    const target=out(file+'.pptx')
    execFileSync(process.execPath,['scripts/export.cjs',out(file),target,'--stats',...options],{cwd:root})
    const ppt=await JSZip.loadAsync(fs.readFileSync(target))
    const chart=await ppt.file(/charts\/chart\d+\.xml$/)[0].async('string')
    assert.ok(chart.includes(key))
    assert.ok(!chart.includes('UNRELATED'))
  }
  console.log('✓ 命令行支持按工作表名称导出和 GB18030 中文 CSV')
}
main().catch(e=>{console.error(e);process.exitCode=1})
