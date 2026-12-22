// Make a portable reference for independent click and main-sequence tests.
const path=require('node:path'),fs=require('node:fs')
const {withStudio,exportPptx}=require('./browser.cjs')
async function main(){
  const out=path.resolve(process.argv[2]||'dist/Triggers')
  fs.mkdirSync(out,{recursive:true})
  await withStudio(async page=>{
    await page.evaluate(()=>document.getElementById('sampleTriggers').click())
    const project=await page.evaluate(()=>Yingye.getProject())
    const stem=path.join(out,'Triggers')
    fs.writeFileSync(stem+'.json',JSON.stringify(project,null,2))
    await exportPptx(page,stem+'.pptx')
    console.log(stem+'.pptx')
  })
}
main().catch(e=>{console.error(e);process.exitCode=1})
