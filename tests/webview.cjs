const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {execFileSync}=require('node:child_process')
const JSZip=require('jszip')
const vm=require('node:vm')
const {EventEmitter}=require('node:events')
const {withStudio}=require('../scripts/browser.cjs')

const dir=path.resolve(__dirname,'../.build/test/webview')
fs.mkdirSync(dir,{recursive:true})
const out=name=>path.join(dir,name)
function ok(test,title){assert.ok(test,title);console.log('✓',title)}
async function launcher(zip){
  assert.deepEqual(Object.keys(zip.files).sort(),['Start-Windows.cmd','slides.pptx'])
  const code=await zip.file('Start-Windows.cmd').async('string')
  assert.match(code,/node.exe "%~f0"\r\n/)
  assert.doesNotMatch(code,/__YINGYE_PLAYER__/)
  return JSON.parse(code.match(/^const kit=(.+)$/m)[1])
}
async function launcherFiles(){
  // Test the repository's own .cmd template. Stub file selection and the
  // Windows process boundary so these cases run without Office or a network.
  const template=fs.readFileSync(path.resolve(__dirname,'../scripts/office-launch.cmd'),'utf8')
  const program=template.slice(0,template.lastIndexOf('main().catch'))+'\nopenSlides()'
  async function open(names,answer=''){
    let call
    const mock={
      'node:fs':{readdirSync:()=>names.map(name=>({name,isFile:()=>true}))},
      'node:path':path.win32,
      'node:readline/promises':{createInterface:()=>({question:async()=>answer,close(){}})},
      'node:child_process':{spawn(cmd,args,options){
        call={cmd,args:Array.from(args),file:options.env.YY_DECK}
        const child=new EventEmitter()
        queueMicrotask(()=>child.emit('exit',0))
        return child
      }}
    }
    await vm.runInNewContext(program,{require:name=>mock[name]||require(name),__dirname:'C:\\课件',
      process:{platform:'win32',env:{}},console:{log(){}},__YINGYE_PLAYER__:{}})
    return call
  }
  const renamed='物理 & 化学 (A) 50%!.PPTX'
  const result=await open(['~$tmp.pptx','.ignored.pptx','readme.txt',renamed])
  assert.equal(result.file,'C:\\课件\\'+renamed)
  assert.equal(result.cmd,'cmd.exe')
  assert.deepEqual(result.args,['/d','/v:off','/c','start "" powerpnt.exe "%YY_DECK%"'])
  assert.equal((await open([renamed,'slides.pptx'])).file,'C:\\课件\\slides.pptx')
  const several=['10 实验.pptx','2 实验.pptx']
  assert.equal((await open(several,'2')).file,'C:\\课件\\10 实验.pptx')
  for(const answer of ['','0','3','other'])assert.equal(await open(several,answer),undefined)
  assert.equal(await open([]),undefined)
  ok(true,'Windows 启动器识别改名后的 PPTX、忽略锁文件，多份文稿按序号选择')
}

