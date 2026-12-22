// Compare the actual PPTX in a second renderer. This command runs locally.
// The optional replacement pass is deliberately separate from normal export.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFile}=require('node:child_process'),{promisify}=require('node:util')
const {pathToFileURL}=require('node:url')
const {withStudio,writeBlob}=require('./browser.cjs')
const {capturePowerPoint,saveCapture,identity,sha256}=require('./capture.cjs')
const run=promisify(execFile)
const usage='用法 npm run proof -- 输入.json或HTML 输出目录 [--screens=截图目录 | --powerpoint] [--refine | --refine-layout] [--limit=3] [--max-changes=2] [--min-gain=0.02] [--threshold=28]'
const label=i=>String(i+1).padStart(3,'0')

function proofArgs([input,output,...flags]){
  if(!input||!output||output.startsWith('--'))throw Error(usage)
  const options={}
  let screens,refine=false,powerpoint=false,layout=false
  for(const flag of flags){
    if(flag==='--powerpoint'){powerpoint=true;continue}
    if(flag==='--refine-layout'){layout=true;continue}
    if(flag==='--refine'){refine=true;continue}
    if(flag.startsWith('--screens=')&&flag.length>10){screens=path.resolve(flag.slice(10));continue}
    const match=/^--(limit|max-changes|min-gain|threshold)=(\d*\.?\d+)$/.exec(flag)
    if(!match)throw Error('未知选项 '+flag+'\n'+usage)
    const key=({'max-changes':'maxChanges','min-gain':'minGain'})[match[1]]||match[1]
    const n=Number(match[2])
    if((key==='limit'&&(!Number.isInteger(n)||n<1||n>12))||
       (key==='maxChanges'&&!Number.isSafeInteger(n))||
       (['threshold','minGain'].includes(key)&&n>255))throw Error('参数超出范围 '+flag)
    options[key]=n
  }
  if(layout&&(refine||options.limit!=null))throw Error('--refine-layout 与艺术字转图及其候选数量不能同时使用')
  if(screens&&powerpoint)throw Error('已有截图与重新调用 PowerPoint 不能同时选择')
  if(screens&&(refine||layout))throw Error('单套外部截图只能用于比较，自动修正需要以同一播放器重新渲染每轮输出')
  if(!refine&&!layout){
    if(Object.keys(options).some(k=>k!=='threshold'))throw Error('候选与修改选项需要 --refine')
    options.maxChanges=0
  }
  return {input:path.resolve(input),output:path.resolve(output),screens,options,powerpoint,layout}
}
function screenshotFiles(folder,count){
  const shots=fs.readdirSync(folder,{withFileTypes:true}).filter(f=>f.isFile()&&/\.(png|jpe?g)$/i.test(f.name))
    .map(f=>f.name)
  const pageNumber=file=>Number(/(\d+)\.(png|jpe?g)$/i.exec(file)?.[1])
  shots.sort((a,b)=>pageNumber(a)-pageNumber(b))
  if(shots.length!==count)throw Error('需要 '+count+' 张整页截图，实际找到 '+shots.length+' 张')
  if(count>1&&shots.some((f,i)=>pageNumber(f)!==i+1)){
    throw Error('截图文件名末尾请按 1 至 '+count+' 连续编号，如 Slide1.png、Slide2.png')
  }
  return shots.map(f=>path.join(folder,f))
}
async function officeHost(program,raster){
  const version=async command=>{
    const {stdout,stderr}=await run(command,command===program?['--version']:['-v'],{timeout:30000,windowsHide:true})
    return (stdout||stderr).trim().split('\n')[0]
  }
  const environment={platform:process.platform,os:os.release(),raster:await version(raster),locale:Intl.DateTimeFormat().resolvedOptions().locale}
  try{
    const {stdout}=await run('fc-list',['--format','%{family} %{style}\\n'],{timeout:15000,maxBuffer:8388608})
    environment.fontSet=sha256(stdout.split('\n').sort().join('\n'))
  }catch{
    // A minimal workstation may have fontconfig libraries but no fc-list.
    const roots=process.platform==='win32'?[path.join(process.env.WINDIR||'C:\\Windows','Fonts'),path.join(process.env.LOCALAPPDATA||'','Microsoft/Windows/Fonts')]:
      ['/usr/share/fonts','/usr/local/share/fonts',path.join(os.homedir(),'.local/share/fonts'),path.join(os.homedir(),'.fonts'),
        '/System/Library/Fonts','/Library/Fonts',path.join(os.homedir(),'Library/Fonts')]
    const files=[]
    for(const root of roots){
      if(!fs.existsSync(root))continue
      for(const f of fs.readdirSync(root,{recursive:true})){
        if(!/\.(otf|ttf|ttc|otc|woff2?)$/i.test(f))continue
        const m=fs.statSync(path.join(root,f))
        files.push([path.basename(f),m.size,m.mtimeMs])
      }
    }
    environment.fontSet=files.length?sha256(JSON.stringify(files.sort())):'UNKNOWN'
  }
  return {application:'LibreOffice Impress',build:await version(program),method:'PDF to PNG',environment}
}
async function renderOffice(input,folder,profile,count){
  const program=process.env.SOFFICE||'soffice',raster=process.env.PDFTOPPM||'pdftoppm'
  const opts={timeout:240000,windowsHide:true}
  const filter='pdf:impress_pdf_Export:{"UseLosslessCompression":{"type":"boolean","value":"true"},"ReduceImageResolution":{"type":"boolean","value":"false"}}'
  try{
    const host=await officeHost(program,raster)
    await run(program,['-env:UserInstallation='+pathToFileURL(profile).href,'--headless','--norestore','--convert-to',filter,'--outdir',folder,input],opts)
    const pdf=path.join(folder,path.basename(input,'.pptx')+'.pdf')
    if(!fs.existsSync(pdf))throw Error('LibreOffice 没有输出 PDF，请确认安装了 Impress')
    await run(raster,['-png','-scale-to-x','1280','-scale-to-y','720',pdf,path.join(folder,'slide')],opts)
    return saveCapture(input,screenshotFiles(folder,count),path.join(folder,'capture'),host)
  }catch(e){
    if(e.code==='ENOENT')throw Error('找不到 '+e.path+'，请安装 LibreOffice Impress 和 Poppler，或设置 SOFFICE 与 PDFTOPPM')
    throw e
  }
}
function imageURL(file){
  return 'data:image/'+(/\.png$/i.test(file)?'png':'jpeg')+';base64,'+fs.readFileSync(file,'base64')
}
function outputFolder(wanted){
  fs.mkdirSync(wanted,{recursive:true})
  if(!fs.readdirSync(wanted).length)return wanted
  return fs.mkdtempSync(path.join(wanted,'proof-'))
}
async function proof({input,output,screens,options,powerpoint,layout}){
  if(powerpoint&&process.platform!=='win32')throw Error('HOST_NOT_RUN 此命令需要 Windows 桌面版 PowerPoint')
  const source=fs.readFileSync(input,'utf8')
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'yingye-proof-'))
  const result=path.join(workspace,'report'),assets=path.join(result,'pages')
  fs.mkdirSync(assets,{recursive:true})
  const passes=[]
  try{
    return await withStudio(async page=>{
      await page.exposeFunction('renderDeckInOffice',async(data,meta)=>{
        const {phase,index,count,pass}=meta
        const folder=path.join(workspace,String(pass))
        fs.mkdirSync(folder)
        const pptx=path.join(folder,'book.pptx')
        fs.writeFileSync(pptx,Buffer.from(data,'base64'))
        console.log((phase==='baseline'?'原稿':phase==='verify'?'整稿复测':'第 '+(index+1)+' 页对照')+' · '+count+' 页')
        const baseline=passes[0]?.evidence
        const {shots,evidence}=screens?{shots:screenshotFiles(screens,count)}:powerpoint?
          await capturePowerPoint(pptx,path.join(folder,'capture'),{count,baseline}):
          await renderOffice(pptx,folder,path.join(workspace,'profile'),count)
        if(baseline&&identity(baseline)!==identity(evidence))throw Error('EVIDENCE_MISMATCH 复测环境发生变化')
        passes[pass]={shots,pptx,evidence}
        return evidence
      })
      await page.exposeFunction('readRenderedPage',(pass,i)=>imageURL(passes[pass].shots[i]))
      const report=await page.evaluate(async({source,options,layout})=>{
        const p=Yingye.parse(source)
        window.proofProject=p
        const capture=async(blob,meta)=>{
          const raw=await new Promise((resolve,reject)=>{
            const r=new FileReader()
            r.onload=()=>resolve(r.result.split(',')[1])
            r.onerror=()=>reject(r.error)
            r.readAsDataURL(blob)
          })
          const evidence=await renderDeckInOffice(raw,meta)
          return {count:meta.count,evidence,read:i=>readRenderedPage(meta.pass,i)}
        }
        const {project,report}=await (layout?Yingye.refineLayout:Yingye.refineExport)(p,capture,options)
        if(report.patches.length)window.refined=project
        return {...report,name:p.name}
      },{source,layout,options:{...options,requireEvidence:!screens}})
      const {before,after,patches,pass}=report
      report.renderer=screens?'外部截图':passes[0].evidence.application
      report.host=screens?{status:'UNVERIFIED_IMAGES',actions:'NOT_RUN'}:
        {status:'STATIC_CAPTURED',build:passes[0].evidence.build,actions:'NOT_RUN',manifest:'capture/manifest.json'}
      if(!screens){
        for(const n of new Set([0,pass])){
          const dir=n?'verified-capture':'capture'
          fs.cpSync(path.dirname(passes[n].shots[0]),path.join(result,dir),{recursive:true})
          if(n)report.host.verified=dir+'/manifest.json'
        }
      }
      fs.copyFileSync(passes[0].pptx,path.join(result,'original.pptx'))
      if(patches.length){
        fs.copyFileSync(passes[pass].pptx,path.join(result,'verified.pptx'))
        fs.writeFileSync(path.join(result,'verified.json'),await page.evaluate(()=>JSON.stringify(window.refined)))
      }
      for(const {index:i} of before.pages){
        const saveImage=(file,tag)=>{
          const name='pages/'+label(i)+'-'+tag+(/\.png$/i.test(file)?'.png':'.jpg')
          fs.copyFileSync(file,path.join(result,name))
          return name
        }
        const pre=saveImage(passes[0].shots[i],'original')
        const post=pass?saveImage(passes[pass].shots[i],'verified'):pre
        const preview='pages/'+label(i)+'-preview.png',diff='pages/'+label(i)+'-diff.png'
        await writeBlob(page,path.join(result,preview),index=>Yingye.renderSlide(window.proofProject,index),i)
        await writeBlob(page,path.join(result,diff),async({index,pass,threshold})=>
          (await Yingye.compareExport(window.proofProject,index,await readRenderedPage(pass,index),{threshold})).diff,
          {index:i,pass,threshold:report.threshold})
        after.pages[i].frames={pre,post,preview,diff}
      }
      const write=(name,text)=>fs.writeFileSync(path.join(result,name),text)
      const batch=layout?{baseRevision:report.baseRevision,patches:patches.map(({index,...patch})=>patch)}:{patches}
      write('patches.json',JSON.stringify(batch,null,2))
      write('report.json',JSON.stringify(report,null,2))
      const template=fs.readFileSync(path.join(__dirname,'../src/proof.html'),'utf8')
      write('index.html',template.replace('__REPORT_DATA__',()=>JSON.stringify(report).replaceAll('<','\\u003c')))
      const destination=outputFolder(output)
      fs.cpSync(result,destination,{recursive:true,force:false,errorOnExist:true})
      console.log('RGB 平均绝对误差 '+before.mae.toFixed(3)+' → '+after.mae.toFixed(3)+'，采用 '+patches.length+' 处修改')
      if(report.interrupted)console.log('已回退',report.rejected.at(-1).reason)
      console.log(path.join(destination,'index.html'))
      return destination
    })
  }finally{fs.rmSync(workspace,{recursive:true,force:true})}
}
if(require.main===module){
  Promise.resolve().then(()=>proof(proofArgs(process.argv.slice(2)))).catch(e=>{console.error(e.message);process.exitCode=1})
}
module.exports={proof,proofArgs,screenshotFiles}
