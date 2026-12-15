// Run inside the extracted add-in kit. Only the common player is served.
const fs=require('node:fs')
const path=require('node:path')
const https=require('node:https')
const os=require('node:os')
const dir=path.join(os.homedir(),'.office-addin-dev-certs')
const files={'/index.html':'text/html; charset=utf-8','/runtime.js':'text/javascript; charset=utf-8','/icon.png':'image/png','/icon-64.png':'image/png'}
const cert=path.join(dir,'localhost.crt'),key=path.join(dir,'localhost.key')
if(!fs.existsSync(cert)||!fs.existsSync(key)){
  console.error('本机缺少开发证书。请先按使用说明运行 npx office-addin-dev-certs install')
  process.exit(1)
}
const server=https.createServer({cert:fs.readFileSync(cert),key:fs.readFileSync(key)},(req,res)=>{
  const route=req.url.split('?')[0],name=route==='/'?'/index.html':route
  if(!Object.hasOwn(files,name)){res.writeHead(404);res.end();return}
  res.writeHead(200,{'Content-Type':files[name],'Cache-Control':'no-store'})
  res.end(fs.readFileSync(path.join(__dirname,'web',name.slice(1))))
})
server.listen(3000,'127.0.0.1',()=>console.log('映页 PowerPoint 播放器已启动 https://localhost:3000/ 。放映期间保持此窗口打开。'))
module.exports=server
