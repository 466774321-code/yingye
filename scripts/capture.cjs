// Keep host collection separate from visual comparison. A file hash binds
// a manifest to one exported artifact and a hash per page detects mix-ups.
const fs=require('node:fs'),path=require('node:path')
const {promisify}=require('node:util'),{execFile}=require('node:child_process')
const {createHash}=require('node:crypto')
const run=promisify(execFile)
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex')
const fileHash=file=>sha256(fs.readFileSync(file))
const shotName=i=>String(i+1).padStart(3,'0')+'.png'
function screenInfo(file){
  const bytes=fs.readFileSync(file)
  if(bytes.length<33||bytes.readBigUInt64BE(0)!==0x89504e470d0a1a0an||bytes.toString('ascii',12,16)!=='IHDR')throw Error('截图必须为完整的 PNG')
  return {width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),sha256:sha256(bytes)}
}
function identity(evidence){
  return JSON.stringify([evidence.application,evidence.build,evidence.method,evidence.width,evidence.height,evidence.environment])
}
function validateCapture(input,file,count,baseline){
  const m=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''))
  const dir=path.dirname(file),shots=[]
  if(m?.version!==1||m.fingerprint!==fileHash(input)||!m.application||!m.build||!m.method||
    !Number.isSafeInteger(m.count)||m.count<1||(count!==undefined&&m.count!==count)||m.width!==1280||m.height!==720||
    !Array.isArray(m.screens)||m.screens.length!==m.count||!m.environment)
    throw Error('EVIDENCE_MISMATCH 采集环境、文稿指纹、页数或尺寸不匹配')
  if(baseline&&identity(m)!==identity(baseline))throw Error('EVIDENCE_MISMATCH 复测使用的渲染环境发生了变化')
  const slideIds=new Set()
  for(const [index,item] of m.screens.entries()){
    if(item?.index!==index||item.file!==shotName(index))throw Error('EVIDENCE_MISMATCH 截图编号与页序不一致')
    if(item.slideId!=null){
      if(slideIds.has(item.slideId))throw Error('EVIDENCE_MISMATCH 幻灯片 ID 重复')
      slideIds.add(item.slideId)
    }
    const image=path.join(dir,item.file)
    if(!fs.existsSync(image)||!fs.lstatSync(image).isFile())throw Error('EVIDENCE_MISMATCH 缺少截图 '+item.file)
    const actual=screenInfo(image)
    if(item.sha256!==actual.sha256||actual.width!==m.width||actual.height!==m.height)throw Error('EVIDENCE_MISMATCH 截图内容或尺寸已变化 '+item.file)
    shots.push(image)
  }
  if(fs.readdirSync(dir).filter(name=>/\.(png|jpe?g)$/i.test(name)).length!==m.count)throw Error('EVIDENCE_MISMATCH 采集目录含多余截图')
  return {evidence:m,shots}
}
function saveCapture(input,shots,folder,host){
  fs.mkdirSync(folder,{recursive:true})
  const screens=shots.map((filename,index)=>{
    const file=shotName(index)
    fs.copyFileSync(filename,path.join(folder,file),fs.constants.COPYFILE_EXCL)
    const {sha256}=screenInfo(filename)
    return {file,index,sha256}
  })
  const report={version:1,...host,width:1280,height:720,actions:'NOT_RUN',count:screens.length,screens,
    fingerprint:fileHash(input),capturedAt:new Date().toISOString()}
  const file=path.join(folder,'manifest.json')
  fs.writeFileSync(file,JSON.stringify(report,null,2),{flag:'wx'})
  return validateCapture(input,file,screens.length)
}
async function capturePowerPoint(input,output,{count,baseline,roundTrip=false}={}){
  if(process.platform!=='win32')throw Error('HOST_NOT_RUN 需要登录 Windows 桌面并安装 PowerPoint，本次没有运行真机复测')
  const folder=path.resolve(output),file=path.resolve(input)
  if(!/\.pptx$/i.test(file)||!fs.statSync(file).isFile())throw Error('请提供已生成的 .pptx 演示')
  if(fs.existsSync(folder)&&fs.readdirSync(folder).length)throw Error('采集目录非空，请另选位置')
  fs.mkdirSync(path.dirname(folder),{recursive:true})
  const tmp=fs.mkdtempSync(path.join(path.dirname(folder),'.yy-capture-'))
  try{
    const ps=path.join(__dirname,'capture-powerpoint.ps1')
    const args=['-NoProfile','-NonInteractive','-File',ps,'-InputFile',file,'-OutputFolder',tmp]
    if(roundTrip)args.push('-RoundTrip')
    try{await run('powershell.exe',args,{timeout:300000,windowsHide:true})}
    catch(e){throw Error('HOST_CAPTURE_FAILED PowerPoint 未能完成取图。请检查桌面会话、Office 安装、脚本执行策略和受保护视图。\n'+e.message)}
    const first=validateCapture(file,path.join(tmp,'manifest.json'),count,baseline)
    if(roundTrip)validateCapture(path.join(tmp,'roundtrip.pptx'),path.join(tmp,'reopened/manifest.json'),first.shots.length,first.evidence)
    fs.cpSync(tmp,folder,{recursive:true,force:false,errorOnExist:true})
    return validateCapture(file,path.join(folder,'manifest.json'),count,baseline)
  }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}
async function main([input,output,...args]){
  if(!input||!output||args.some(v=>v!=='--roundtrip'))throw Error('用法 npm run capture -- 演示.pptx 新目录 [--roundtrip]')
  const {evidence}=await capturePowerPoint(input,output,{roundTrip:args.includes('--roundtrip')})
  console.log(evidence.application,evidence.build,evidence.count+' 页，静态截图已核验。单击放映未运行。')
  console.log(path.resolve(output,'manifest.json'))
}
if(require.main===module)main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1})
module.exports={capturePowerPoint,validateCapture,saveCapture,identity,sha256}
