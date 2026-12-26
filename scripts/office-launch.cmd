rem /* Yingye PowerPoint player - Windows starter and Node.js application
@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
set "YY_HOME=%LOCALAPPDATA%\Yingye\PowerPoint"
set "YY_DIAG="
if /i "%~1"=="--diagnose" set "YY_DIAG=1"
set "YY_ARCH=x86"
if /i "%PROCESSOR_ARCHITECTURE%"=="AMD64" set "YY_ARCH=x64"
if /i "%PROCESSOR_ARCHITEW6432%"=="AMD64" set "YY_ARCH=x64"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "YY_ARCH=arm64"
if /i "%PROCESSOR_ARCHITEW6432%"=="ARM64" set "YY_ARCH=arm64"
set "YY_NODE=node-v22.24.0-win-%YY_ARCH%"
set "PATH=%YY_HOME%\%YY_NODE%;%PATH%"
where.exe node.exe >nul 2>nul
if errorlevel 1 goto runtime
where.exe npx.cmd >nul 2>nul
if errorlevel 1 goto runtime
node.exe -e "process.exit(Number(process.versions.node.split('.')[0])>=22?0:1)"
if not errorlevel 1 goto run
:runtime
if defined YY_DIAG (
  echo [RUNTIME_MISSING] 未找到 Node.js 22 及 npm。诊断模式不会下载软件。
  exit /b 2
)
echo 映页需要 Node.js 22 和 npm。可从 nodejs.org 下载并校验便携版，仅供本机当前用户使用。
echo 保存到 "%YY_HOME%"，不会修改系统 PATH。
choice /C YN /N /M "允许下载并解压 Node.js 吗？ [Y/N] "
if errorlevel 2 (
  echo [CANCELLED] 未安装运行环境。也可以用浏览器打开映页导出的交互 HTML。
  exit /b 0
)
if not errorlevel 1 exit /b 1
if "%YY_ARCH%"=="x64" set "YY_SHA=4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366"
if "%YY_ARCH%"=="arm64" set "YY_SHA=05f458a6f16a9f035b1ee8e007416892b081fc3e3ce89f8f60feba99a8efae61"
if "%YY_ARCH%"=="x86" set "YY_SHA=84d57b85e8e4feb8331359194863713979278f5d27e1c50a2cd9a83aacfb532d"
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; $dir=$env:YY_HOME; [IO.Directory]::CreateDirectory($dir) | Out-Null; $file=Join-Path $dir ($env:YY_NODE+'.zip'); Invoke-WebRequest -UseBasicParsing -Uri ('https://nodejs.org/dist/v22.24.0/'+$env:YY_NODE+'.zip') -OutFile $file; if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $env:YY_SHA) {throw 'Node.js SHA-256 mismatch'}; Expand-Archive -LiteralPath $file -DestinationPath $dir -Force; Remove-Item -LiteralPath $file"
if errorlevel 1 goto failed
:run
if defined YY_DIAG goto diagnose
node.exe "%~f0"
if not errorlevel 1 exit /b 0
goto failed
:diagnose
node.exe "%~f0" --diagnose
exit /b %errorlevel%
:failed
echo 如无法配置，请改用浏览器打开交互 HTML。
pause
exit /b 1
*/: ;
// The Windows commands above are a comment for Node. All player assets are
// embedded below. No presentation code is read or executed in this process.
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const https=require('node:https')
const net=require('node:net')
const {X509Certificate,createPrivateKey}=require('node:crypto')
const {spawn}=require('node:child_process')
const {createInterface}=require('node:readline/promises')
const kit=__YINGYE_PLAYER__
const home=process.env.YY_HOME||path.join(os.homedir(),'.yingye','PowerPoint')
const manifest=path.join(home,'manifest.xml')
const certDir=path.join(os.homedir(),'.office-addin-dev-certs')
const cert=path.join(certDir,'localhost.crt'),key=path.join(certDir,'localhost.key')
const windows=process.platform==='win32'
function execute(cmd,args,cwd,options={}){
  return new Promise((resolve,reject)=>{
    const child=spawn(cmd,args,{cwd,stdio:'inherit',...options})
    child.once('error',reject)
    child.once('exit',code=>code===0?resolve():reject(Error('操作失败，请检查上方提示。')))
  })
}
function office(...args){
  return windows?execute('cmd.exe',['/d','/c','npx.cmd','--yes',...args],home):execute('npx',['--yes',...args],home)
}
// Only reuse a matching player signed by our local development certificate.
// Never send a slide, a file name, or user code to the listener.
function matchesPlayerFile(name){
  return new Promise(resolve=>{
    const expected=Buffer.from(kit.web[name][1])
    const ca=path.join(certDir,'ca.crt')
    https.get('https://localhost:3000'+name,{
      family:4,agent:false,signal:AbortSignal.timeout(1600),
      ca:fs.readFileSync(fs.existsSync(ca)?ca:cert),allowPartialTrustChain:true
    },res=>{
      let offset=0
      res.on('data',chunk=>{
        if(!expected.subarray(offset,offset+chunk.length).equals(chunk)){
          resolve(false);res.destroy();return
        }
        offset+=chunk.length
      })
      res.on('end',()=>resolve(res.statusCode===200&&offset===expected.length))
      res.on('error',()=>resolve(false))
    }).on('error',()=>resolve(false))
  })
}
async function runningPlayer(){
  return await matchesPlayerFile('/index.html')&&await matchesPlayerFile('/runtime.js')
}
const explanations={
  CERT_MISSING:'缺少本机开发证书。允许安装时输入 Y，或改用交互 HTML。',
  CERT_INVALID:'本机开发证书不可用。请检查系统时间、文件权限或重新配置。',
  CERT_EXPIRED:'本机开发证书已过期，请检查系统时间或输入 Y 重新配置。',
  CERT_FUTURE:'证书尚未生效，请检查本机日期与时间。',
  CERT_INSTALL:'证书安装未完成。请检查 npm 网络、系统信任提示和组织策略。',
  PERMISSION:'无法读取或写入本机配置，或系统不允许端口绑定。请检查当前用户权限。',
  PORT_BUSY:'端口 3000 已占用，未确认相同播放器。若是自己的旧窗口，请按 Ctrl+C 关闭后重试。',
  PORT_ERROR:'无法使用本机端口 3000，请检查本机网络设置。',
  NETWORK:'下载失败，请检查网络和 npm 可用性。无法联网时可选择本地交互 HTML。',
  REGISTER_FAILED:'未完成加载项注册。请检查 Office 是否允许测试加载项和 npm 网络。',
  UNREGISTER_FAILED:'未完成注销，配置文件已保留。请确认 Office 设置后重试。',
  MANIFEST_MISSING:'未找到本机的映页加载项清单，请先配置。',
  MANIFEST_STALE:'加载项清单版本不一致，请先关闭自己的旧播放器，再重新配置。',
  START_FAILED:'播放器未启动，请检查 Node.js、证书和桌面版 PowerPoint。'
}
function failureCode(e,fallback='START_FAILED'){
  if(Object.hasOwn(explanations,e?.code))return e.code
  if(['EPERM','EACCES','EROFS'].includes(e?.code))return 'PERMISSION'
  if(e?.code==='EADDRINUSE')return 'PORT_BUSY'
  if(['EHOSTUNREACH','ENOTFOUND','ECONNRESET','ETIMEDOUT','EAI_AGAIN'].includes(e?.code))return 'NETWORK'
  if(e?.code?.startsWith('ERR_OSSL_'))return 'CERT_INVALID'
  return fallback
}
function issue(code){return Object.assign(Error('['+code+'] '+explanations[code]),{code})}
function certificateState(){
  if(!fs.existsSync(cert)||!fs.existsSync(key))return 'CERT_MISSING'
  try{
    const info=new X509Certificate(fs.readFileSync(cert)),now=Date.now()
    if(Date.parse(info.validFrom)>now)return 'CERT_FUTURE'
    if(Date.parse(info.validTo)<=now)return 'CERT_EXPIRED'
    return info.checkHost('localhost')&&info.checkPrivateKey(createPrivateKey(fs.readFileSync(key)))?'CERT_CURRENT':'CERT_INVALID'
  }catch(e){return failureCode(e,'CERT_INVALID')}
}
function manifestState(){
  try{
    if(!fs.existsSync(manifest))return 'MANIFEST_MISSING'
    return fs.readFileSync(manifest,'utf8')===kit.manifest?'LOCAL_MATCH':'MANIFEST_STALE'
  }catch(e){return failureCode(e,'PERMISSION')}
}
// Attempt only the player's own local bind. No remote hosts are contacted,
// and an occupied port never results in terminating another process.
async function playerState(certificate){
  const status=await new Promise(resolve=>{
    const socket=net.createServer()
    socket.once('error',e=>resolve(failureCode(e,'PORT_ERROR')))
    socket.listen(3000,'127.0.0.1',()=>socket.close(()=>resolve('PORT_FREE')))
  })
  if(status==='PORT_BUSY'&&certificate==='CERT_CURRENT'){
    try{if(await runningPlayer())return 'REUSABLE'}catch{}
  }
  return status
}
async function diagnose(){
  const certificate=certificateState(),configuration=manifestState()
  const port=await playerState(certificate)
  const problems=[certificate,configuration,port].filter(k=>Object.hasOwn(explanations,k))
  return {version:1,certificate,configuration,port,officeRegistration:'NOT_VERIFIED',officeNetwork:'NOT_TESTED',
    localReady:!problems.length,problems:problems.map(code=>({code,message:explanations[code]}))}
}
async function ask(prompt){
  const rl=createInterface({input:process.stdin,output:process.stdout})
  try{return (await rl.question(prompt)).trim()}
  finally{rl.close()}
}
async function selectSlides(){
  const files=fs.readdirSync(__dirname,{withFileTypes:true})
    .filter(f=>f.isFile()&&!/^(?:~\$|\.)/.test(f.name)&&/\.pptx$/i.test(f.name))
    .map(f=>f.name).sort((a,b)=>a.localeCompare(b,'zh-CN',{numeric:true}))
  const standard=files.find(f=>f.toLowerCase()==='slides.pptx')
  if(standard||files.length<2)return standard||files[0]
  console.log('同目录下有多份文稿：')
  files.forEach((name,i)=>console.log('  '+(i+1)+'. '+name))
  const answer=await ask('输入要打开的序号，直接回车可稍后在 PowerPoint 中自行打开。 ')
  if(/^\d+$/.test(answer))return files[Number(answer)-1]
}
async function openSlides(){
  const file=await selectSlides()
  if(!file){
    console.log('请在 PowerPoint 中打开你的交互 PPTX。')
    return
  }
  const full=path.join(__dirname,file)
  console.log('正在打开 '+file)
  try{
    // Keep the command constant. cmd expands the quoted path exactly once.
    if(windows)await execute('cmd.exe',['/d','/v:off','/c','start "" powerpnt.exe "%YY_DECK%"'],__dirname,
      {windowsVerbatimArguments:true,env:{...process.env,YY_DECK:full}})
    else await execute('open',['-a','Microsoft PowerPoint',full],__dirname)
  }catch{console.log('请手动用 Microsoft PowerPoint 打开同目录的 '+file+'。')}
}
function serve(){
  const server=https.createServer({cert:fs.readFileSync(cert),key:fs.readFileSync(key)},(req,res)=>{
    const route=req.url.split('?')[0],name=route==='/'?'/index.html':route
    if(!Object.hasOwn(kit.web,name)){res.writeHead(404);res.end();return}
    const [type,body]=kit.web[name]
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'})
    res.end(body,type==='image/png'?'base64':'utf8')
  })
  return new Promise((resolve,reject)=>{
    server.once('error',e=>reject(issue(failureCode(e,'PORT_ERROR'))))
    server.listen(3000,'127.0.0.1',()=>resolve(server))
  })
}
async function main(){
  if(process.argv.includes('--diagnose')){
    const report=await diagnose()
    console.log(JSON.stringify(report,null,2))
    if(!report.localReady)process.exitCode=2
    return
  }
  console.log('映页  /  PowerPoint 交互网页')
  if(process.argv.includes('--serve')){await serve();console.log('https://localhost:3000/');return}
  if(!windows&&process.platform!=='darwin')throw Error('请使用 Windows 或 macOS 桌面版 PowerPoint。')
  const report=await diagnose()
  for(const {code} of report.problems)console.log(issue(code).message)
  const registered=report.configuration==='LOCAL_MATCH'
  const ready=report.localReady
  if(ready&&report.port==='REUSABLE'){
    console.log('已连接当前映页播放器。同一台电脑上的多份演示可以共用这个窗口。')
    return openSlides()
  }
  console.log('本机诊断无法确认 Office 的加载项策略或 Office.js 连接。无法使用时，请选择交互 HTML。')
  if(!ready)console.log('首次配置将通过 npm 使用微软工具安装本机 HTTPS 开发证书并注册 PowerPoint 测试加载项。')
  console.log('配置位置为 '+home+'。需要联网，只在允许安装加载项的电脑上继续。')
  const prompt=ready?'按回车启动，Y 重新配置，U 注销加载项，Q 退出。 ':
    registered?'输入 Y 重新配置并启动，U 注销加载项，直接回车退出。 ':'输入 Y 同意首次配置并启动，直接回车取消。 '
  const answer=(await ask(prompt)).toLowerCase()
  const settings='office-addin-dev-settings@4.0.1'
  if(registered&&answer==='u'){
    try{await office(settings,'unregister','manifest.xml')}
    catch(e){throw issue(failureCode(e,'UNREGISTER_FAILED'))}
    fs.unlinkSync(manifest)
    console.log('已注销。共享开发证书已保留。如无其他项目使用，可执行 npx office-addin-dev-certs uninstall。')
    return
  }
  const setup=answer==='y'
  if(!setup&&(!ready||answer!=='')){console.log('[CANCELLED] 已退出，本次未执行配置。');return}
  if(report.port!=='PORT_FREE')throw issue(report.port==='REUSABLE'?'PORT_BUSY':report.port)
  if(setup){
    fs.mkdirSync(home,{recursive:true})
    try{await office('office-addin-dev-certs@3.0.1','install')}
    catch(e){throw issue(failureCode(e,'CERT_INSTALL'))}
    const state=certificateState()
    if(state!=='CERT_CURRENT')throw issue(state)
  }
  const server=await serve()
  try{
    if(setup){
      const previous=fs.existsSync(manifest)?fs.readFileSync(manifest):null
      try{
        fs.writeFileSync(manifest,kit.manifest)
        await office(settings,'register','manifest.xml')
      }catch(e){
        if(previous)fs.writeFileSync(manifest,previous)
        else fs.rmSync(manifest,{force:true})
        throw issue(failureCode(e,'REGISTER_FAILED'))
      }
    }
  }catch(e){server.close();throw e}
  console.log('映页播放器已启动。所有网页共用本机端口 3000。保留此窗口，放映时点“启动交互”。结束后按 Ctrl+C。')
  await openSlides()
}
main().catch(e=>{console.error(issue(failureCode(e)).message);process.exitCode=1})
