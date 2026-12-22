const fs=require('node:fs')
const path=require('node:path')
const {stageOutput}=require('./output.cjs')
const {withStudio,writeBlob,exportPptx}=require('./browser.cjs')

async function main(){
  const [input,destination,...flags]=process.argv.slice(2)
  if(!input||!destination) throw Error('用法 node scripts/export.cjs 输入 输出.pptx [--stats | --web] [--sheet=表名] [--entry=index.html] [--live] [--png] [--pdf] [--viewer] [--interactive] [--office] [--require-interactive] [--offline] [--plan]')
  const web=flags.includes('--web'),stats=flags.includes('--stats'),live=flags.includes('--live')
  if(web&&stats)throw Error('--web 和 --stats 请选择一种输入方式。')
  if(stats&&(live||flags.includes('--office')))throw Error('统计汇报使用原生图表，无须 --live 或 --office。')
  const options={},requirements={}
  let state
  if(flags.includes('--require-interactive'))requirements.requireInteractive=true
  if(flags.includes('--offline'))requirements.offline=true
  if(flags.includes('--no-runtime'))requirements.allowExternalRuntime=false
  for(const arg of flags){
    if(['--web','--stats','--live','--png','--pdf','--viewer','--interactive','--office','--require-interactive','--offline','--plan','--no-runtime'].includes(arg))continue
    if(/^--state=(initial|final|all)$/.test(arg)){state=arg.slice(8);continue}
    const opt=arg.match(/^--(entry|sheet|orientation|order|chart|output|title|source)=(.+)$/)
    if(!opt)throw Error('未知选项 '+arg)
    const [,key,value]=opt
    if(key==='entry'?!web:!stats)throw Error(arg+' 需要同时使用 '+(key==='entry'?'--web':'--stats'))
    options[key==='chart'?'chartType':key]=value
  }
  if(!/\.pptx$/i.test(destination)||path.resolve(input)===path.resolve(destination))throw Error('请指定独立的 .pptx 输出文件')
  const src=web||stats?null:fs.readFileSync(input,'utf8')
  await stageOutput(destination,async out=>withStudio(async page=>{
    const stem=out.replace(/\.pptx$/i,'')
    if(web||stats){
      // Use a real browser FileList to share the same path resolution,
      // archive limits and file selection as the offline editor.
      await page.evaluate(folder=>{
        const input=document.createElement('input')
        input.type='file';input.id='exportInput';input.hidden=true;input.webkitdirectory=folder
        document.body.append(input)
      },fs.statSync(input).isDirectory())
      await page.locator('#exportInput').setInputFiles(path.resolve(input))
      // Keep the file read separate from the synchronous preview. Chromium
      // may collect a pending DevTools promise while laying out many pages.
      await page.evaluate(async({stats,options})=>{
        const control=document.getElementById('exportInput')
        const file=control.webkitdirectory?control.files:control.files[0]
        control.data=stats?(await Yingye.readSpreadsheet(file,options)).text:await Yingye.webProject(file,options)
      },{stats,options})
    }
    const n=await page.evaluate(({raw,stats,options})=>{
      const control=document.getElementById('exportInput')
      const p=stats?Yingye.statisticsProject(control.data,options):control?control.data:Yingye.parse(raw)
      control?.remove()
      Yingye.preview(Yingye.prepareProject(p))
      return p.slides.length
    },{raw:src,stats,options})
    const plan=await page.evaluate(({live,requirements})=>{
      const p=Yingye.getProject()
      if(Object.keys(requirements).length){
        p.delivery={...p.delivery,...requirements}
        Yingye.preview(p)
      }
      return Yingye.planExport(p,{target:live?'officeBundle':'pptx'})
    },{live,requirements})
    if(flags.includes('--plan'))fs.writeFileSync(stem+'.plan.json',JSON.stringify(plan,null,2))
    const summary=await page.evaluate(async()=>Yingye.review())
    fs.writeFileSync(stem+'.review.json',JSON.stringify(summary,null,2))
    if(summary.errors.length) throw Error(summary.errors.join('\n'))
    await exportPptx(page,out,undefined,live?{office:{}}:undefined)
    await writeBlob(page,stem+'.png',()=>Yingye.renderOverview(undefined,{width:540,columns:3}))
    for(const [flag,ext,method] of [['--pdf','.pdf','exportPdf'],['--viewer','-viewer.html','exportViewer'],
      ['--interactive','-interactive.html','exportInteractive'],['--office','-PowerPoint.zip','exportOfficeBundle']]){
      if(!flags.includes(flag))continue
      await writeBlob(page,stem+ext,async ({name,state})=>{
        const blob=await Yingye[name](undefined,{state})
        return new Promise((resolve,reject)=>{
          const reader=new FileReader()
          reader.onload=()=>resolve(reader.result)
          reader.onerror=()=>reject(reader.error)
          reader.readAsDataURL(blob)
        })
      },{name:method,state})
    }
    if(flags.includes('--png')){
      const dir=stem+'-pages'
      fs.mkdirSync(dir,{recursive:true})
      for(let i=0;i<n;i++) await writeBlob(page,path.join(dir,String(i+1).padStart(2,'0')+'.png'),i=>Yingye.renderSlide(undefined,i,{width:1920}),i)
    }
    const {native,raster,approx}=summary.export
    if(summary.pages.some(s=>s.elements.some(l=>l.type==='webview')))console.log(live?'已导出交互 PPTX，请使用已配置的加载项播放。':'普通 PPTX 中网页为封面。--live 改为交互 PPTX，--office 另存 PowerPoint 网页包，--interactive 另存交互 HTML。')
    console.log(n+' 页，原生 '+native+'，局部转图 '+raster+'，近似 '+approx)
    for(const s of summary.pages){
      const notes=new Set([...s.warnings,...s.problems.map(v=>v.message)])
      if(notes.size) console.log('第 '+(s.index+1)+' 页',...notes)
    }
  }),{inputs:[input]})
}
main().catch(e=>{console.error(e);process.exitCode=1})