async function editor(page){
  await page.click('#file')
  await page.click('#newDeck')
  await page.click('[data-menu=more]')
  await page.click('#addWebview')
  assert.equal(await page.locator('iframe').count(),0)
  await page.click('#webRun')
  const preview=page.frameLocator('#webPreview iframe')
  await preview.locator('input').fill('6')
  assert.equal(await preview.locator('output').textContent(),'6 Hz')
  await page.click('#webSnap')
  await page.locator('#webPoster').waitFor()
  await page.click('#applyWeb')
  await page.locator('#webPreview iframe').waitFor({state:'detached'})
  ok(await page.evaluate(()=>!!project.slides[0].layers[0].poster&&document.querySelectorAll('iframe').length===0),'编辑器预览可以运行并截取当前网页，退出后释放实例')
  await page.click('#download')
  await page.waitForSelector('#webOutput[open]')
  await page.selectOption('#officeCatalog','EXCatalog')
  await page.fill('#officeUrl','http://example.org/')
  await page.click('#saveOffice')
  await page.waitForFunction(()=>document.getElementById('officeError').textContent.includes('HTTPS'))
  await page.selectOption('#officeCatalog','Registry')
  const [dl]=await Promise.all([page.waitForEvent('download'),page.click('#saveOffice')])
  await dl.saveAs(out('ui.zip'))
  const zip=await JSZip.loadAsync(fs.readFileSync(out('ui.zip')))
  const player=await launcher(zip)
  assert.deepEqual(Object.keys(player.web).sort(),['/icon-64.png','/icon.png','/index.html','/runtime.js'])
  await page.click('#download')
  const [single]=await Promise.all([page.waitForEvent('download'),page.click('#saveOfficeSlide')])
  await single.saveAs(out('single.pptx'))
  const getData=async bytes=>{
    const doc=await JSZip.loadAsync(bytes)
    const xml=await doc.file('ppt/webextensions/webextension1.xml').async('string')
    return xml.match(/<we:properties>.*?<\/we:properties>/s)[0]
  }
  assert.equal(await getData(fs.readFileSync(out('single.pptx'))),await getData(await zip.file('slides.pptx').async('nodebuffer')))
  ok(true,'新电脑只交付 PPTX 和启动器，已配置可单独下载同内容的交互 PPTX')
  await page.click('#undo')
  assert.equal(await page.evaluate(()=>project.slides[0].layers.length),0)
  await page.click('#redo')
  assert.equal(await page.evaluate(()=>project.slides[0].layers[0].type),'webview')
}
async function sourceAndShow(page){
  const result=await page.evaluate(async()=>{
    const raw={type:'webview',id:'experiment',name:'试验 & 读数',x:110,y:80,w:750,h:405,
      html:'<button id="count">0</button><output id="answer"></output>',css:'button{padding:20px;color:rgb(11, 30, 66)}',
      javascript:'const marker = "内嵌演示 </script> & $&"; const b=document.getElementById("count"); b.onclick=()=>b.textContent=Number(b.textContent)+1; document.getElementById("answer").textContent=marker'}
    const p={name:'交互检查',slides:[{type:'canvas',id:'one',title:'演示',advanceOnClick:false,layers:[raw]},{type:'canvas',id:'two',title:'第二页',layers:[]}]}
    const checks=[]
    for(const patch of [{html:''},{css:42},{javascript:false},{poster:'invalid'},{href:'https://example.org/'},{jump:'two'}]){
      const q=structuredClone(p)
      Object.assign(q.slides[0].layers[0],patch)
      checks.push(Yingye.validate(q).length>0)
    }
    Yingye.preview(p)
    const still=await (await Yingye.exportViewer(p)).text()
    const feedback=await JSZip.loadAsync(await Yingye.feedbackBundle(p))
    const regular=await JSZip.loadAsync(await Yingye.exportPptx(p))
    const normal=await regular.file('ppt/slides/slide1.xml').async('string')
    const online=await JSZip.loadAsync(await Yingye.exportOfficeBundle(p,{baseUrl:'https://example.org/web',storeType:'EXCatalog'}))
    const hosted=await JSZip.loadAsync(await online.file('slides.pptx').async('uint8array'))
    const ext=await hosted.file('ppt/webextensions/webextension1.xml').async('string')
    return {checks,frames:document.querySelectorAll('iframe').length,
      omitted:![still,await feedback.file('inspect.json').async('string'),normal].some(s=>s.includes('内嵌演示'))&&!regular.file(/webextensions/).length,
      office:!online.file('serve.cjs')&&ext.includes('storeType="EXCatalog"')&&(await online.file('manifest.xml').async('string')).includes('https://example.org/web/index.html'),
      noClick:normal.includes('advClick="0"'),pic:normal.includes('<p:pic>')}
  })
  ok(result.frames===0&&result.checks.every(Boolean)&&result.omitted&&result.noClick&&result.pic&&result.office,'加载与导出不运行代码，普通 PPTX、静态阅览与反馈包不含脚本，集中部署清单可配置')
  await page.click('#present')
  await page.click('#showWeb button')
  const frame=page.frameLocator('#showWeb iframe')
  assert.equal(await page.locator('#showWeb iframe').getAttribute('sandbox'),'allow-scripts')
  await frame.locator('button').click()
  assert.equal(await frame.locator('button').textContent(),'1')
  assert.equal(await frame.locator('output').textContent(),'内嵌演示 </script> & $&')
  await page.locator('#screen').click({position:{x:12,y:12}})
  assert.equal(await page.innerText('#counter'),'1 / 2')
  await page.click('#stopWeb')
  assert.equal(await page.locator('iframe').count(),0)
  await page.click('#showWeb button')
  assert.equal(await frame.locator('button').textContent(),'0')
  await page.click('#showNext')
  await page.waitForFunction(()=>document.getElementById('counter').textContent==='2 / 2')
  assert.equal(await page.locator('iframe').count(),0)
  await page.click('#exitShow')
  ok(true,'放映中的网页可操作，停止、切页和退出释放实例，单击空白可以留在本页')
  const [dl]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>document.getElementById('saveInteractive').click())])
  await dl.saveAs(out('reader.html'))
  const reader=await page.context().browser().newPage()
  try{
    reader.setDefaultTimeout(4500)
    const requests=[]
    reader.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
    await reader.goto(pathToFileURL(out('reader.html')).href)
    assert.equal(await reader.locator('iframe').count(),0)
    await reader.click('#webviews button')
    const w=reader.frameLocator('#webviews iframe')
    await w.locator('button').click()
    await reader.setViewportSize({width:980,height:650})
    await w.locator('button').click()
    assert.equal(await w.locator('button').textContent(),'2')
    await reader.click('#home')
    assert.equal(await reader.locator('iframe').count(),0)
    assert.deepEqual(requests,[])
    ok(true,'交互 HTML 离线保留 HTML、CSS 和 JS，缩放时保持状态，回目录时卸载')
  }finally{await reader.close()}
}
async function addin(page){
  // Read the settings from the actual PPTX, never from the loose JSON.
  const kit=await JSZip.loadAsync(fs.readFileSync(out('ui.zip')))
  const pptx=await kit.file('slides.pptx').async('nodebuffer')
  fs.writeFileSync(out('webview.pptx'),pptx)
  const zip=await JSZip.loadAsync(pptx)
  const xml=async name=>zip.file(name).async('string')
  const slide=await xml('ppt/slides/slide1.xml')
  const rels=await xml('ppt/slides/_rels/slide1.xml.rels')
  const parts=zip.file(/^ppt\/webextensions\/webextension[0-9]+\.xml$/)
  assert.equal(parts.length,1)
  const extension=await parts[0].async('string')
  const {manifest,web}=await launcher(kit)
  const data=await page.evaluate(({slide,rels,extension,manifest})=>{
    const choice=desc(xmlDoc(slide),'Choice'),web=desc(choice,'webextensionref')
    const relationship=childrenNamed(xmlDoc(rels).documentElement,'Relationship').find(r=>attr(r,'Id')===relId(web))
    const ref=desc(xmlDoc(extension),'reference'),prop=desc(xmlDoc(extension),'property')
    return {id:attr(ref,'id'),app:desc(xmlDoc(manifest),'Id').textContent,key:attr(prop,'name'),
      url:attr(desc(xmlDoc(manifest),'SourceLocation'),'DefaultValue'),
      payload:JSON.parse(attr(prop,'value')),file:partName('ppt/slides/slide1.xml',attr(relationship,'Target')),
      type:attr(relationship,'Type'),requires:attr(choice,'Requires'),ns:web.namespaceURI}
  },{slide,rels,extension,manifest})
  assert.equal(data.file,parts[0].name)
  assert.equal(data.app,data.id)
  assert.equal(data.url,'https://localhost:3000/index.html')
  assert.equal(data.requires,'we pca')
  assert.match(data.ns,/webextension\/2010\/11$/)
  assert.match(data.type,/2011\/relationships\/webextension$/)
  assert.match(await xml('[Content_Types].xml'),/vnd\.ms-office\.webextension\+xml/)
  assert.match(slide,/<mc:Fallback><p:pic>/)
  assert.doesNotMatch(slide,/hlinkClick/)
  const image=(await xml('ppt/webextensions/_rels/webextension1.xml.rels')).match(/Target="\.\.\/media\/([^"]+)"/)
  assert.ok(image&&zip.file('ppt/media/'+image[1]))
  ok(true,'真实 PPTX 只有一页，加载项关系、清单 ID、网页数据、缩略图与兼容图片一致，没有翻页按钮')
  const browser=page.context().browser()
  const app=await browser.newPage({viewport:{width:820,height:562}})
  try{
    // Stub the Office host, not the player or the user code.
    app.setDefaultTimeout(4000)
    await app.route('**/*',async route=>{
      const url=new URL(route.request().url())
      if(url.host==='officeapis.public.onecdn.static.microsoft'){
        const body='window.Office={onReady:fn=>fn({host:"PowerPoint"}),context:{document:{settings:{get:key=>key==='+JSON.stringify(data.key)+'?'+JSON.stringify(data.payload)+':null}}}}'
        return route.fulfill({contentType:'text/javascript',body})
      }
      if(url.host!=='localhost:3000'||!['/index.html','/runtime.js'].includes(url.pathname))return route.abort()
      const [contentType,body]=web[url.pathname]
      return route.fulfill({contentType,body})
    })
    await app.goto(data.url)
    await app.click('#host button')
    const f=app.frameLocator('#host iframe')
    await f.locator('input').fill('8')
    assert.equal(await f.locator('output').textContent(),'8 Hz')
    ok(true,'模拟 Office 传入 PPTX 中的设置，实际播放器载入并运行网页代码')
  }finally{await app.close()}
  const imported=await page.evaluate(async bytes=>{
    const {project:p}=await Yingye.importPptx(new Blob([new Uint8Array(bytes)]))
    Yingye.preview(p)
    return webSource(p.slides[0].layers[0])
  },Array.from(pptx))
  for(const k of ['html','css','javascript'])assert.equal(imported[k],data.payload[k])
  zip.remove(parts[0].name)
  const fallback=await page.evaluate(async bytes=>{
    const {project:p,warnings}=await Yingye.importPptx(new Blob([new Uint8Array(bytes)]))
    return {type:p.slides[0].layers[0].type,warnings}
  },Array.from(await zip.generateAsync({type:'nodebuffer'})))
  ok(fallback.type==='image'&&fallback.warnings.length>0,'回读交互版恢复源码，加载项数据缺失时退回内嵌图片并提示')
}

