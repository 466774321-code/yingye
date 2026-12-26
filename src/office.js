// Office content add-ins use one web-extension part per instance. Only the
// shared player is hosted. Page markup travels in the instance Settings.
const webNamespace='http://schemas.microsoft.com/office/webextensions/webextension/2010/11'
const webRel='http://schemas.microsoft.com/office/2011/relationships/webextension'
const webAppId='46e9bee4-4100-4cdd-8a2c-0166d9949ebc'
const webSetting='yingye.webview.v1'
const officeVersion='1.0.0.0'
function officeConfig(options={}){
  const url=sourceLink(options.baseUrl??'https://localhost:3000/')
  if(!url||/[?#]/.test(url))throw Error('请指定不带查询或片段的 HTTPS 目录地址')
  const storeType=options.storeType??'Registry'
  const store=({Registry:'developer',EXCatalog:'EXCatalog',FileSystem:options.store})[storeType]
  if(!['Registry','EXCatalog','FileSystem'].includes(storeType)||typeof store!=='string'||!store.trim())throw Error('请选择本地开发、集中部署或指定共享目录')
  return {baseUrl:url.endsWith('/')?url:url+'/',storeType,store}
}
function webExtensionWriter(zip,config){
  const parts=[]
  function shape(l,id,poster,relations){
    const n=parts.length+1
    const stem='webextension'+n+'.xml',file='ppt/webextensions/'+stem
    const rid='rIdWeb'+n
    const picture=poster.match(/r:embed="([^"]+)"/)[1]
    const target=relations.find(r=>r.id===picture)?.file
    if(!target)throw Error('未找到网页封面')
    const guid='{'+crypto.randomUUID().toUpperCase()+'}'
    const value=JSON.stringify(webItem(l))
    const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<we:webextension xmlns:we="'+webNamespace+'" xmlns:r="'+relNS+'" id="'+guid+'">'+
      '<we:reference id="'+webAppId+'" version="'+officeVersion+'" store="'+xmlEscape(config.store)+'" storeType="'+config.storeType+'"/>'+
      '<we:alternateReferences/><we:properties><we:property name="'+webSetting+'" value="'+xmlEscape(value)+'"/></we:properties>'+
      '<we:bindings/><we:snapshot r:embed="rId1"/></we:webextension>'
    zip.file(file,xml)
    zip.file('ppt/webextensions/_rels/'+stem+'.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
      '<Relationship Id="rId1" Type="'+relNS+'/image" Target="../media/'+target+'"/></Relationships>')
    parts.push('<Override PartName="/'+file+'" ContentType="application/vnd.ms-office.webextension+xml"/>')
    const relation='<Relationship Id="'+rid+'" Type="'+webRel+'" Target="../webextensions/'+stem+'"/>'
    const markup='<mc:AlternateContent xmlns:mc="'+mcNS+'"><mc:Choice xmlns:we="'+webNamespace+'" xmlns:pca="http://schemas.microsoft.com/office/powerpoint/2013/contentapp" Requires="we pca">'+
      '<p:graphicFrame><p:nvGraphicFramePr>'+nameXML(l,id)+'<p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>'+
      transformXML(l).replaceAll('a:xfrm','p:xfrm')+'<a:graphic><a:graphicData uri="'+webNamespace+'"><we:webextensionref r:id="'+rid+'"/>'+
      '</a:graphicData></a:graphic></p:graphicFrame></mc:Choice><mc:Fallback>'+poster+'</mc:Fallback></mc:AlternateContent>'
    return {markup,relation}
  }
  function contentTypes(){
    if(!parts.length)throw Error('演示中没有可见的交互网页，请先插入交互网页图层')
    return parts.join('')
  }
  return {shape,contentTypes}
}
function readWebExtension(doc){
  const root=doc?.documentElement
  if(root?.namespaceURI!==webNamespace||attr(child(root,'reference'),'id').toLowerCase()!==webAppId)return
  const prop=childrenNamed(child(root,'properties'),'property').find(el=>attr(el,'name')===webSetting)
  if(!prop)return
  return webSource(JSON.parse(attr(prop,'value')))
}
function officeManifest(url){
  const base=xmlEscape(url)
  return ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<OfficeApp xmlns="http://schemas.microsoft.com/office/appforoffice/1.1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="ContentApp">',
    '  <Id>'+webAppId+'</Id><Version>'+officeVersion+'</Version>',
    '  <ProviderName>映页</ProviderName><DefaultLocale>zh-CN</DefaultLocale>',
    '  <DisplayName DefaultValue="映页 · 交互网页"/>',
    '  <Description DefaultValue="在 PowerPoint 幻灯片中运行映页工程内嵌的交互网页。"/>',
    '  <IconUrl DefaultValue="'+base+'icon.png"/>',
    '  <HighResolutionIconUrl DefaultValue="'+base+'icon-64.png"/>',
    '  <Hosts><Host Name="Presentation"/></Hosts>',
    '  <DefaultSettings><SourceLocation DefaultValue="'+base+'index.html"/><RequestedWidth>800</RequestedWidth><RequestedHeight>450</RequestedHeight></DefaultSettings>',
    '  <Permissions>Restricted</Permissions><AllowSnapshot>true</AllowSnapshot>',
    '</OfficeApp>'].join('\n')
}
function officeIcon(size){
  const c=canvasOf(size,size),p=c.getContext('2d')
  p.scale(size/32,size/32)
  p.fillStyle='#6052e9';p.fill(new Path2D('M8 0H24Q32 0 32 8V24Q32 32 24 32H8Q0 32 0 24V8Q0 0 8 0'))
  p.fillStyle='#aea6ff';p.fill(new Path2D('M6 10 20 6v17L6 26z'))
  p.fillStyle='#fff';p.fill(new Path2D('M12 12 26 8v15l-14 3z'))
  p.fillStyle='#6052e9';p.fill(new Path2D('M16 15 23 17 16 21z'))
  return c.toDataURL().split(',')[1]
}
// The player is identical for every document. Do not interpolate project
// content (including file names) into a shell command or the Node program.
function localOfficeLauncher(){
  const kit={manifest:officeManifest('https://localhost:3000/'),web:{
    '/index.html':['text/html; charset=utf-8',officePlayer],
    '/runtime.js':['text/javascript; charset=utf-8',webRuntimeSource],
    '/icon.png':['image/png',officeIcon(32)],
    '/icon-64.png':['image/png',officeIcon(64)]
  }}
  return officeLauncher.replace('__YINGYE_PLAYER__',()=>JSON.stringify(kit)).replace(/\r?\n/g,'\r\n')
}
async function exportOfficeBundle(input=project,options={}){
  checkDeckAbort(options.signal)
  const p=copyTree(input),config=officeConfig(options),zip=new JSZip(),checkpoint=deckCheckpoint(options)
  async function pack(){
    await checkpoint('bundle')
    const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE'})
    await checkpoint('bundle',1)
    return blob
  }
  const data=await exportDeck(p,{...options,office:config})
  zip.file('slides.pptx',await data.arrayBuffer(),{compression:'STORE'})
  const local=config.baseUrl==='https://localhost:3000/'
  if(local&&config.storeType==='Registry'&&!options.full){
    zip.file('Start-Windows.cmd',localOfficeLauncher())
    return pack()
  }
  zip.file('manifest.xml',officeManifest(config.baseUrl))
  zip.file('web/index.html',officePlayer)
  zip.file('web/runtime.js',webRuntimeSource)
  zip.file('web/icon.png',officeIcon(32),{base64:true})
  zip.file('web/icon-64.png',officeIcon(64),{base64:true})
  for(const [i,s] of p.slides.entries()){
    await checkpoint('widgets',i,p.slides.length)
    const items=layout(s,i,p).layers.filter(l=>l.type==='webview').map(webItem)
    for(const [j,item] of items.entries()){
      const file='widgets/'+String(i+1).padStart(2,'0')+'-'+(j+1)+'.json'
      zip.file(file,JSON.stringify(item,null,2))
    }
  }
  if(local)zip.file('serve.cjs',officeServer)
  const help=['映页 · PowerPoint 交互网页','',
    'slides.pptx 内含网页源码或在线网址、加载项引用与兼容封面。运行需要 PowerPoint 支持并允许内容加载项，且能访问播放器和微软 Office.js。',
    '只运行你信任的网页。请勿把密码或私有数据写进网页。打开后点“启动交互”。',
    '播放器地址为 '+config.baseUrl+'index.html','']
  if(local&&config.storeType==='Registry'){
    zip.file('start.cjs',officeStart)
    zip.file('Start-Windows.cmd',['@echo off','cd /d "%~dp0"','where node >nul 2>nul','if errorlevel 1 (',
      '  echo Please install Node.js 22 with npm, then try again.','  pause','  exit /b 1',')',
      'node start.cjs','if errorlevel 1 pause',''].join('\r\n'))
    help.push('快速启动（与手动步骤二选一）','需要桌面版 Microsoft PowerPoint、Node.js 22 和 npm，首次使用还需要联网。',
      'Windows 解压后运行 Start-Windows.cmd。Mac 在此目录打开终端，运行 node start.cjs。',
      '确认允许配置本机开发证书和注册加载项后输入 Y。保留终端窗口，等待 PowerPoint 打开文稿副本，再开始放映。',
      '点击“启动交互”才会运行网页。看到“网页封面”说明播放器还没有加载。结束后按 Ctrl+C 关闭本机服务。',
      '移除开发注册可用 npx office-addin-dev-settings unregister manifest.xml。若无其他项目使用同一开发证书，可用 npx office-addin-dev-certs uninstall 卸载证书。','','手动步骤')
  }
  if(local)help.push('本机开发预览需要 Node.js 和桌面版 PowerPoint。解压到本机，在此目录打开终端。',
    '1. 首次使用时用微软开发工具创建本机 HTTPS 证书。安装会要求信任本机开发证书。',
    '   npx office-addin-dev-certs install',
    '2. 启动本机播放器。放映期间保留这个窗口。',
    '   node serve.cjs','')
  else help.push('将 web 目录内的四个文件发布到上述 HTTPS 目录下。网页数据无需上传。','')
  if(config.storeType==='Registry')help.push('在解压目录另开一个终端，用微软开发工具侧载。目标为 Windows 桌面版 PowerPoint。',
    '   npx office-addin-dev-settings sideload manifest.xml desktop --app powerpoint --document slides.pptx',
    '如需取消本机开发注册，运行 npx office-addin-dev-settings unregister manifest.xml','')
  else help.push(config.storeType==='FileSystem'?'将 manifest.xml 放入 PowerPoint 已信任的共享加载项目录 '+config.store:'请管理员在 Microsoft 365 集中部署 manifest.xml 并分配给演示者。','安装完成后再打开 slides.pptx。','')
  help.push('如果加载项没有自动关联，可依据微软侧载指南手动安装 manifest.xml。在空白页中插入“映页 · 交互网页”，选取 widgets 中对应的 JSON 并保存文稿。文件名为页码和该页内的网页序号。',
    'Mac、网页版等客户端的侧载方式不同，需按对应平台的指南操作。','https://learn.microsoft.com/zh-cn/office/dev/add-ins/testing/test-debug-office-add-ins',
    '无法安装加载项时请使用映页导出的交互 HTML 或普通 PPTX。部分客户端会显示加载错误，不能保证自动切换到备用图。')
  zip.file('使用说明.txt',help.join('\r\n'))
  return pack()
}
