rem /* Yingye PowerPoint player - Windows starter and Node.js application
@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
set "YY_HOME=%LOCALAPPDATA%\Yingye\PowerPoint"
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
echo 映页需要 Node.js 22 和 npm。可从 nodejs.org 下载并校验便携版，仅供本机当前用户使用。
echo 保存到 "%YY_HOME%"，不会修改系统 PATH。
choice /C YN /N /M "允许下载并解压 Node.js 吗？ [Y/N] "
if errorlevel 2 exit /b 0
if not errorlevel 1 exit /b 1
if "%YY_ARCH%"=="x64" set "YY_SHA=4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366"
if "%YY_ARCH%"=="arm64" set "YY_SHA=05f458a6f16a9f035b1ee8e007416892b081fc3e3ce89f8f60feba99a8efae61"
if "%YY_ARCH%"=="x86" set "YY_SHA=84d57b85e8e4feb8331359194863713979278f5d27e1c50a2cd9a83aacfb532d"
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; $dir=$env:YY_HOME; [IO.Directory]::CreateDirectory($dir) | Out-Null; $file=Join-Path $dir ($env:YY_NODE+'.zip'); Invoke-WebRequest -UseBasicParsing -Uri ('https://nodejs.org/dist/v22.24.0/'+$env:YY_NODE+'.zip') -OutFile $file; if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $env:YY_SHA) {throw 'Node.js SHA-256 mismatch'}; Expand-Archive -LiteralPath $file -DestinationPath $dir -Force; Remove-Item -LiteralPath $file"
if errorlevel 1 goto failed
:run
node.exe "%~f0"
if not errorlevel 1 exit /b 0
:failed
echo 启动失败。请检查网络、Node.js 22 和桌面版 Microsoft PowerPoint。
pause
exit /b 1
*/: ;
// The Windows commands above are a comment for Node. All player assets are
// embedded below. No presentation code is read or executed in this process.
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const https=require('node:https')
const {X509Certificate}=require('node:crypto')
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
function currentCertificate(){
  if(!fs.existsSync(cert)||!fs.existsSync(key))return false
  try{
    const info=new X509Certificate(fs.readFileSync(cert)),now=Date.now()
    if(Date.parse(info.validFrom)<=now&&Date.parse(info.validTo)>now)return true
  }catch{}
  console.log('本机开发证书已过期或不可用，请检查系统时间或输入 Y 重新配置。')
  return false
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
    server.once('error',e=>reject(e.code==='EADDRINUSE'?Error('端口 3000 已占用。如有旧版映页播放器，请先在旧窗口按 Ctrl+C 关闭，再启动新版。'):e))
    server.listen(3000,'127.0.0.1',()=>resolve(server))
  })
}
async function main(){
  console.log('映页  /  PowerPoint 交互网页')
  if(process.argv.includes('--serve')){await serve();console.log('https://localhost:3000/');return}
  if(!windows&&process.platform!=='darwin')throw Error('请使用 Windows 或 macOS 桌面版 PowerPoint。')
  const registered=fs.existsSync(manifest)&&fs.readFileSync(manifest,'utf8')===kit.manifest
  const ready=currentCertificate()&&registered
  if(ready&&await runningPlayer()){
    console.log('已连接当前映页播放器。同一台电脑上的多份演示可以共用这个窗口。')
    return openSlides()
  }
  console.log('首次配置将通过 npm 使用微软工具安装本机 HTTPS 开发证书并注册 PowerPoint 测试加载项。')
  console.log('配置位置为 '+home+'。需要联网，只在允许安装加载项的电脑上继续。')
  const prompt=ready?'按回车启动，Y 重新配置，U 注销加载项，Q 退出。 ':
    registered?'输入 Y 重新配置并启动，U 注销加载项，直接回车退出。 ':'输入 Y 同意首次配置并启动，直接回车取消。 '
  const answer=(await ask(prompt)).toLowerCase()
  const settings='office-addin-dev-settings@4.0.1'
  if(registered&&answer==='u'){
    await office(settings,'unregister','manifest.xml')
    fs.unlinkSync(manifest)
    console.log('已注销。共享开发证书已保留。如无其他项目使用，可执行 npx office-addin-dev-certs uninstall。')
    return
  }
  const setup=answer==='y'
  if(!setup&&(!ready||answer!==''))return
  if(setup){
    fs.mkdirSync(home,{recursive:true})
    await office('office-addin-dev-certs@3.0.1','install')
  }
  const server=await serve()
  try{
    if(setup){
      fs.writeFileSync(manifest,kit.manifest)
      try{await office(settings,'register','manifest.xml')}
      catch(e){if(!registered)fs.rmSync(manifest,{force:true});throw e}
    }
  }catch(e){server.close();throw e}
  console.log('映页播放器已启动。所有网页共用本机端口 3000。保留此窗口，放映时点“启动交互”。结束后按 Ctrl+C。')
  await openSlides()
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
