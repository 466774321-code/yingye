const fs=require('node:fs')
const path=require('node:path')
const JSZip=require('jszip')
const root=path.resolve(__dirname,'..')
const out=path.resolve(process.argv[2]||'.build/release')

async function release(){
  fs.mkdirSync(out,{recursive:true})
  const archive=new JSZip()
  const files=[
    'LICENSE','README.md','docs/guide.md','docs/upgrade-plan.md','docs/engine-status.md','docs/performance-baseline.json','docs/showcase.jpg','build.cjs','package.json','package-lock.json',
    '.gitignore','.gitattributes','tests/studio.cjs','tests/bake.cjs','tests/webview.cjs','tests/web-package.cjs','tests/statistics.cjs','tests/interactions.cjs',
    'tests/delivery.cjs',
    'tests/replay.cjs',
    'tests/capture.cjs',
    'tests/revision.cjs',
    'tests/modules.cjs',
    'tests/startup.cjs',
    'tests/recording.cjs',
    'tests/web-layout.cjs',
    'tests/roundtrip.cjs',
    'tests/design.cjs',
    'tests/bindings.cjs',
    'tests/states.cjs',
    'tests/motion.cjs',
    'tests/performance.cjs',
    'tests/page-records.cjs',
    'tests/layout-repair.cjs',
    'tests/flow.cjs',
    'tests/clip.mp4','tests/openxml/Program.cs','tests/openxml/Validate.csproj'
  ]
  const folders={src:/\.(js|html|css)$/,scripts:/\.(cjs|cmd|ps1)$/,assets:/\.(jpg|png|glb|xml)$/}
  for(const [folder,pattern] of Object.entries(folders)){
    for(const item of fs.readdirSync(path.join(root,folder),{withFileTypes:true})){
      if(item.isFile()&&!/^[.~]/.test(item.name)&&pattern.test(item.name))files.push(folder+'/'+item.name)
    }
  }
  // Package only the public examples linked from the README, never local drafts.
  const index=fs.readFileSync(path.join(root,'README.md'),'utf8')
  const examples=new Set(Array.from(index.matchAll(/\]\((examples\/[\w.-]+\.pptx)\)/g),m=>m[1]))
  files.push(...examples)
  for(const file of files.sort()){
    const data=fs.readFileSync(path.join(root,file))
    archive.file('Yingye/'+file,data,{createFolders:false,date:new Date('2000-01-01T00:00:00Z'),
      compression:/\.(pptx|jpg|mp4|png)$/.test(file)?'STORE':'DEFLATE'})
  }
  fs.copyFileSync(path.join(root,'映页.html'),path.join(out,'Yingye.html'))
  fs.writeFileSync(path.join(out,'Yingye-source.zip'),await archive.generateAsync({type:'nodebuffer'}))
  console.log('已打包 '+examples.size+' 份成稿、源码、文档和离线编辑器，输出到 '+out)
}
release().catch(e=>{console.error(e);process.exitCode=1})