async function pendulum(page){
  const target=out('lab')
  execFileSync(process.execPath,['scripts/pendulum.cjs',target],{cwd:path.resolve(__dirname,'..')})
  const zip=await JSZip.loadAsync(fs.readFileSync(path.join(target,'Pendulum-PowerPoint.zip')))
  const labPlayer=await launcher(zip)
  assert.deepEqual(labPlayer,await launcher(await JSZip.loadAsync(fs.readFileSync(out('ui.zip')))))
  ok(true,'两套不同的 PPTX 复用同一个播放器，启动文件不包含工程代码')
  const ppt=path.join(target,'Minimal/slides.pptx')
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.evaluate(()=>document.getElementById('openFile').click())])
  await chooser.setFiles(ppt)
  await page.getByTitle('摆长和重力如何影响周期？',{exact:true}).waitFor()
  const state=await page.evaluate(()=>Yingye.getProject())
  assert.equal(state.slides.length,1)
  assert.equal(state.slides[0].advanceOnClick,false)
  const experiment=state.slides[0].layers.find(l=>l.type==='webview')
  assert.match(experiment.javascript,/function advance/)
  await page.click('#present')
  await page.click('#showWeb button')
  assert.equal(await page.isVisible('body>header'),false)
  const lab=page.frameLocator('#showWeb iframe')
  const read=()=>lab.locator('#period').textContent()
  assert.equal(await read(),'2.041 s')
  await lab.locator('[data-g="1.62"]').click()
  assert.equal(await read(),'5.022 s')
  await lab.locator('#length').fill('0.25')
  assert.equal(await read(),'2.511 s')
  await lab.locator('#reset').click()
  await lab.locator('#toggle').click()
  const canvas=lab.locator('#plot'),box=await canvas.boundingBox()
  const client=(x,y)=>[box.x+x*box.width/750,box.y+y*box.height/520]
  const start=await canvas.evaluate(()=>[bob.x,bob.y])
  await page.mouse.move(...client(...start))
  await page.mouse.down()
  await page.mouse.move(...client(375-190*Math.sin(75*Math.PI/180),44+190*Math.cos(75*Math.PI/180)),{steps:8})
  await page.mouse.up()
  assert.equal(await read(),'2.245 s')
  await lab.locator('#measured').filter({hasText:'2.245 s'}).waitFor()
  await lab.locator('#slow').click()
  assert.equal(await lab.locator('#slow').getAttribute('aria-pressed'),'true')
  await page.click('#exitShow')
  ok(true,'仅打开单页演示文件即可在映页中放映，地月切换、摆长、拖拽、暂停、慢放与独立计时均正常')
}

