// Distributed with the localhost kit. Delegate registration and development
// certificates to Microsoft's own CLI, only after the presenter opts in.
const {spawn}=require('node:child_process')
const readline=require('node:readline/promises')
const {platform}=process
const windows=platform==='win32'
function npx(args){
  return new Promise((resolve,reject)=>{
    const child=spawn(windows?'cmd.exe':'npx',windows?['/d','/c','npx',...args]:args,{cwd:__dirname,stdio:'inherit'})
    child.once('error',reject)
    child.once('exit',code=>code===0?resolve():reject(Error('微软开发工具未能完成操作，请检查终端输出。')))
  })
}
async function main(){
  if(!windows&&platform!=='darwin')throw Error('此启动程序用于 Windows 或 macOS 上的桌面版 PowerPoint。')
  const rl=readline.createInterface({input:process.stdin,output:process.stdout})
  console.log('映页 · PowerPoint 网页加载项测试\n请先关闭测试文稿 slides.pptx。需要可联网的 Node.js、npm 和 Microsoft PowerPoint。')
  console.log('继续将使用微软的 office-addin-dev-certs 配置本机 HTTPS 开发证书，使用 office-addin-dev-settings 注册开发加载项并打开演示副本。')
  console.log('仅在你允许安装开发证书和测试加载项的电脑上使用。退出及移除方法见使用说明。')
  const ok=await rl.question('输入 Y 并回车继续，直接回车取消。 ')
  rl.close()
  if(ok.trim().toLowerCase()!=='y')return
  await npx(['office-addin-dev-certs@3.0.1','install'])
  const server=require('./serve.cjs')
  server.once('error',e=>console.error(e.code==='EADDRINUSE'?'3000 端口正在使用，请关闭先前运行的播放器后再试。':e.message))
  server.once('listening',async()=>{
    try{
      await npx(['office-addin-dev-settings@4.0.1','sideload','manifest.xml','desktop','--app','powerpoint','--document','slides.pptx'])
      console.log('在 PowerPoint 放映中点击“启动交互”。如只见封面，请查阅使用说明。结束后按 Ctrl+C 停止本地服务。')
    }catch(e){server.close();console.error(e.message);process.exitCode=1}
  })
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
