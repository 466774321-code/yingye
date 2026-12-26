const assert=require('node:assert/strict')
const {withStudio}=require('../scripts/browser.cjs')
const ok=title=>console.log('✓',title)
async function scopedReview(page){
  const report=await page.evaluate(async()=>{
    const api=Yingye
    const p={name:'按页诊断',slides:['one','secret-slide','three'].map((id,i)=>({
      id,type:'canvas',notes:'secret note',
      layers:[{id:'text-'+id,type:'text',size:46,x:80,y:180,w:500,h:90,text:'Title '+id,
        font:'YingyeUnavailable2783',...(i===0?{jump:'secret-slide'}:{})}]
    }))}
    const raw=JSON.stringify(p)
    const expected=await api.revision(p),full=await api.review(p)
    const layoutFn=layout
    let layouts=0
    try{
      layout=(...args)=>{layouts++;return layoutFn(...args)}
      const pages=[2,0],bundle=api.feedbackBundle(p,{pages})
      pages.reverse()
      const zip=await JSZip.loadAsync(await bundle)
      const calls=layouts
      const json=await zip.file('inspect.json').async('string')
      const short=JSON.parse(json),selected=await api.review(p,{pages:[2,0]})
      const overview=await api.renderOverview(p,{pages:[2,0]})
      const matches=await zip.file('overview.png').async('base64')===overview.split(',')[1]
      const fullSize=await zip.file('slides/03.png').async('base64')===(await api.renderSlide(p,2)).split(',')[1]
      const snapshot=JSON.stringify(p)===raw
      p.slides[1].layers.push({type:'image',id:'secret-image',src:'data:image/png;base64,AAAA',x:90,y:100,w:80,h:80})
      const other=await JSZip.loadAsync(await api.feedbackBundle(p,{pages:[0]}))
      const rejected=[]
      for(const options of [{pages:[1]},{pages:[2,2]},{pages:[0,3]}]){
        try{await api.feedbackBundle(p,options);rejected.push(false)}catch{rejected.push(true)}
      }
      const old=short.baseRevision
      const updated=JSON.parse(await other.file('inspect.json').async('string')).baseRevision
      p.slides[1].layers[1].w=-1
      const structural=await api.review(p,{pages:[0]})
      return {calls,matches,fullSize,changed:old===expected&&old!==updated,hidden:/secret/.test(json),
        substitutes:short.fonts.flatMap(f=>f.substitutions.map(r=>r.index)),jump:short.pages[1].elements[0].hasSlideLink,
        snapshot,rejected,invalid:structural.errors.length,files:zip.file(/\.png$/).map(f=>f.name).sort(),
        order:short.pages.map(v=>v.index),exports:short.export.pages.map(v=>v.index),
        counts:[short.export.total,short.export.text.editable],same:JSON.stringify(selected.pages)===JSON.stringify([full.pages[2],full.pages[0]])}
    }finally{layout=layoutFn}
  })
  assert.equal(report.calls,3)
  assert.ok(report.matches&&report.fullSize&&report.changed&&report.snapshot&&report.same)
  assert.ok(report.jump&&!report.hidden&&report.invalid&&report.rejected.every(Boolean))
  assert.deepEqual(report.substitutes,[0,2])
  assert.deepEqual(report.order,[2,0])
  assert.deepEqual(report.exports,[2,0])
  assert.deepEqual(report.counts,[3,3])
  assert.deepEqual(report.files,['overview.png','slides/01.png','slides/03.png'])
  ok('选页反馈每页仅排版一次，截图与指定顺序一致，排除其他页的字体明细与跳转目标，保留整稿计数和版本检查')
}
async function test(page){
  await scopedReview(page)
  const info=await page.evaluate(async()=>{
    const api=Yingye,p=structuredClone(clickStudy)
    p.slides[0].notes='private notes'
    p.slides[0].layers[0].href='https://example.org/path?privateToken=test'
    p.slides[0].layers.push({type:'webview',x:12,y:10,w:160,h:50,id:'demo',html:'private markup',javascript:'/*private script*/'},
      {type:'rect',x:0,y:0,w:30,h:30,id:'fixed',locked:true})
    p.slides[1].layers[0].text='another slide'
    const zip=await JSZip.loadAsync(await api.feedbackBundle(p,{pages:[0]}))
    const raw=await zip.file('inspect.json').async('string')
    if(/private|another slide/.test(raw))throw Error('多余的反馈内容')
    const report=JSON.parse(raw)
    const {baseRevision}=report
    const batch={baseRevision,patches:[{id:'title',slideId:'reveal',changes:{x:110}}]}
    const before=JSON.stringify(p)
    const q=await api.applyRevision(p,batch)
    const stale=structuredClone(p)
    stale.slides.reverse()
    const malformed=[{changes:{text:'替换'}},{changes:{size:20}},{changes:{w:Infinity}},{changes:{h:0}},{changes:{x:300}}, {extra:1},
      {id:'fixed'},{id:'label'},{id:'detail'},{id:'demo'},{id:'nonexistent'},{id:'button'},{slideId:'unknown'},
      {id:'hint',changes:{y:385}},{id:'title',changes:{y:430}},{slideId:'independent',id:'step'}]
    const errors=[]
    for(const bad of malformed){
      const patch={...batch.patches[0],...bad}
      try{await api.applyRevision(p,{baseRevision,patches:[patch]});errors.push('')}catch(e){errors.push(e.message)}
    }
    let staleRejected=false,atomic=false,duplicate=false
    try{await api.applyRevision(stale,batch)}catch(e){staleRejected=e.message.includes('STALE_REVISION')}
    try{await api.applyRevision(p,{baseRevision,patches:[...batch.patches,{...batch.patches[0],id:'button'}]})}catch{atomic=JSON.stringify(p)===before}
    try{await api.applyRevision(p,{baseRevision,patches:[...batch.patches,...batch.patches]})}catch{duplicate=true}
    const reordered={slides:p.slides,name:p.name,theme:'pine'}
    if(await api.revision(reordered)!==baseRevision)throw Error('等价的工程被误判为两个版本')
    const html=api.parse('<article data-slide="a"><h1 data-id="t" style="width:420px;font-size:42px">标题</h1></article>')
    const htmlPatch={baseRevision:await api.revision(html),patches:[{slideId:'a',id:'t',changes:{x:32}}]}
    window.htmlTest={html,htmlPatch}
    const preview=await api.previewRevision(html,htmlPatch)
    let blocked=false
    try{await api.applyRevision(html,htmlPatch)}catch(e){blocked=e.message.includes('画布')}
    const canvas=await api.applyRevision(html,htmlPatch,{allowConversion:true})
    return {files:Object.keys(zip.files),fields:report.pages[0].elements.find(o=>o.id==='title').allowedChanges,
      protected:report.pages[0].elements.find(o=>o.id==='button').allowedChanges,staleRejected,atomic,duplicate,
      original:JSON.stringify(p)===before,changed:q.slides[0].layers[1].x,errors,blocked,converted:canvas.slides[0].type,
      warnings:preview.conversions,html:html.slides[0].type}
  })
  assert.ok(info.files.includes('slides/01.png')&&!info.files.includes('slides/02.png'))
  assert.deepEqual(info.fields,['x','y','w','h'])
  assert.deepEqual(info.protected,[])
  assert.ok(info.errors.every(Boolean),JSON.stringify(info.errors))
  assert.equal(info.changed,110)
  assert.ok(info.original&&info.atomic&&info.staleRejected&&info.duplicate)
  assert.ok(info.blocked&&info.converted==='canvas'&&info.html==='html'&&info.warnings.length===1)
  ok('指定页反馈排除链接、网页和讲稿，版本受控修改拒绝过期、越权、遮挡与部分成功')
  await page.evaluate(()=>Yingye.preview(window.htmlTest.html))
  await page.click('#ai')
  await page.fill('#json',await page.evaluate(()=>JSON.stringify(window.htmlTest.htmlPatch)))
  await page.click('#patch')
  await page.locator('#patchReview[open]').waitFor({timeout:5000})
  assert.ok(await page.locator('#patchAccept').isDisabled())
  assert.equal(await page.evaluate(()=>project.slides[0].type),'html')
  await page.click('#patchCancel')
  await page.click('#patch')
  await page.check('#patchChoice')
  await page.click('#patchAccept')
  await page.locator('#patchReview[open]').waitFor({state:'hidden'})
  assert.equal(await page.evaluate(()=>project.slides[0].type),'canvas')
  await page.click('#undo')
  assert.equal(await page.evaluate(()=>project.slides[0].type),'html')
  ok('HTML 回写前确认转换，取消无变化，接受后可整体撤销')
  const proof=await page.evaluate(async()=>{
    const api=Yingye
    const p={name:'fixture',slides:[{id:'s1',type:'canvas',layers:[
      {id:'title',type:'text',x:92,y:112,w:760,h:28,size:68,text:'Test / 01234'}
    ]},{id:'s2',type:'canvas',layers:[{id:'body',type:'text',text:'original',x:30,y:180,w:380,h:90}]}]}
    const {proposal}=await api.suggestLayout(p)
    const changed=await api.applyRevision(p,proposal)
    const a=await api.renderSlide(p),b=await api.renderSlide(p,1)
    const offset=api.patchElement(p,0,'title',{x:96,y:109})
    const shifted=await api.renderSlide(offset)
    const dirty=structuredClone(p)
    dirty.slides[0].layers.push({type:'rect',x:960,y:650,w:24,h:16,color:'#2200CC'})
    const wrong=await api.renderSlide(dirty)
    const hashes=new Map()
    for(const u of [a,b,shifted,wrong])hashes.set(u,await api.revision(await (await fetch(u)).blob()))
    async function run(mode){
      let original
      const r=await api.refineLayout(p,async (blob,{phase,count})=>{
        if(phase==='baseline')original=blob
        else if(mode==='stop')throw Error('停止')
        const frames=phase==='baseline'?[shifted,b]:mode==='page'?[a,a]:mode==='region'?[wrong,b]:mode==='same'?[shifted,b]:[a,b]
        const evidence={fingerprint:await api.revision(blob),method:'render',application:'test',build:'1',width:1280,height:720,count,
          environment:{fontSet:'same'},screens:frames.map((url,index)=>({file:(index+1)+'.png',index,sha256:hashes.get(url)}))}
        return {count,read:i=>frames[i],evidence}
      })
      return {original:r.blob===original,editable:r.report.textAfter.editable,patches:r.report.patches,reason:r.report.rejected[0]?.reason}
    }
    return {initial:api.detectOverflow(p).length,remaining:api.detectOverflow(changed).length,good:await run('good'),
      same:await run('same'),page:await run('page'),region:await run('region'),stop:await run('stop')}
  })
  assert.ok(proof.initial===1&&!proof.remaining)
  assert.equal(proof.good.editable,2)
  assert.equal(proof.good.patches.length,1)
  assert.equal(proof.good.patches[0].changes.x,88)
  assert.equal(proof.good.patches[0].changes.y,115)
  for(const key of ['same','page','region','stop'])assert.ok(proof[key].original&&proof[key].reason&&!proof[key].patches.length)
  ok('文字框扩容后保持可编辑，像素位移复测只采纳实质改善，其他区域、跨页退化和中断回退原件')
}
withStudio(test).catch(e=>{console.error(e);process.exitCode=1})
