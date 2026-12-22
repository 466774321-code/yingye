const fs=require('node:fs')
const path=require('node:path')
const {withStudio,writeBlob,exportPptx}=require('./browser.cjs')

async function main(){
  const [input,destination,...flags]=process.argv.slice(2)
  if(!input||!destination) throw Error('用法 node scripts/export.cjs 输入 输出.pptx [--web] [--entry=index.html] [--live] [--png] [--pdf] [--viewer] [--interactive] [--office]')
  const web=flags.includes('--web'),live=flags.includes('--live')
  const entry=flags.find(v=>v.startsWith('--entry='))?.slice(8)
  for(const arg of flags)if(!['--web','--live','--png','--pdf','--viewer','--interactive','--office'].includes(arg)&&!/^--entry=.+/.test(arg))throw Error('未知选项 '+arg)
  if(entry&&!web)throw Error('指定入口文件请同时使用 --web')
  const out=path.resolve(destination)
  if(!/\.pptx$/i.test(out)||path.resolve(input)===out) throw Error('请指定独立的 .pptx 输出文件')
  const stem=out.replace(/\.pptx$/i,'')
  const src=web?null:fs.readFileSync(input,'utf8')
  fs.mkdirSync(path.dirname(out),{recursive:true})
  await withStudio(async page=>{
    if(web){
      // Use a real browser FileList to share the same path resolution,
      // archive limits and file selection as the offline editor.
      await page.evaluate(folder=>{
        const input=document.createElement('input')
        input.type='file';input.id='webInput';input.hidden=true;input.webkitdirectory=folder
        document.body.append(input)
      },fs.statSync(input).isDirectory())
      await page.locator('#webInput').setInputFiles(path.resolve(input))
    }
    const n=await page.evaluate(async({raw,entry})=>{
      const files=document.getElementById('webInput')
      const p=files?await Yingye.webProject(files.webkitdirectory?files.files:files.files[0],{entry}):Yingye.parse(raw)
      Yingye.preview(p)
      return p.slides.length
    },{raw:src,entry})
    const summary=await page.evaluate(async()=>Yingye.review())
    fs.writeFileSync(stem+'.review.json',JSON.stringify(summary,null,2))
    if(summary.errors.length) throw Error(summary.errors.join('\n'))
    await exportPptx(page,out,undefined,live?{office:{}}:undefined)
    await writeBlob(page,stem+'.png',()=>Yingye.renderOverview(undefined,{width:540,columns:3}))
    for(const [flag,ext,method] of [['--pdf','.pdf','exportPdf'],['--viewer','-viewer.html','exportViewer'],
      ['--interactive','-interactive.html','exportInteractive'],['--office','-PowerPoint.zip','exportOfficeBundle']]){
      if(!flags.includes(flag))continue
      await writeBlob(page,stem+ext,async name=>{
        const blob=await Yingye[name]()
        return new Promise((resolve,reject)=>{
          const reader=new FileReader()
          reader.onload=()=>resolve(reader.result)
          reader.onerror=()=>reject(reader.error)
          reader.readAsDataURL(blob)
        })
      },method)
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
  })
}
main().catch(e=>{console.error(e);process.exitCode=1})
