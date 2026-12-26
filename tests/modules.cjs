// Check the entire round trip. No web server, module source files or
// automatic execution are available when the final HTML is opened.
const {withStudio,writeBlob,exportPptx}=require('../scripts/browser.cjs')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const dir=path.resolve('.build/test/modules')
fs.mkdirSync(dir,{recursive:true})
const out=name=>path.join(dir,name)
const ok=s=>console.log('✓',s)
async function main(page){
  const result=await page.evaluate(async()=>{
    const entries={
      'index.html':'<title>模块测试</title><link rel="modulepreload" href="js/app.js"><button id="counter">0</button><img id="icon"><script type="module" src="js/app.js"></script><script type="module">import {value} from "./js/state.mjs"; document.body.dataset.count=value</script>',
      'js/state.mjs':'globalThis.created=(globalThis.created||0)+1;export let value=1;export const add=()=>++value',
      'js/helper.js':'export {value,add as inc} from "./state.mjs"',
      'js/app.js':'import {value,inc} from "./helper.js";import "./state.mjs";const el=document.getElementById("counter");el.textContent=value;el.onclick=()=>{inc();el.textContent=value};document.querySelector("img").src=new URL("../asset.svg",import.meta.url).href;el.title="</script> & $& 演示"',
      'asset.svg':'<svg xmlns="http://www.w3.org/2000/svg" width="25" height="25"><rect width="20" height="20" fill="red"/></svg>',
      'package.json':'{"scripts":{"postinstall":"throw Error()"}}',
      'node_modules/fake.js':'throw Error("UNUSED")',
      'unused.mjs':'throw Error("UNUSED")'
    }
    const files=Object.entries(entries).map(([path,raw])=>new File([raw],path))
    const api=Yingye
    const packed=await api.importWeb(files)
    const archive=new JSZip()
    for(const [path,raw] of Object.entries(entries))archive.file('root/'+path,raw)
    const p=await api.webProject(await archive.generateAsync({type:'blob'}))
    const s=p.slides[0],l=s.layers[0]
    s.id='pair';l.w=610;l.h=520
    s.layers.push({...l,id:'second',x:650})
    p.slides.push({type:'canvas',id:'next',layers:[{...l,id:'third'}]})
    const live=await api.exportPptx(p,{office:{},requireInteractive:true})
    const check=await api.verifyExport(live,{plan:api.planExport(p,{target:'officeBundle'})})
    const imported=await api.importPptx(live)
    const back=imported.project
    window.webBack=back
    const html=await (await api.exportViewer(p)).text()
    const feedback=await JSZip.loadAsync(await api.feedbackBundle(p))
    const plain=await JSZip.loadAsync(await api.exportPptx(p))
    const normal=await plain.file('ppt/slides/slide1.xml').async('string')
    const json=await feedback.file('inspect.json').async('string')
    return {modules:packed.modules,resources:packed.resources,links:packed.links,
      same:back.slides.every(x=>x.layers.every(w=>w.html===packed.html)),
      errors:check.errors,auto:!!window.created||!!document.querySelector('iframe'),
      leaks:[html,normal,json].some(v=>v.includes('yy-local-')||v.includes('globalThis.created')),
      unrelated:/UNUSED|postinstall/.test(packed.html)}
  })
  assert.deepEqual(result.modules,['js/app.js','js/helper.js','js/state.mjs'])
  assert.equal(result.resources.length,4)
  assert.equal(result.links.length,5)
  assert.equal(result.auto||result.leaks||result.unrelated,false)
  assert.deepEqual(result.errors,[])
  assert.ok(result.same)
  ok('文件夹与 ZIP 打包静态模块图，资源按需去重，PPTX 往返保留，导入与静态交付不执行或泄露模块')
  await exportPptx(page,out('modules.pptx'),'webBack',{office:{}})
  await writeBlob(page,out('modules.html'),async()=>readURL(await Yingye.exportInteractive(window.webBack)))
  const reader=await page.context().browser().newPage()
  const errors=[]
  reader.on('pageerror',e=>errors.push(e.message))
  reader.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,220))})
  await reader.route(/^https?:/,route=>{errors.push('联网');return route.abort()})
  reader.setDefaultTimeout(5000)
  try{
    await reader.goto(pathToFileURL(out('modules.html')).href)
    assert.equal(await reader.locator('iframe').count(),0)
    const activate=()=>reader.locator('#webviews button').first().click()
    const frame=i=>reader.locator('#webviews iframe').nth(i).contentFrame()
    const get=i=>frame(i).locator('#counter')
    await activate()
    await activate()
    for(const i of [0,1]){
      await get(i).waitFor()
      assert.equal(await get(i).getAttribute('title'),'</script> & $& 演示')
      assert.deepEqual(await get(i).evaluate(el=>[el.textContent,window.created,document.body.dataset.count]),['1',1,'1'])
      assert.equal(await frame(i).locator('#icon').evaluate(async e=>{await e.decode();return e.naturalWidth}),25)
    }
    await get(0).click()
    assert.equal(await get(0).textContent(),'2')
    assert.equal(await get(1).textContent(),'1')
    await reader.click('#forward')
    assert.equal(await reader.locator('iframe').count(),0)
    await activate()
    assert.equal(await get(0).textContent(),'1')
    await reader.click('#stopWeb')
    assert.equal(await reader.locator('iframe').count(),0)
    assert.deepEqual(errors,[])
  }catch(e){if(errors.length)console.error(errors);throw e}
  finally{await reader.close()}
  ok('实测交互 HTML 的模块共享、实时绑定、内嵌 SVG、三实例隔离及停止释放，全程无网络请求')
  const messages=await page.evaluate(async()=>{
    const cases=[
      {'a.js':'import "./b.js"','b.js':'import "./a.js"'},
      {'a.js':'export * from "./b.js"','b.js':'import "./missing.mjs"'},
      {'a.js':'const f="a"; import(f)'},
      {'a.js':'import "some-package"'},
      {'a.js':'import "https://example.com/lib.js"'},
      {'a.js':'import "../out.js"'},
      {'a.js':'console.log(import.meta.url)'},
      {'a.js':'export const x='},
      {'a.js':'new URL(file,import.meta.url)'},
      {'index.html':'<script>import("./lazy.js")</script>'},
      {'index.html':'<script type="importmap">{}</script>'},
      Object.fromEntries([['a.js','import "./0.js"'],...Array.from({length:65},(_,i)=>[i+'.js','import "./'+(i+1)+'.js"'])]),
      {'a.js':Array.from({length:256},(_,i)=>'import "./'+i+'.js"').join(';'),...Object.fromEntries(Array.from({length:256},(_,i)=>[i+'.js','']))}
    ]
    const errors=[]
    for(const t of cases){
      const entries={'index.html':'<script type="module" src="./a.js"></script>',...t}
      try{await Yingye.importWeb(Object.entries(entries).map(([k,v])=>new File([v],k)));errors.push('')}
      catch(e){errors.push(e.message)}
    }
    return errors
  })
  for(const [i,part] of ['a.js → b.js → a.js','a.js → b.js → missing.mjs','动态','相对路径','相对路径','超出','import.meta','语法','字面量','动态','importmap','64 层','256 个'].entries())
    assert.ok(messages[i]?.includes(part),i+' '+messages[i])
  ok('拒绝循环、缺失、动态、远程、越界、语法与模块数量超限，错误含本地依赖链')
}
withStudio(main).catch(e=>{console.error(e);process.exitCode=1})
