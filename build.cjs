const fs=require('node:fs')
const path=require('node:path')
const esbuild=require('esbuild')
const args=process.argv.slice(2)
const custom=args[0]==='--project'
if(custom&&(!args[1]||!args[2]||!/\.html$/i.test(args[2])||path.resolve(args[2])===path.resolve('映页.html'))) throw Error('用法 node build.cjs --project 工程.json 独立演示.html')
const output=custom?args[2]:'映页.html'
const starterProject=custom?JSON.parse(fs.readFileSync(args[1],'utf8')):null
const rootFile=file=>path.join(__dirname,file)
const read=file=>fs.readFileSync(rootFile(file),'utf8')
const readSource=file=>read('src/'+file)
const data=(file,type='image/jpeg')=>'data:'+type+';base64,'+fs.readFileSync(rootFile('assets/'+file),'base64')
const photos={}, credits={}
// Older projects refer to sample assets by name. A standalone project should
// carry only the samples it really uses, never override local assets.
const used=new Set()
let useModel=!custom
function references(item){
  if(!item||typeof item!=='object') return
  if(item.type==='model3d'&&!item.model) useModel=true
  if(item.type==='image') used.add(item.src)
  if(item.image) used.add(item.image)
  if(item.pictureFill)used.add(item.pictureFill)
  if(typeof item.html==='string') for(const m of item.html.matchAll(/\bdata-picture-fill\s*=\s*["']?([\w-]+)/gi))used.add(m[1])
  if(typeof item.html==='string') for(const m of item.html.matchAll(/<img\b[^>]*?\b(?:data-)?src\s*=\s*["']?([\w-]+)/gi)) used.add(m[1])
  for(const v of Object.values(item)) if(v&&typeof v==='object') references(v)
}
if(custom) references(starterProject)
const needed=key=>!custom||used.has(key)&&!Object.hasOwn(starterProject.assets||{},key)
const ids=['1464822759023-fed622ff2c3b','1470770841072-f978cf4d019e','1470252649378-9c29740c9fa8']
for(const [i,key] of ['valley','lake','dawn'].entries()){
  if(!needed(key)) continue
  photos[key]=data(i+'.jpg')
  credits[key]='图片来源 https://images.unsplash.com/photo-'+ids[i]
}
for(const i of [0,1,2,3,4,5,6,7,9,11,13]){
  if(!needed('max'+i)) continue
  photos['max'+i]=data('max'+i+'.jpg')
  credits['max'+i]='Apple Newsroom，2020 年 12 月 8 日 https://www.apple.com.cn/newsroom/2020/12/apple-introduces-airpods-max-the-magic-of-airpods-in-a-stunning-over-ear-design/'
}
const headphones=useModel?{data:fs.readFileSync(rootFile('assets/AirPods-Max.glb'),'base64'),poster:data('headphones.png','image/png')}:null
const modelXML=read('assets/model.xml')
const assets=Object.entries({photos,credits,headphones,modelXML,starterProject}).map(([key,value])=>'const '+key+'='+JSON.stringify(value).replaceAll('<','\\u003c')).join('\n')
const bundle=(file,name,define={})=>esbuild.buildSync({entryPoints:[file],absWorkingDir:__dirname,bundle:true,minify:true,write:false,globalName:name,define,legalComments:'inline'}).outputFiles[0].text
// file:// builds cannot fetch a companion worker or .wasm. Instantiate the
// embedded atlas builder on demand, off the editor's main thread.
const atlasWorker=bundle('src/atlas-worker.js','atlasWorker',{
  // The loader still resolves a filename when given bytes. A blob: URL has no base path.
  'import.meta.url':JSON.stringify('file:///atlas-worker.js'),
  ATLAS_WASM:JSON.stringify(fs.readFileSync(rootFile('node_modules/xatlas-wasm/dist/xatlas.wasm'),'base64'))
})
const modelTools=bundle('src/model-view.js','modelTools',{ATLAS_WORKER:JSON.stringify(atlasWorker)})
const embedded={'viewer-template.js':'const viewerTemplate='+JSON.stringify(readSource('viewer.html')).replaceAll('<','\\u003c'),'assets.js':assets,'model-view.js':modelTools,'svgpath.js':bundle('svgpath','SvgPath')}
embedded['web-package.js']=bundle('src/web-package.js','webPackage')
embedded['web-runtime.js']=readSource('web-runtime.js')+'\nconst webRuntimeSource=sourceLink.toString()+"\\n"+'+JSON.stringify(readSource('web-runtime.js')).replaceAll('<','\\u003c')
embedded['web-editor.js']='const pendulumSource='+JSON.stringify(readSource('pendulum.html')).replaceAll('<','\\u003c')+'\n'+readSource('web-editor.js')
embedded['office.js']=readSource('office.js')+'\nconst officePlayer='+JSON.stringify(readSource('office-player.html')).replaceAll('<','\\u003c')+
  '\nconst officeLauncher='+JSON.stringify(read('scripts/office-launch.cmd')).replaceAll('<','\\u003c')+
  '\nconst officeServer='+JSON.stringify(read('scripts/office-server.cjs')).replaceAll('<','\\u003c')+
  '\nconst officeStart='+JSON.stringify(read('scripts/office-start.cjs')).replaceAll('<','\\u003c')
if(custom) embedded['launch.js']='const launch=null'
const html=readSource('studio.html').replace('<link rel="stylesheet" href="studio.css">',()=>'<style>\n'+readSource('studio.css')+'\n</style>')
.replace(/<script src="([^"]+)"><\/script>/g,(_,file)=>{
  const source=embedded[file]??(file.startsWith('node_modules/')?read(file):readSource(file))
  if(!file.includes('node_modules')) new Function(source)
  return '<script>\n'+source.replace(/<\/script/gi,'<\\/script')+'\n</script>'
})
const licenses=['pptxgenjs/LICENSE','svgpath/LICENSE','three/LICENSE','xatlas-wasm/LICENSE','xatlas-wasm/NOTICE','jszip/LICENSE.markdown',
  'parse5/LICENSE','acorn/LICENSE','entities/LICENSE','css-tree/LICENSE','mdn-data/LICENSE','source-map-js/LICENSE','parse-srcset/LICENSE']
  .map(path=>read('node_modules/'+path)).join('\n')
fs.mkdirSync(path.dirname(output),{recursive:true})
fs.writeFileSync(output,html+'\n<!-- '+licenses.replaceAll('--','—')+' -->')
console.log(output+' 已构建，'+(Buffer.byteLength(html)/1048576).toFixed(1)+' MiB')
