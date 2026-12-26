// Preflight and artifact inspection use the same offline engine as the editor.
const fs=require('node:fs')
const path=require('node:path')
const {withStudio}=require('./browser.cjs')
const {validateCapture}=require('./capture.cjs')
async function main(){
  const flags={},options={},layout={}
  let input
  for(const arg of process.argv.slice(2)){
    if(arg==='--require-interactive')options.requireInteractive=true
    else if(arg==='--offline')options.offline=true
    else if(arg==='--no-runtime')options.allowExternalRuntime=false
    else if(arg==='--capabilities')flags.catalog=true
    else if(arg==='--roundtrip')flags.roundtrip=true
    else if(arg==='--prepare')flags.prepare=true
    else if(arg==='--suggest-layout')flags.suggest=true
    else if(arg==='--layout-report')flags.layoutReport=true
    else if(/^--pages=\d+(,\d+)*$/.test(arg))layout.pages=arg.slice(8).split(',').map(n=>Number(n)-1)
    else if(/^--(margin|gap|max-move|max-changes)=(\d*\.?\d+)$/.test(arg)){
      const [key,value]=arg.slice(2).split('=')
      layout[key.replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=Number(value)
    }
    else if(/^--(target|mode|state|out|verify|evidence)=(.+)$/.test(arg)){
      const i=arg.indexOf('='),key=arg.slice(2,i)
      ;(['target','mode','state'].includes(key)?options:flags)[key]=arg.slice(i+1)
    }else if(!input&&!arg.startsWith('-'))input=arg
    else throw Error('未知选项 '+arg)
  }
  if(!input&&!flags.catalog&&!flags.verify)throw Error('用法 npm run plan -- 工程.json [--target=pptx] [--verify=成稿.pptx] [--out=报告.json]，或使用 --capabilities')
  if(flags.roundtrip&&(!input||flags.catalog||flags.prepare||flags.suggest||!['pptx','officeBundle'].includes(options.target??'pptx')))throw Error('--roundtrip 需要工程文件，目标请选择 pptx 或 officeBundle')
  if((flags.layoutReport||Object.keys(layout).length)&&!flags.suggest)throw Error('排版约束和 --layout-report 需要配合 --suggest-layout')
  if(flags.suggest&&(!input||flags.prepare||flags.catalog||flags.verify||Object.keys(options).length))throw Error('--suggest-layout 请单独指定输入工程和排版约束')
  if(flags.prepare&&(!input||flags.verify||flags.catalog))throw Error('--prepare 需要单独提供一个输入工程')
  if(flags.catalog&&(input||flags.verify))throw Error('--capabilities 无需输入工程或成稿')
  if(flags.evidence&&!flags.verify)throw Error('--evidence 需要配合 --verify')
  if(flags.verify&&!['pptx','officeBundle'].includes(options.target??'pptx'))throw Error('--verify 支持 PPTX 成稿')
  if(flags.out&&[input,flags.verify,flags.evidence].some(f=>f&&path.resolve(f)===path.resolve(flags.out)))throw Error('报告不能覆盖输入文件')
  let evidence
  if(flags.evidence){
    try{evidence=validateCapture(flags.verify,flags.evidence).evidence}
    catch(e){console.error(e.message);process.exitCode=2;return}
  }
  const payload={options,raw:input?fs.readFileSync(input,'utf8'):null,catalog:flags.catalog,prepare:flags.prepare,suggest:flags.suggest,roundtrip:flags.roundtrip,
    evidence,layout,layoutReport:flags.layoutReport}
  const data=await withStudio(async page=>{
    if(flags.verify){
      await page.evaluate(()=>{
        const picker=document.createElement('input')
        picker.id='verifyFile';picker.type='file';picker.hidden=true
        document.body.append(picker)
      })
      await page.locator('#verifyFile').setInputFiles(path.resolve(flags.verify))
    }
    return page.evaluate(async({raw,options,catalog,prepare,suggest,roundtrip,evidence,layout,layoutReport})=>{
      if(catalog)return Yingye.capabilities(options.target)
      const project=raw==null?null:Yingye.parse(raw)
      if(prepare)return Yingye.prepareProject(project)
      if(suggest){
        const result=await Yingye.suggestLayout(project,layout)
        return layoutReport?result:result.proposal
      }
      const plan=project?Yingye.planExport(Yingye.prepareProject(project),options):undefined
      const file=document.getElementById('verifyFile')?.files[0]
      if(roundtrip&&plan?.canExport)plan.roundTrip=await Yingye.auditRoundTrip(project,file,options)
      if(!file)return plan
      const verification=await Yingye.verifyExport(file,{plan,evidence})
      return {...plan,verification}
    },payload)
  })
  const json=JSON.stringify(data,null,2)+'\n'
  if(flags.out){
    const dest=path.resolve(flags.out)
    fs.mkdirSync(path.dirname(dest),{recursive:true})
    const tmp=fs.mkdtempSync(path.join(path.dirname(dest),'.yy-check-'))
    try{
      fs.writeFileSync(path.join(tmp,'report.json'),json)
      fs.renameSync(path.join(tmp,'report.json'),dest)
    }finally{fs.rmSync(tmp,{recursive:true,force:true})}
    console.log(dest)
  }else process.stdout.write(json)
  if(!flags.prepare&&(data.canExport===false||data.roundTrip?.ok===false||data.verification?.ok===false||data.verification?.host.status==='EVIDENCE_MISMATCH'))process.exitCode=2
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
