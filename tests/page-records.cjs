const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {withStudio,exportPptx}=require('../scripts/browser.cjs')
const dir=path.resolve('.build/test/page-records')
fs.mkdirSync(dir,{recursive:true})
const ok=t=>console.log('✓',t)

async function identifiers(page){
  const result=await page.evaluate(async()=>{
    const api=Yingye
    const label={type:'text',x:40,y:18,w:310,h:62,text:'主标题',size:32}
    const p={name:'匿名图层',master:[label],components:{badge:{w:380,h:100,layers:[label]}},slides:[
      {type:'canvas',layers:[{...label,y:122,id:'layer-2'},{...label,y:222},
        {type:'use',component:'badge',x:0,y:332},
        {type:'group',x:15,y:467,w:880,h:120,children:[label,{...label,x:420,id:'layer-4.1'}]}]},
      {type:'canvas',id:'slide-1',layers:[{...label,y:135}]}]}
    const before=JSON.stringify(p)
    const plan=api.planExport(p),stable=api.prepareProject(p)
    const file=await api.exportPptx(p),check=await api.verifyExport(file,{plan})
    const audit=await api.auditRoundTrip(p,file)
    const bad=structuredClone(p)
    bad.slides[0].layers[1].id='layer-2'
    const html=await api.viewerData(p,{width:320})
    const handout=await api.exportPdf(p,{width:320})
    const patched=api.patchElement(p,0,'layer-2-',{text:'改过的标题'})
    return {safe:JSON.stringify(p)===before,valid:api.validate(p),repeated:api.validate(bad),
      stable:JSON.stringify(stable)===JSON.stringify(api.prepareProject(stable)),audit:audit.ok,errors:check.errors,
      ids:plan.pages.map(v=>[v.slideId,...v.objects.map(l=>l.objectId)]),
      inspected:api.inspectLayout(p,0).elements.map(l=>l.id),patched:patched.slides[0].layers[1].text,
      viewer:html.pages.length,pdf:handout.size}
  })
  assert.deepEqual(result.valid,[])
  assert.ok(result.repeated.some(s=>s.includes('重复')))
  assert.deepEqual(result.errors,[])
  assert.deepEqual(result.ids,[['slide-1-','master/layer-1','layer-2','layer-2-','layer-3','layer-3/layer-1','layer-4','layer-4.1-','layer-4.1'],
    ['slide-1','master/layer-1','layer-1']])
  assert.deepEqual(result.inspected,result.ids[0].slice(1))
  assert.equal(result.patched,'改过的标题')
  assert.ok(result.safe&&result.stable&&result.audit&&result.viewer===2&&result.pdf>1000)
  ok('匿名图层避开显式 ID，母版、嵌套组件和组合在预检、导出、两轮回读与局部改字时标识一致')
}
function project(){
  return {name:'页面记录',slides:['a','b'].map(id=>({
    id,type:'canvas',title:id,notes:'内部讲稿',layers:[
      {type:'ellipse',id:'dot',x:80,y:310,w:92,h:92},
      {type:'text',id:'label',x:460,y:300,w:310,h:110,text:id,size:46}],
    interactions:[{id:'show',on:{event:'click',sourceId:'dot'},mode:'once',effects:[{type:'appear',targetId:'label'}]}]
  })),delivery:{requires:['a','b'].map(slideId=>({slideId,objectId:'label',ability:'editText'}))},
  playback:{useNotes:false,actions:['a','b'].flatMap(slideId=>[{slideId,sourceId:'dot',at:120},{slideId,action:'end',at:800}]),
    captions:['a','b'].map(slideId=>({slideId,start:60,end:720,text:'字幕 '+slideId}))}}
}
async function edit(page){
  await page.evaluate(p=>Yingye.preview(p),project())
  async function read(){
    return page.evaluate(async()=>{
      const p=Yingye.getProject(),api=Yingye
      const reel=await api.createTimeline(p,{width:320,requires:[]})
      try{
        return {ids:p.slides.map(s=>s.id),allowed:api.planExport(p).canExport,
          contracts:p.delivery.requires.map(r=>r.slideId),events:reel.chapters.map(c=>c.actions.map(e=>[e.slideId,e.at])),
          cues:reel.subtitles.map(c=>[c.slideId,c.start,c.end,c.text]),playback:p.playback}
      }finally{reel.dispose()}
    })
  }
  const base=await read()
  await page.click('#copy')
  const copy=await read(),dest=copy.ids[1]
  assert.equal(copy.ids.length,3)
  assert.equal(new Set(copy.ids).size,3)
  assert.deepEqual(copy.contracts,['a','b',dest])
  assert.deepEqual(copy.events[1],[[dest,120],[dest,800]])
  assert.deepEqual(copy.cues[1],[dest,860,1520,'字幕 a'])
  await page.click('#down')
  assert.deepEqual((await read()).ids,['a','b',dest])
  await page.click('#delete')
  assert.deepEqual(await read(),base)
  await page.click('#undo')
  assert.deepEqual((await read()).ids,['a','b',dest])
  await page.click('#redo')
  assert.deepEqual(await read(),base)
  await page.click('#delete')
  const last=await read()
  assert.deepEqual(last.ids,['a'])
  assert.deepEqual(last.contracts,['a'])
  assert.equal(last.playback.actions.length,2)
  assert.equal(last.playback.captions.length,1)
  assert.ok(last.allowed)
  await exportPptx(page,path.join(dir,'remaining.pptx'))
  await page.click('#undo')
  assert.deepEqual(await read(),base)
  ok('实际复制、移页、删除、撤销与重做保留各页点击、字幕和交付要求，删页后可重新导出 PPTX 和视频时间轴')
}
async function append(page){
  const result=await page.evaluate(async p=>{
    const api=Yingye,extra=structuredClone(p),warnings=[]
    p.delivery.offline=true
    extra.delivery.offline=false
    extra.delivery.allowExternalRuntime=false
    extra.playback.useNotes=true
    extra.playback.hold=2100
    extra.playback.captions[0].text='追加字幕'
    extra.playback.captions.pop()
    const before=JSON.stringify([p,extra])
    const both=await api.appendProject(p,extra,{onWarning:t=>warnings.push(t)})
    const reel=await api.createTimeline(both,{width:320,requires:[]})
    const events=reel.chapters.map(c=>c.actions.map(e=>e.slideId))
    const captions=reel.subtitles.map(c=>[c.slideId,c.text])
    reel.dispose()
    const plan=api.planExport(both)
    const check=await api.verifyExport(await api.exportPptx(both),{plan})
    const invalid=structuredClone(extra)
    invalid.playback.actions[0].slideId='missing'
    let error
    try{await api.appendProject(p,invalid)}catch(e){error=e.message}
    return {safe:JSON.stringify([p,extra])===before,ids:both.slides.map(s=>s.id),events,captions,delivery:both.delivery,
      ok:check.ok,can:plan.canExport,error,warnings}
  },project())
  assert.equal(new Set(result.ids).size,4)
  assert.ok(result.safe&&result.ok&&result.can&&result.delivery.offline&&!result.delivery.allowExternalRuntime)
  assert.deepEqual(result.delivery.requires.map(r=>r.slideId),result.ids)
  assert.deepEqual(result.events,result.ids.map(id=>[id,id]))
  assert.deepEqual(result.captions,[['a','字幕 a'],['b','字幕 b'],[result.ids[2],'追加字幕']])
  assert.match(result.warnings.join(''),/停留/)
  assert.match(result.error,/不存在/)
  ok('重名拼稿同步映射动作、字幕和交付要求，禁用讲稿的设置不被放宽，缺页拒绝且不覆盖原稿')
}
withStudio(async page=>{
  page.setDefaultTimeout(7000)
  await identifiers(page)
  await edit(page)
  await append(page)
}).catch(e=>{console.error(e);process.exitCode=1})
