// With no output path this command previews changes without saving a deck.
// JSON and PPTX are staged together. Never overwrite the source or the data.
const fs=require('node:fs'),path=require('node:path')
const {withStudio,writeBlob}=require('./browser.cjs')
const {stageOutput}=require('./output.cjs')

async function main(){
  const opts={},args=[]
  for(const arg of process.argv.slice(2)){
    if(arg==='--pptx')opts.pptx=true
    else if(/^--(dataset|sheet)=.+/.test(arg))opts[arg.slice(2,arg.indexOf('='))]=arg.slice(arg.indexOf('=')+1)
    else if(arg.startsWith('-'))throw Error('未知选项 '+arg)
    else args.push(arg)
  }
  const [source,file,out]=args
  if(!file||args.length>3||out&&!/\.json$/i.test(out)||!out&&opts.pptx)
    throw Error('用法 npm run refresh -- 工程.json 表格.xlsx [新工程.json] [--dataset=数据集] [--sheet=工作表] [--pptx]')
  const json=/\.json$/i.test(file)
  if(json&&(opts.sheet||opts.dataset))throw Error('JSON 更新中请直接指定 datasets 与 bindings')
  if(!json&&!/\.(csv|tsv|txt|xlsx)$/i.test(file))throw Error('请使用 CSV、TSV、XLSX 或更新 JSON')
  const input=JSON.parse(fs.readFileSync(source,'utf8'))
  const patch=json?JSON.parse(fs.readFileSync(file,'utf8')):null
  const execute=dest=>withStudio(async page=>{
    if(!json){
      await page.evaluate(()=>{
        const picker=document.createElement('input')
        picker.type='file';picker.hidden=true;picker.id='refreshSource'
        document.body.append(picker)
      })
      await page.locator('#refreshSource').setInputFiles(path.resolve(file))
    }
    const result=await page.evaluate(async({input,opts,patch,json,publish})=>{
      const api=Yingye
      if(!json){
        const names=Object.keys(input.datasets||{})
        const id=opts.dataset??(names.length===1?names[0]:null)
        if(!id||!Object.hasOwn(input.datasets||{},id))throw Error('请用 --dataset 指定已有数据集')
        const spec=input.datasets[id]
        const {text}=await api.readSpreadsheet(document.getElementById('refreshSource').files[0],{sheet:opts.sheet})
        patch={datasets:{[id]:api.parseDataset(text,spec)}}
      }
      const preview=await api.previewData(input,patch)
      const {changes,baseRevision,revision,warnings}=preview
      const report={baseRevision,revision,changes:changes.map(({samples,...entry})=>entry),warnings:warnings.length}
      if(!publish)return {report}
      const project=await api.applyDataPreview(input,preview)
      if(opts.pptx){
        const blob=await api.exportPptx(project)
        const checked=await api.auditRoundTrip(project,blob,{reopen:false})
        if(!checked.ok)throw Error('导出回读检查未通过 '+checked.issues.filter(i=>i.severity==='error').map(i=>i.code).join('、'))
        report.verified=true
        window.refreshBlob=blob
      }
      return {report,project}
    },{input,opts,patch,json,publish:!!dest})
    if(dest){
      fs.writeFileSync(dest,JSON.stringify(result.project,null,2)+'\n')
      if(opts.pptx)await writeBlob(page,dest.replace(/\.json$/i,'.pptx'),()=>new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onerror=reject;reader.onload=()=>resolve(reader.result)
        reader.readAsDataURL(window.refreshBlob)
      }))
    }
    return result.report
  })
  const report=out?await stageOutput(out,execute,{inputs:[source,file]}):await execute()
  console.log(JSON.stringify(report,null,2))
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
