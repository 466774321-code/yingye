const fs=require('node:fs')
const path=require('node:path')
const {withStudio,writeBlob,exportPptx}=require('./browser.cjs')

async function main(){
  const [input,destination,...flags]=process.argv.slice(2)
  if(!input||!destination) throw Error('用法 node scripts/export.cjs 输入.json 输出.pptx [--png] [--pdf] [--viewer] [--interactive] [--office]')
  const out=path.resolve(destination)
  if(!/\.pptx$/i.test(out)||path.resolve(input)===out) throw Error('请指定独立的 .pptx 输出文件')
  const stem=out.replace(/\.pptx$/i,'')
  const src=fs.readFileSync(input,'utf8')
  fs.mkdirSync(path.dirname(out),{recursive:true})
  await withStudio(async page=>{
    const n=await page.evaluate(raw=>{
      const p=Yingye.parse(raw)
      Yingye.preview(p)
      return p.slides.length
    },src)
    const summary=await page.evaluate(async()=>Yingye.review())
    fs.writeFileSync(stem+'.review.json',JSON.stringify(summary,null,2))
    if(summary.errors.length) throw Error(summary.errors.join('\n'))
    await exportPptx(page,out)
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
    if(summary.pages.some(s=>s.elements.some(l=>l.type==='webview')))console.log('普通 PPTX 中网页为封面。--office 另存 PowerPoint 网页包，--interactive 另存交互 HTML。')
    console.log(n+' 页，原生 '+native+'，局部转图 '+raster+'，近似 '+approx)
    for(const s of summary.pages){
      const notes=new Set([...s.warnings,...s.problems.map(v=>v.message)])
      if(notes.size) console.log('第 '+(s.index+1)+' 页',...notes)
    }
  })
}
main().catch(e=>{console.error(e);process.exitCode=1})
