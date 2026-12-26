const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {withStudio,exportPptx}=require('../scripts/browser.cjs')
const dir=path.resolve('.build/test/design'),ok=t=>console.log('✓',t)
fs.mkdirSync(dir,{recursive:true})
const input={
name:'品牌',design:{tokens:{brand:'#163695',ink:'$brand',paper:'#F2F8FB'},styles:{main:{color:'$ink',size:29},large:{extends:'main',bold:true}}},master:[{id:'f',type:'text',x:12,y:650,w:180,h:52,text:'品牌',style:'main'}],
components:{label:{w:222,h:100,layers:[{type:'text',id:'ttl',x:0,y:0,w:205,h:80,style:'large',text:'共用'}]},card:{w:290,h:140,layers:[{id:'bg',type:'rect',x:0,y:0,w:290,h:140,color:'#ffffff'},{id:'tag',type:'use',x:32,y:30,component:'label',overrides:{ttl:{text:'内部'}}}]}},
slides:[{id:'pg',type:'canvas',layers:[{type:'use',id:'hero',component:'card',x:30,y:40,w:290,h:140,overrides:{'tag/ttl':{text:'第一例'}}},{type:'use',id:'copy',component:'card',x:340,y:40,w:290,h:140}],masterOverrides:{f:{text:'首页'}}},{id:'next',type:'canvas',layers:[]}]}