async function multiWeb(page){
  const target=out('multi')
  execFileSync(process.execPath,['scripts/multi-web.cjs',target],{cwd:path.resolve(__dirname,'..')})
  const kit=await JSZip.loadAsync(fs.readFileSync(path.join(target,'MultiWeb.zip')))
  const player=await launcher(kit)
  assert.deepEqual(player,await launcher(await JSZip.loadAsync(fs.readFileSync(out('ui.zip')))))
  const zip=await JSZip.loadAsync(await kit.file('slides.pptx').async('nodebuffer'))
  const parts=zip.file(/^ppt\/webextensions\/webextension\d+\.xml$/)
  assert.equal(parts.length,3)
  const xml=await Promise.all(parts.map(p=>p.async('string')))
  const ids=await page.evaluate(list=>list.map(text=>{
    const root=xmlDoc(text).documentElement
    return [attr(root,'id'),attr(child(root,'reference'),'id')]
  }),xml)
  assert.equal(new Set(ids.map(a=>a[0])).size,3)
  assert.equal(new Set(ids.map(a=>a[1])).size,1)
  assert.ok(player.manifest.includes('<Id>'+ids[0][1]+'</Id>'))
  for(const [n,count] of [[1,2],[2,1]]){
    const slide=await zip.file('ppt/slides/slide'+n+'.xml').async('string')
    assert.equal((slide.match(/<we:webextensionref /g)||[]).length,count)
  }
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.evaluate(()=>document.getElementById('openFile').click())])
  await chooser.setFiles(path.join(target,'Minimal/slides.pptx'))
  await page.getByTitle('两组独立的振动实验',{exact:true}).waitFor()
  await page.click('#present')
  await page.click('#showWeb button[aria-label*="正弦波"]')
  await page.click('#showWeb button[aria-label*="李萨如"]')
  const frames=page.frameLocator('#showWeb iframe')
  const left=frames.nth(0),right=frames.nth(1)
  await left.locator('#control').fill('6')
  await left.locator('#pause').click()
  assert.equal(await right.locator('output').textContent(),'30°')
  assert.equal(await right.locator('#pause').textContent(),'暂停')
  await right.locator('#control').fill('95')
  assert.equal(await left.locator('output').textContent(),'6 Hz')
  assert.equal(await right.locator('output').textContent(),'95°')
  await page.click('#showNext')
  await page.click('#showWeb button')
  await frames.locator('[data-g="1.62"]').click()
  assert.equal(await frames.locator('#period').textContent(),'5.022 s')
  await page.click('#showPrev')
  await page.locator('#showWeb button[aria-label*="正弦波"]').waitFor()
  assert.equal(await page.locator('#showWeb iframe').count(),0)
  await page.click('#exitShow')
  ok(true,'三份网页共用同一加载项，双滑块和暂停状态相互独立，翻页释放并重建实例')
}

