const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {execFileSync}=require('node:child_process')
const JSZip=require('jszip')
const {withStudio}=require('../scripts/browser.cjs')

const root=path.resolve(__dirname,'..')
const out=path.join(root,'.build/test/web-package')
fs.mkdirSync(out,{recursive:true})
const at=file=>path.join(out,file)
const src={
  'index.html':'<!doctype html><html lang="zh"><head><title>能量实验</title><link rel="stylesheet" href="./css/main.css?rev=2" media="screen"><script defer src="scripts/main.js"></script></head>'+
    '<body><img src="img/蓝%20球.svg" srcset="img/蓝%20球.svg 1x, img/double.svg 2x">'+
    '<button>1</button><output></output><template><script defer src="scripts/template.js"></script></template></body></html>',
  'css/main.css':'@import "./more/base.css" screen; body{--icon:url(../img/蓝\\ 球.svg);background-image:var(--icon)}',
  'css/more/base.css':'button{color:rgb(21, 31, 78);font-size:32px}',
  'scripts/main.js':'const b=document.querySelector("button");b.onclick=()=>b.textContent=Number(b.textContent)+2;document.querySelector("output").textContent="</script> & 好"',
  'scripts/template.js':'throw Error("template must remain inert")',
  'img/蓝 球.svg':'<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle r="10" cx="12" cy="12" fill="blue"/></svg>',
  'img/double.svg':'<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><circle r="20" cx="24" cy="24" fill="blue"/></svg>',
  'extra.html':'<link rel="stylesheet" href="css/main.css"><p>备用入口</p>',
  'broken.html':'<img src="missing.png">',
  'unused.png':'UNRELATED_PICTURE',
  'unrelated.txt':'UNRELATED_TEXT'
}
async function checkFrame(f){
  const b=f.locator('button')
  assert.equal(await b.textContent(),'1')
  assert.equal(await f.locator('output').textContent(),'</script> & 好')
  assert.equal(await b.evaluate(el=>getComputedStyle(el).color),'rgb(21, 31, 78)')
  assert.match(await f.locator('body').evaluate(el=>getComputedStyle(el).backgroundImage),/data:image\/svg\+xml/)
  assert.equal(await f.locator('img').evaluate(async el=>{await el.decode();return el.naturalWidth}),24)
  await b.click()
  assert.equal(await b.textContent(),'3')
}
async function main(){
  const site=fs.mkdtempSync(at('site-')),zip=new JSZip()
  for(const [name,content] of Object.entries(src)){
    fs.mkdirSync(path.dirname(path.join(site,name)),{recursive:true})
    fs.writeFileSync(path.join(site,name),content)
    zip.file('实验/'+name,content)
  }
  fs.writeFileSync(at('site.zip'),await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'}))
  for(const [file,name,extra] of [[site,'folder',['--interactive']],[at('site.zip'),'zip',['--entry=extra.html']]]){
    execFileSync(process.execPath,['scripts/export.cjs',file,at(name+'.pptx'),'--web','--live',...extra],{cwd:root})
    const deck=await JSZip.loadAsync(fs.readFileSync(at(name+'.pptx')))
    const xml=await deck.file('ppt/webextensions/webextension1.xml').async('string')
    assert.match(xml,name==='folder'?/能量实验/:/备用入口/)
    assert.doesNotMatch(xml,/UNRELATED_|site-|missing\.png/)
  }
  console.log('✓ 命令行导入网页文件夹或 ZIP，可选子入口，只嵌入引用资源')
  await withStudio(async page=>{
    page.setDefaultTimeout(7000)
    const checks=await page.evaluate(async()=>{
      const messages=[]
      for(const files of [
        {'a.html':'<img src="absent.png">'},
        {'a.html':'<style>@import "a.css";</style>','a.css':'@import "b.css";','b.css':'@import "a.css";'},
        {'a.html':'<link href="https://example.org/main.css" rel="stylesheet">'},
        {'a.html':'<script src="%2E%2E/foo.js"></script>'},
        {'a.html':'<img src="config.txt">','config.txt':'not an image'},
        {'a.html':'<video src="large.mp4"></video>','large.mp4':new Uint8Array(24*1024*1024)},
        {'other.txt':'a'}
      ]){
        try{await Yingye.importWeb(Object.entries(files).map(([name,data])=>new File([data],name)));messages.push('')}
        catch(e){messages.push(e.message)}
      }
      const html='<button>单文件</button>'
      const raw=await Yingye.importWeb(new File([html],'demo.htm'))
      return {messages,raw}
    })
    const patterns=[/a\.html.*absent\.png/,/循环引用/,/本地资源/,/超出/,/不支持/,/24 MiB/,/HTML/]
    patterns.forEach((p,i)=>assert.match(checks.messages[i],p))
    assert.equal(checks.raw.html,'<button>单文件</button>')
    assert.deepEqual(checks.raw.resources,[])
    console.log('✓ 单文件保持原文，拒绝缺失文件、样式循环、远程依赖、越界、非媒体和过大资源')
    await page.click('#file');await page.click('#newDeck')
    await page.click('[data-menu=more]');await page.click('#addWebview')
    async function choose(id,input){
      const [picker]=await Promise.all([page.waitForEvent('filechooser'),page.click(id)])
      await picker.setFiles(input)
      await page.locator('#webSize').filter({hasText:'已内嵌'}).waitFor()
    }
    await choose('#loadWebFolder',site)
    assert.equal(await page.inputValue('#webEntry'),'index.html')
    assert.equal(await page.inputValue('#webName'),'能量实验')
    assert.match(await page.innerText('#webSize'),/6 个资源/)
    const original=await page.inputValue('#webHtml')
    assert.doesNotMatch(original,/UNRELATED_|<script src=/)
    await page.selectOption('#webEntry','broken.html')
    await page.locator('#webStatus.warning').waitFor()
    assert.match(await page.innerText('#webStatus'),/missing\.png/)
    assert.equal(await page.inputValue('#webHtml'),original)
    await page.selectOption('#webEntry','extra.html')
    await page.locator('#webSize').filter({hasText:'3 个资源'}).waitFor()
    assert.match(await page.inputValue('#webHtml'),/备用入口/)
    await choose('#loadWeb',at('site.zip'))
    await page.locator('#webSize').filter({hasText:'6 个资源'}).waitFor()
    assert.equal(await page.inputValue('#webHtml'),original)
    assert.equal(await page.locator('iframe').count(),0)
    fs.rmSync(site,{recursive:true})
    fs.unlinkSync(at('site.zip'))
    await page.click('#webRun')
    await checkFrame(page.frameLocator('#webPreview iframe'))
    await page.locator('#webPoster').waitFor()
    await page.click('#applyWeb')
    console.log('✓ 编辑器可切换入口，导入失败保留代码，移除原文件后预览和封面正常')
    const result=await page.evaluate(async()=>{
      const p=Yingye.getProject()
      const bundle=await JSZip.loadAsync(await Yingye.exportOfficeBundle(p))
      const back=await Yingye.importPptx(await bundle.file('slides.pptx').async('blob'))
      const staticDeck=await JSZip.loadAsync(await Yingye.exportPptx(p))
      const staticHtml=await (await Yingye.exportViewer(p)).text()
      const frozen=staticDeck.file(/webextensions/).length===0&&!staticHtml.includes('template must remain inert')
      Yingye.preview(back.project)
      return {html:back.project.slides[0].layers[0].html,files:Object.keys(bundle.files),frozen}
    })
    assert.deepEqual(result.files.sort(),['Start-Windows.cmd','slides.pptx'])
    assert.equal(result.html,original)
    assert.ok(result.frozen)
    await page.click('#present');await page.click('#showWeb button')
    await checkFrame(page.frameLocator('#showWeb iframe'))
    await page.click('#exitShow')
    console.log('✓ 两文件分享包回读及重新放映保留脚本和资源，静态副本不含网页代码')
    const viewer=await page.context().browser().newPage()
    try{
      const requests=[]
      viewer.setDefaultTimeout(5000)
      await viewer.route(/^https?:/,r=>{requests.push(r.request().url());return r.abort()})
      await viewer.goto(pathToFileURL(at('folder-interactive.html')).href)
      assert.equal(await viewer.locator('iframe').count(),0)
      await viewer.click('#webviews button')
      await checkFrame(viewer.frameLocator('#webviews iframe'))
      assert.deepEqual(requests,[])
      console.log('✓ 离线浏览器放映保留样式、SVG、按钮和脚本，零网络请求')
    }finally{await viewer.close()}
  })
}
main().catch(e=>{console.error(e);process.exitCode=1})
