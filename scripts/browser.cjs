const fs=require('node:fs')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright-core')

async function withStudio(task,html){
  const executablePath=[process.env.CHROME,chromium.executablePath(),'/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    path.join(process.env.PROGRAMFILES||'','Google/Chrome/Application/chrome.exe')].find(v=>v&&fs.existsSync(v))
  if(!executablePath) throw Error('请设置 CHROME 指向 Chromium/Chrome 可执行文件，或运行 npx playwright-core install chromium')
  const browser=await chromium.launch({executablePath,args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:'zh-CN',acceptDownloads:true})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',e=>{if(e.type()==='error') errors.push(e.text().slice(0,200))})
    await page.route(/^https?:/,route=>{errors.push('意外网络请求 '+route.request().url().slice(0,90));return route.abort()})
    const site=html?path.resolve(html):path.resolve(__dirname,'../映页.html')
    await page.goto(pathToFileURL(site).href)
    if(!await page.evaluate(()=>!!window.Yingye)) throw Error('初始化失败 '+errors.join('\n'))
    const result=await task(page)
    if(errors.length) throw Error(errors.join('\n'))
    return result
  }finally{await browser.close()}
}
async function writeBlob(page,file,expression,input){
  const data=await page.evaluate(expression,input)
  if(typeof data!=='string'||!data.startsWith('data:')) throw Error('无效文件输出 '+file)
  fs.writeFileSync(file,Buffer.from(data.slice(data.indexOf(',')+1),'base64'))
}
function exportPptx(page,file,key,options){
  return writeBlob(page,file,async ({key,options})=>{
    const p=key?window[key]:Yingye.getProject()
    const blob=await Yingye.exportPptx(p,options)
    return new Promise((resolve,reject)=>{
      const f=new FileReader()
      f.onerror=reject;f.onload=()=>resolve(f.result)
      f.readAsDataURL(blob)
    })
  },{key,options})
}
module.exports={withStudio,writeBlob,exportPptx}
