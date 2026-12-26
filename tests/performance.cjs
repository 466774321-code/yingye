const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {withStudio}=require('../scripts/browser.cjs')
const {stats,fixture,compare}=require('../scripts/benchmark.cjs')
const ok=t=>console.log('✓',t)
const clip='data:video/mp4;base64,'+fs.readFileSync(path.join(__dirname,'clip.mp4'),'base64')
const sample={version:1,environment:{browser:'A',cpu:'B'},runs:5,sizes:[{pages:10,source:'a',stats:{exportMs:stats([1,2,100,101,105])}}]}
assert.deepEqual(stats([5,10,6,2]),{median:5.5,max:10})
assert.equal(stats([null,NaN]),null)
const slower=structuredClone(sample)
slower.sizes[0].stats.exportMs.median=116
assert.equal(compare(sample,slower)[0].status,'REVIEW')
assert.equal(compare(sample,{...slower,runs:1})[0].status,'NOT_COMPARABLE')
assert.equal(compare(sample,{...slower,environment:{}})[0].status,'NOT_COMPARABLE')
assert.equal(compare(sample,slower)[1].status,'NOT_COMPARABLE')
ok('性能指标按中位数与峰值汇总，样本不足或环境变化跳过比较，同机超过 15% 提醒复核')

withStudio(async page=>{
  page.setDefaultTimeout(5000)
  const decoded=await page.evaluate(async()=>{
    const native=HTMLImageElement.prototype.decode,pool=new Map()
    const c=canvasOf(41,13)
    c.getContext('2d').fillRect(0,0,41,13)
    const src=c.toDataURL()
    try{
      HTMLImageElement.prototype.decode=async function(){
        await native.call(this)
        throw new DOMException('Async decode unavailable','EncodingError')
      }
      const img=await getImage(src,pool).promise
      const invalid='data:image/png;base64,AAAA'
      const bad=await getImage(invalid,pool).promise
      return [img?.naturalWidth,img?.naturalHeight,pool.has(src),bad,pool.has(invalid)]
    }finally{HTMLImageElement.prototype.decode=native}
  })
  assert.deepEqual(decoded,[41,13,true,null,false])
  ok('浏览器拒绝异步解码后另行确认已加载图片的像素，损坏图片不进入缓存')
  const evidence=await page.evaluate(async p=>{
    const api=Yingye
    const c=canvasOf(40,20)
    c.getContext('2d').fillRect(4,1,7,8)
    const poster=c.toDataURL()
    for(const s of p.slides)for(const l of s.layers)if(l.poster)l.poster=poster
    p.delivery={requires:[{slideId:'p1',objectId:'title',ability:'editText'}]}
    const previous=JSON.stringify(p),ref=await api.revision(p),pool=imagePool.size
    const stops=[]
    for(const phase of ['before','layout','slides','package','normalize','charts','native','compress','verify','done','bundle','widgets']){
      const abort=new AbortController(),signal=abort.signal
      if(phase==='before')abort.abort()
      const opts={signal,onStage({stage}){if(stage===phase)abort.abort()}}
      try{
        if(phase==='bundle'||phase==='widgets')await api.exportOfficeBundle(p,{...opts,full:phase==='widgets'})
        else await api.exportPptx(p,opts)
        stops.push([phase,'NOT_ABORTED'])
      }catch(e){stops.push([phase,e.name])}
    }
    const pages=[]
    const blob=await api.exportPptx(p,{progress:n=>pages.push(n)})
    const report=await api.verifyExport(blob,{plan:api.planExport(p)})
    const cancel=new AbortController()
    cancel.abort()
    let aborted
    try{await api.verifyExport(blob,{signal:cancel.signal})}catch(e){aborted=e.name}
    const recovery=await api.exportOfficeBundle(p)
    const zip=await JSZip.loadAsync(recovery)
    const stable=await api.revision(p)===ref&&previous===JSON.stringify(p)
    return {stops,pages,web:Object.keys(zip.files),ok:report.ok,errors:report.errors,stable,
      independent:imagePool.size===pool&&!imagePool.has(poster),aborted}
  },fixture(10,clip))
  assert.equal(evidence.stops.length,12)
  assert.ok(evidence.stops.every(([,name])=>name==='AbortError'),JSON.stringify(evidence.stops))
  assert.deepEqual(evidence.pages,Array.from({length:10},(_,i)=>i+1))
  assert.deepEqual(evidence.web.sort(),['Start-Windows.cmd','slides.pptx'])
  assert.equal(evidence.aborted,'AbortError')
  assert.ok(evidence.ok&&evidence.independent&&evidence.stable,JSON.stringify(evidence))
  ok('12 个阶段可取消、无残留解码图像，原数据不变，重试完成实际 PPTX 核对和两文件打包')
  let downloads=0
  page.on('download',()=>downloads++)
  const ui=await page.evaluate(async p=>{
    for(const s of p.slides){
      s.layers=s.layers.filter(l=>!['webview','media'].includes(l.type))
    }
    const api=Yingye,old=layout
    let calls=0
    api.preview(p)
    layout=function(...args){calls++;return old(...args)}
    const trace={}
    try{
      const initial=JSON.stringify(api.getProject())
      for(let i=0;i<5;i++){$('name').value='本地编辑'+i;$('name').dispatchEvent(new Event('input'))}
      trace.calls=calls
      trace.hasWeb=checkForWebContent()
      slideNow().layers[0].h=-1;draw();go(1)
      trace.blocked=$('download').disabled
      go(0);slideNow().layers[0].h=66;draw()
      trace.enabled=!$('download').disabled
      trace.fixed=JSON.stringify({...api.getProject(),name:p.name})===JSON.stringify({...JSON.parse(initial),name:p.name})
      const start=calls
      project.mode='edit';draw()
      trace.modeCalls=calls-start
      trace.newMode=project.mode
      $('download').click()
      trace.cancelVisible=!$('cancelDeck').hidden
      $('cancelDeck').click()
      await new Promise(r=>setTimeout(r,50))
      trace.cleaned=$('cancelDeck').hidden&&!$('download').disabled
    }finally{layout=old}
    return trace
  },fixture(30,clip))
  assert.equal(ui.calls,5)
  assert.equal(ui.modeCalls,30)
  assert.ok(ui.fixed&&!ui.hasWeb&&ui.enabled&&ui.blocked&&ui.cancelVisible&&ui.cleaned,JSON.stringify(ui))
  await page.evaluate(()=>{
    const s=slideNow()
    s.layers.push({id:'widget',type:'webview',x:10,y:20,w:310,h:210,html:'<b>测试</b>'})
    draw();go(1)
  })
  await page.click('#download')
  await page.locator('#webOutput[open]').waitFor()
  await page.evaluate(()=>{$('saveOffice').click();$('cancelOffice').click()})
  await page.locator('#saveOffice:enabled').waitFor()
  assert.ok(await page.isHidden('#cancelOffice'))
  assert.match(await page.textContent('#officeError'),/取消/)
  assert.equal(downloads,0)
  ok('30 页编辑只重排当前页，其他页错误和网页提示仍生效，全局改动触发整稿复核，两种取消按钮均阻止下载')
}).catch(e=>{console.error(e);process.exitCode=1})
