const assert=require('node:assert/strict')
const {withStudio}=require('../scripts/browser.cjs')
const fs=require('node:fs'),path=require('node:path')
const {spawnSync}=require('node:child_process')
const ok=title=>console.log('✓',title)
const text=(id,y,more={})=>({type:'text',id,x:84,y,w:460,h:22,size:32,text:'研究进展 '+id,...more})
const slide=(id,layers)=>({type:'canvas',id,layers})
const sample={name:'研究周报',slides:[
  slide('summary',[text('A',32),text('B',145),text('C',235),text('D',338,{h:52}),text('E',360,{h:52}),text('F',686,{h:44})]),
  slide('detail',[text('G',190,{x:5,align:'center',valign:'middle'}),text('H',445,{valign:'bottom'})])
]}
async function basic(page){
  const run=await page.evaluate(async p=>{
    const api=Yingye,before=JSON.stringify(p)
    const promise=api.suggestLayout(p,{margin:20,gap:14})
    const summary=await promise,{proposal}=summary
    const original=layout
    let calls=0
    layout=(...args)=>{calls++;return original(...args)}
    const preview=await api.previewRevision(p,proposal).finally(()=>{layout=original})
    const next=await api.applyRevision(p,proposal)
    const again=await api.suggestLayout(next,{margin:20,gap:14})
    const count=doc=>doc.slides.map((s,i)=>[...api.detectOverflow(doc,i),...api.detectOverlap(doc,i)].length)
    const blob=await api.exportPptx(next)
    const roundtrip=await api.auditRoundTrip(next,blob)
    const partial=await api.suggestLayout(p,{pages:[1,0],margin:20,maxChanges:2})
    const fixed=await api.suggestLayout(p,{maxMove:0,pages:[0]})
    return {summary,next,calls,editable:preview.editableText,before:count(p),after:count(next),again:again.proposal.patches.length,
      retained:JSON.stringify(p)===before,verified:roundtrip.ok,partial:partial.proposal.patches.map(x=>x.id),
      fixed:fixed.proposal.patches.map(x=>x.id),rest:partial.rejected.length}
  },sample)
  assert.deepEqual(run.before,[5,2])
  assert.deepEqual(run.after,[0,0])
  assert.equal(run.again,0)
  assert.equal(run.calls,4)
  assert.equal(run.editable,8)
  assert.ok(run.retained&&run.verified)
  assert.deepEqual(run.partial,['G','H'])
  assert.deepEqual(run.fixed,['A','B','C'])
  assert.equal(run.rest,5)
  assert.equal(run.summary.proposal.patches.length,7)
  const [a,b]=run.next.slides.map(s=>s.layers)
  assert.equal(a[4].y-a[3].y,32+14)
  assert.equal(a[5].y,720-20-44)
  assert.equal(b[0].x,20)
  assert.equal(b[0].y+b[0].h/2,201)
  assert.equal(b[1].y+b[1].h,445+22)
  for(const [i,s] of run.next.slides.entries())for(const [j,l] of s.layers.entries()){
    const old=sample.slides[i].layers[j]
    assert.deepEqual({...old,x:l.x,y:l.y,w:l.w,h:l.h},l)
  }
  ok('多框扩容、越界回移和文字避让可合成一次修改，保持中线、底边、字号和正文，二次检查无重复建议')
  ok('按页序和总量控制修改，零位移只扩容，预览每页仅排版两次，实际 PPTX 两轮回读通过')
}
async function protections(page){
  const fixture={name:'保护对象',slides:[
    slide('first',[
      text('lock',35,{locked:true}),text('motion',100,{animation:{type:'fade'}}),
      text('linked',175,{jump:'second'}),text('bleed',236,{bleed:true}),
      text('stack1',333,{size:45,text:'叠字'}),text('stack2',334,{size:45,text:'叠字'}),
      text('formula-near',440),{id:'math',type:'formula',formula:'x=y',x:85,y:462,w:440,h:60,size:24},
      text('off',680,{x:1260}),text('normal',580)
    ]),
    slide('second',[
      {type:'group',id:'g',x:90,y:100,w:500,h:190,children:[text('inside',20)]},
      text('anchor',370),{type:'line',id:'line',x:100,y:250,w:30,h:10,from:'g',to:'anchor'},
      text('vertical',490,{writingMode:'vertical-rl',w:10,h:100})
    ]),
    slide('third',[
      {type:'rect',id:'background',x:0,y:0,w:1280,h:720,gradient:{angle:180,stops:[
        {color:'#FFFFFF',at:0},{color:'#FFFFFF',at:.08},{color:'#000000',at:.081},{color:'#000000',at:1}]}},
      text('contrast',4,{x:180,h:50,color:'#000000'})
    ]),
    slide('fourth',[
      {type:'group',id:'intentional',allowOverlap:true,x:130,y:20,w:600,h:220,children:[text('a',10,{h:50}),text('b',11,{h:50})]},
      {type:'group',id:'hidden',opacity:0,x:125,y:300,w:600,h:220,children:[text('c',10,{h:50}),text('d',11,{h:50})]}
    ])
  ]}
  const result=await page.evaluate(async p=>{
    const {proposal,rejected}=await Yingye.suggestLayout(p)
    const master=await Yingye.suggestLayout({name:'共用文字',slides:[{type:'canvas',layers:[]}],
      master:[{type:'text',id:'caption',text:'母版标题',x:22,y:12,w:500,h:9}]})
    const contrast=await Yingye.suggestLayout(p,{pages:[2],margin:65,maxMove:90})
    const errors=[]
    for(const cfg of [{margin:-1},{margin:360},{gap:NaN},{maxMove:Infinity},{maxChanges:.5},{maxChanges:513},{pages:[1,1]}]){
      try{await Yingye.suggestLayout(p,cfg);errors.push(false)}catch{errors.push(true)}
    }
    let blocked=false
    try{await Yingye.previewRevision(p,{...proposal,patches:[{slideId:'second',id:'inside',changes:{y:42}}]})}
    catch(e){blocked=/连接线/.test(e.message)}
    const original=JSON.stringify(p)
    const promise=Yingye.suggestLayout(p,{pages:[0]})
    p.slides[0].layers.at(-1).text='已在后台编辑'
    const stale=await promise
    let protectedVersion=false
    try{await Yingye.applyRevision(p,stale.proposal)}catch(e){protectedVersion=/STALE_REVISION/.test(e.message)}
    return {patches:proposal.patches.map(q=>q.id),errors,rejected,blocked,protectedVersion,master,
      overlap:Yingye.detectOverlap(p,3),contrast,stale:stale.proposal.baseRevision===await Yingye.revision(JSON.parse(original))}
  },fixture)
  assert.deepEqual(result.patches,['normal'])
  assert.ok(result.rejected.some(v=>v.reason.includes('math')))
  assert.ok(result.rejected.some(v=>v.reason.includes('叠字')))
  assert.ok(result.errors.every(Boolean)&&result.blocked&&result.stale&&result.protectedVersion)
  assert.deepEqual(result.overlap,[])
  assert.equal(result.contrast.proposal.patches.length,0)
  assert.match(result.contrast.rejected[0].reason,/对比度/)
  assert.deepEqual(result.master.proposal.patches,[])
  assert.ok(result.master.rejected.some(item=>item.id==='master/caption'&&item.reason.includes('母版')))
  ok('母版文字存在溢出时说明跳过原因，避免在修复单页时改变共用文字')
  ok('锁定对象、出血、叠字、公式、动效、链接、连接线端点和低对比度风险受到保护，忽略隐藏组合和主动允许的重叠')
  ok('修改上限、边距与间隔拒绝无效参数，生成时保留输入快照，过期建议不能覆盖原稿')
}
async function interfaceTest(page){
  await page.evaluate(p=>Yingye.preview(p),sample)
  const original=await page.evaluate(()=>Yingye.getProject())
  await page.click('[data-tab="review"]')
  await page.click('#layoutSuggest')
  const open=page.locator('#patchReview[open]')
  await open.waitFor({timeout:5000})
  assert.equal(await page.locator('#patchPage option').count(),1)
  assert.equal(await page.locator('#patchList li').count(),5)
  assert.equal(await page.locator('.patchFrame span:visible').count(),10)
  await page.uncheck('#patchOutline')
  assert.equal(await page.locator('.patchFrame span:visible').count(),0)
  await page.click('#patchCancel')
  assert.deepEqual(await page.evaluate(()=>Yingye.getProject()),original)
  await page.click('#layoutOptions summary')
  await page.selectOption('#layoutScope','all')
  await page.fill('#layoutMargin','20')
  await page.click('#layoutSuggest')
  await open.waitFor()
  await page.uncheck('#patchInclude')
  await page.selectOption('#patchPage','1')
  await page.uncheck('#patchInclude')
  assert.ok(await page.locator('#patchAccept').isDisabled())
  await page.check('#patchInclude')
  await page.click('#patchAccept')
  await open.waitFor({state:'hidden'})
  const next=await page.evaluate(()=>Yingye.getProject())
  assert.deepEqual(next.slides[0],original.slides[0])
  assert.equal(next.slides[1].layers[0].x,20)
  await page.click('#undo')
  assert.deepEqual(await page.evaluate(()=>Yingye.getProject()),original)
  await page.click('#redo')
  assert.deepEqual(await page.evaluate(()=>Yingye.getProject()),next)
  ok('编辑器预览标出文字框，取消不改稿，整稿可按页取舍，全部取消后禁用提交，采用后可整体撤销和重做')
}
function cli(){
  const dir='.build/test/layout'
  fs.mkdirSync(dir,{recursive:true})
  const input=path.join(dir,'sample.json'),out=path.join(dir,'suggest.json')
  fs.writeFileSync(input,JSON.stringify(sample))
  const run=(...args)=>spawnSync(process.execPath,['scripts/plan.cjs',input,'--out='+out,...args],{encoding:'utf8'})
  const args=['--suggest-layout','--pages=2','--margin=20','--gap=12','--max-move=60','--max-changes=1']
  const report=run(...args,'--layout-report')
  assert.equal(report.status,0,report.stderr)
  const verbose=JSON.parse(fs.readFileSync(out))
  assert.deepEqual(verbose.limits,{margin:20,gap:12,maxMove:60,maxChanges:1})
  assert.equal(verbose.proposal.patches[0].slideId,'detail')
  assert.equal(verbose.rejected.length,1)
  const plain=run(...args)
  assert.equal(plain.status,0,plain.stderr)
  assert.deepEqual(JSON.parse(fs.readFileSync(out)),verbose.proposal)
  assert.notEqual(run('--suggest-layout','--pages=0').status,0)
  assert.notEqual(run('--gap=10').status,0)
  assert.deepEqual(JSON.parse(fs.readFileSync(out)),verbose.proposal)
  ok('命令行用实际页码和布局约束返回可预览修改，可选报告解释跳过原因，无效设置不覆盖已有输出')
}
withStudio(async page=>{await basic(page);await protections(page);await interfaceTest(page)}).then(cli).catch(e=>{console.error(e);process.exitCode=1})
