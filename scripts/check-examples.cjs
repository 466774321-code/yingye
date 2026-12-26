// Repeat the release check on the published examples, never local drafts.
// Compare against what the importer recovered from each existing file.
const fs=require('node:fs'),path=require('node:path')
const {withStudio}=require('./browser.cjs')
const {stageOutput}=require('./output.cjs')
const root=path.resolve(__dirname,'..')
async function review(){
  const readme=fs.readFileSync(path.join(root,'README.md'),'utf8')
  const files=[...new Set(Array.from(readme.matchAll(/\]\((examples\/[\w.-]+\.pptx)\)/g),m=>m[1]))].sort()
  if(!files.length)throw Error('README 没有列出示例')
  const out=path.resolve(process.argv[2]||'.build/quality/examples.json')
  if(!out.toLowerCase().endsWith('.json'))throw Error('请选择 JSON 报告路径')
  const results=[]
  await stageOutput(out,async file=>{
    const environment=await withStudio(async page=>{
      await page.evaluate(()=>{
        const el=document.createElement('input')
        el.id='sample';el.type='file';el.hidden=true
        document.body.append(el)
      })
      for(const item of files){
        try{
          await page.locator('#sample').setInputFiles(path.join(root,item))
          const result=await page.evaluate(async()=>{
            const source=document.getElementById('sample').files[0]
            const {project,warnings}=await Yingye.importPptx(source)
            const report=await Yingye.auditRoundTrip(project)
            return {fingerprint:await contentId(source),initialWarnings:warnings.length,...report}
          })
          results.push({file:item,...result})
          const first=result.cycles[0]?.summary
          console.log(item,result.ok?'OK':'FAIL',first?.pages??'-','页',first?.matched??'-','个对象',result.initialWarnings,'条初次导入提示')
        }catch{
          results.push({file:item,ok:false,reason:'IMPORT_OR_AUDIT_FAILED'})
          console.log(item,'FAIL')
        }
      }
      return {platform:process.platform,arch:process.arch,browser:page.context().browser().version(),node:process.version}
    })
    const count=field=>results.reduce((sum,r)=>sum+(r.cycles?.[0]?.summary?.[field]||0),0)
    const summary={files:results.length,passed:results.filter(r=>r.ok).length,pages:count('pages'),matched:count('matched')}
    const ok=summary.files===summary.passed
    fs.writeFileSync(file,JSON.stringify({version:1,environment,host:'HOST_NOT_RUN',ok,summary,results},null,2)+'\n')
    console.log(JSON.stringify(summary))
    if(!ok)process.exitCode=2
  })
}
review().catch(e=>{console.error(e.message);process.exitCode=1})