withStudio(async page=>{
  page.setDefaultTimeout(6000)
  const result=await page.evaluate(async p=>{
    const api=Yingye,before=JSON.stringify(p)
    const local=api.updateDesign(p,{instances:[
      {slideId:'pg',objectId:'hero',overrides:{'tag/ttl':{size:37}}},
      {slideId:'pg',objectId:'copy',overrides:{'tag/ttl':{color:'#5000CE'}}}
    ]})
    const q=api.updateDesign(local,{tokens:{brand:'#A7C137'},styles:{main:{size:25}},
      components:{label:{...p.components.label,layers:[{...p.components.label.layers[0],italic:true}]}},
      master:[{...p.master[0],text:'共享修改'}]})
    const [front,a,b]=api.toCanvas(q,0).layers,last=api.toCanvas(q,1).layers[0]
    const trace=api.inspectDesign(q).slides[0].objects.find(o=>o.objectId==='hero/tag/ttl')
    function info(t){const l=t.children[1].children[0];return [l.text,l.color,l.size,l.italic,l.bold]}
    const reset=api.updateDesign(q,{instances:[{slideId:'pg',objectId:'hero',overrides:{'tag/ttl':{text:null}}}],
      masters:[{slideId:'pg',overrides:null}]})
    const [base,t]=api.toCanvas(reset,0).layers
    const pptx=await api.exportPptx(q),xml=await JSZip.loadAsync(pptx)
    const slides=await Promise.all([1,2].map(i=>xml.file('ppt/slides/slide'+i+'.xml').async('string')))
    const failures=[]
    for(const patch of [
      {tokens:{brand:'$ink'}},{styles:{main:{extends:'large'}}},
      {components:{label:p.components.card}},{components:{card:null}},
      {components:{dead:{w:1,h:1,layers:[{type:'use',component:'dead'}]}}},
      ...[{name:{color:'#010203'}},{'tag/ttl':{type:'text'}},{'tag/ttl':{color:'$nonexistent'}},
        {'tag/ttl':{size:0}},{'tag/ttl':{jump:'next'}},{'tag/ttl':{src:'x'}},JSON.parse('{"__proto__":{"size":50}}')]
        .map(overrides=>({instances:[{slideId:'pg',objectId:'hero',overrides}]}))
    ]){
      try{api.updateDesign(p,{masters:[{slideId:'pg',overrides:{f:{text:'不应写入'}}}],...patch});failures.push('')}catch(e){failures.push(e.message)}
    }
    const round=await api.auditRoundTrip(q,pptx)
    window.designDeck=q
    return {same:before===JSON.stringify(p),failures,trace,a:info(a),b:info(b),t:info(t),footer:[front.text,last.text,base.text],
      shared:slides.map(s=>[s.includes('showMasterSp="0"'),s.includes('master/f')]),round:round.issues}
  },input)
  assert.ok(result.same)
  assert.deepEqual(result.a,['第一例','#A7C137',37,true,true])
  assert.deepEqual(result.b,['内部','#5000CE',25,true,true])
  assert.deepEqual(result.t,['内部','#A7C137',37,true,true])
  assert.deepEqual(result.footer,['首页','共享修改','共享修改'])
  assert.deepEqual(result.trace.instances,['hero','hero/tag'])
  assert.deepEqual(result.trace.fields.color,{source:'style',name:'main',tokens:['ink','brand']})
  assert.deepEqual(result.trace.fields.text,{source:'override',owner:'hero'})
  assert.ok(result.failures.every(Boolean),JSON.stringify(result.failures))
  assert.deepEqual(result.shared,[[true,true],[false,false]])
  assert.deepEqual(result.round,[])
  await exportPptx(page,path.join(dir,'design.pptx'),'designDeck')
  ok('嵌套组件按字段继承、追踪来源与重置，局部母版和共享母版均可编辑并通过两轮回读')
  ok('变量、样式、组件循环和无效覆盖整批拒绝，原工程不变')
  const joined=await page.evaluate(async p=>{
    const api=Yingye
    const other=api.updateDesign(p,{tokens:{brand:'#EF5609',paper:'#EEEEEE'}})
    const merged=await api.appendProject(p,other)
    const shot=(deck,i)=>api.renderSlide(deck,i,{width:400})
    const same=[await shot(p,0)===await shot(merged,0),await shot(other,0)===await shot(merged,2)]
    const changed=api.updateDesign(merged,{tokens:{'brand-2':'#000099'}})
    function colors(i){const layers=api.toCanvas(changed,i).layers;return [layers[0].color,layers[1].children[1].children[0].color]}
    return {same,def:merged.slides[2].layers[1].component,source:colors(0),added:colors(2),id:merged.slides[2].id}
  },input)
  assert.notEqual(joined.id,'pg')
  assert.deepEqual(joined.same,[true,true])
  assert.equal(joined.def,'card-2')
  assert.deepEqual(joined.source,['#163695','#163695']);assert.deepEqual(joined.added,['#000099','#000099'])
  ok('追加保留实例、隔离同名组件和主题，逐页像素一致，追加后修改只作用于对应工程')
  await page.evaluate(p=>{Yingye.preview(p);choose('hero')},input)
  const value=()=>page.evaluate(()=>Yingye.getProject().slides[0].layers[0].overrides)
  await page.fill('#override-text','新文案')
  await page.click('#applyLocalDesign')
  assert.deepEqual(await value(),{'tag/ttl':{text:'新文案'}})
  await page.click('#undo')
  assert.deepEqual(await value(),{'tag/ttl':{text:'第一例'}})
  await page.click('#redo')
  await page.getByRole('button',{name:'恢复默认文案'}).click()
  assert.equal(await value(),undefined)
  assert.equal(await page.inputValue('#override-text'),'内部')
  await page.evaluate(()=>choose(null))
  await page.locator('summary').filter({hasText:'只改本页母版'}).click()
  await page.fill('#override-text','单页页脚')
  await page.click('#applyLocalDesign')
  assert.equal(await page.evaluate(()=>Yingye.getProject().slides[0].masterOverrides.f.text),'单页页脚')
  ok('设计面板只提交改动项，支持母版单页编辑、重置、撤销与重做')
  const copied=await page.evaluate(p=>{
    p.slides[0].interactions=[{id:'act',mode:'once',on:{event:'click',sourceId:'hero/bg'},effects:[{targetId:'hero/tag/ttl',type:'fade'}]}]
    Yingye.preview(p);choose('hero');duplicateLayers()
    const q=Yingye.getProject(),s=q.slides[0]
    removeLayers()
    return {errors:Yingye.validate(q),actions:s.interactions,copyId:s.layers.at(-1).id,count:Yingye.getProject().slides[0].layers.length}
  },input)
  assert.equal(copied.count,3)
  assert.deepEqual(copied.errors,[])
  assert.equal(copied.actions[1].on.sourceId,copied.copyId+'/bg')
  assert.equal(copied.actions[1].effects[0].targetId,copied.copyId+'/tag/ttl')
  ok('复制组件重映射内部点击与目标，删除时保护内部引用')
}).catch(e=>{console.error(e);process.exitCode=1})