async function online(page){
  // No third-party connection in CI. A fresh document models the framed site.
  const address='https://lab.example.org/sim/?x=24&locale=zh_CN#pendulum'
  let visits=0
  const handler=route=>{
    visits++
    return route.fulfill({contentType:'text/html;charset=utf-8',
      body:'<button onclick="this.textContent=12">7</button>'})
  }
  const filter='https://lab.example.org/**'
  await page.route(filter,handler)
  await page.click('#file')
  await page.click('#newDeck')
  await page.click('[data-menu=more]')
  await page.click('#addWebview')
  await page.selectOption('#webMode','url')
  await page.fill('#webUrl','http://lab.example.org/')
  await page.click('#applyWeb')
  await page.locator('#webStatus').filter({hasText:'HTTPS'}).waitFor()
  await page.fill('#webUrl',address)
  assert.equal(visits,0)
  await page.click('#webRun')
  const f=page.frameLocator('#webPreview iframe')
  await f.locator('button').click()
  assert.equal(await f.locator('button').textContent(),'12')
  assert.equal(visits,1)
  assert.equal(await page.isVisible('#webSnap'),false)
  await page.click('#applyWeb')
  await page.locator('#webPreview iframe').waitFor({state:'detached'})
  const result=await page.evaluate(async()=>{
    const p=Yingye.getProject()
    const l=p.slides[0].layers[0]
    const invalid=[{url:'javascript:void(0)'},{url:'data:text/plain,hello'},{url:'file:///demo'},
      {url:'https://user:pass@lab.example.org/'},{url:'http://lab.example.org/'},{url:''},
      {html:'<p>mixed</p>'},{css:'p{}'},{javascript:'void 0'}]
    const checks=invalid.map(patch=>{
      const q=structuredClone(p)
      Object.assign(q.slides[0].layers[0],patch)
      return Yingye.validate(q).length>0
    })
    const staticPpt=await JSZip.loadAsync(await Yingye.exportPptx(p))
    const ordinary=await (await Yingye.exportViewer(p)).text()
    const interactive=await (await Yingye.exportInteractive(p)).text()
    const office=await Yingye.exportPptx(p,{office:{}})
    const imported=await Yingye.importPptx(office)
    const q=imported.project
    Yingye.preview(q)
    return {checks,source:webSource(l),restored:webSource(q.slides[0].layers[0]),
      staticSafe:!ordinary.includes(l.url)&&!staticPpt.file(/webextensions/).length,
      online:interactive.includes(l.url)&&interactive.includes('frame-src https:')}
  })
  assert.deepEqual(result.source,{url:address})
  assert.deepEqual(result.restored,result.source)
  assert.ok(result.checks.every(Boolean)&&result.staticSafe&&result.online)
  assert.equal(visits,1)
  ok(true,'在线网址仅接受 HTTPS，网址与本地代码互斥，导出和回读均不连接目标网站')
  await page.click('#present')
  const gate=page.getByRole('button',{name:'载入网页 · lab.example.org'})
  await gate.waitFor()
  assert.equal(visits,1)
  await gate.click()
  const loaded=page.frameLocator('#showWeb iframe')
  await loaded.locator('button').click()
  assert.equal(await loaded.locator('button').textContent(),'12')
  assert.equal(await page.locator('#showWeb iframe').getAttribute('sandbox'),'allow-scripts')
  assert.equal(await page.locator('#showWeb iframe').getAttribute('referrerpolicy'),'no-referrer')
  await page.getByRole('button',{name:'无法显示？'}).click()
  await page.getByRole('button',{name:'返回网页'}).click()
  await page.getByRole('button',{name:'重试'}).click()
  await loaded.locator('button').filter({hasText:'7'}).waitFor()
  assert.equal(visits,3)
  await page.click('#exitShow')
  await page.locator('#showWeb iframe').waitFor({state:'detached'})
  assert.equal(await page.locator('iframe').count(),0)
  await page.unroute(filter,handler)
  ok(true,'在线网页在明确点击后才加载，显示目标域名，可交互、重试并随放映退出')
}

async function suite(page){
  page.setDefaultTimeout(6000)
  await launcherFiles()
  await editor(page)
  await sourceAndShow(page)
  await addin(page)
  await pendulum(page)
  await multiWeb(page)
  await online(page)
}
withStudio(suite).catch(e=>{console.error(e);process.exitCode=1})
