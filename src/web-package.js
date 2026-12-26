// Browser-only, inert import. Never mount the source document, resolve files
// on the host filesystem or fetch a resource from a URL while packaging.
import {parse,serialize} from 'parse5'
import parseCss from 'css-tree/parser'
import walk from 'css-tree/walker'
import parseSrcset from 'parse-srcset'
import {moduleGraph} from './web-modules.js'

const MiB=1024*1024,limit=24*MiB
const media={
  png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',avif:'image/avif',
  gif:'image/gif',bmp:'image/bmp',ico:'image/x-icon',svg:'image/svg+xml',
  woff:'font/woff',woff2:'font/woff2',ttf:'font/ttf',otf:'font/otf',
  mp3:'audio/mpeg',m4a:'audio/mp4',wav:'audio/wav',ogg:'audio/ogg',oga:'audio/ogg',
  webm:'video/webm',mp4:'video/mp4',ogv:'video/ogg',vtt:'text/vtt'
}
const ext=name=>name.split('.').pop().toLowerCase()
const ignored=part=>part.startsWith('.')||['__MACOSX','node_modules'].includes(part)
const tooLarge=()=>Error('网页打包超过 24 MiB，请压缩大文件或减少重复引用。')
const sizeOf=text=>new Blob([text]).size
const slash=s=>s.replaceAll('\\','/').normalize('NFC')
function filePath(name){
  const path=slash(name).replace(/^(\.\/)+/,'')
  const parts=path.split('/')
  if(parts.some(v=>!v||v==='..'||/[:\u0000-\u001f]/.test(v)))throw Error('网页包内路径无效：'+name)
  if(!parts.some(ignored))return path
}
function resolve(from,src){
  const ref=src.trim()
  if(!ref||ref.startsWith('#')||/^data:/i.test(ref))return
  const error=msg=>Error(from+' 引用了 '+ref.slice(0,128)+'，'+msg)
  if(/^(?:[a-z][a-z\d+.-]*:|[/\\]{2})/i.test(ref))throw error('本地网页只打包本地资源。请先下载依赖或使用在线网址。')
  let path
  try{path=slash(decodeURIComponent(ref.split(/[?#]/,1)[0]))}
  catch{throw error('请检查路径中的百分号编码。')}
  const base=path.startsWith('/')?[]:from.split('/').slice(0,-1)
  for(const part of path.split('/')){
    if(!part||part==='.')continue
    if(part==='..'){
      if(!base.length)throw error('路径超出了所选文件夹。')
      base.pop()
    }else base.push(part)
  }
  return {path:base.join('/'),fragment:ref.match(/#.*$/)?.[0]||''}
}
async function indexFiles(input){
  const files=new Map()
  function add(name,read){
    const path=filePath(name)
    if(!path)return
    if(files.has(path))throw Error('网页包有重名文件：'+path)
    if(files.size>=10000)throw Error('文件过多，请只选择构建后的网页目录。')
    files.set(path,read)
  }
  if(input instanceof Blob&&(!input.name||/\.zip$/i.test(input.name))){
    if(input.size>64*MiB)throw Error('ZIP 超过 64 MiB，请只打包网页需要的文件。')
    let zip
    try{zip=await JSZip.loadAsync(input)}
    catch{throw Error('无法读取 ZIP，请选择未加密的标准 ZIP 文件。')}
    zip.forEach((name,file)=>{
      if(!file.dir)add(file.unsafeOriginalName||name,budget=>readZipBlob(file,budget,tooLarge))
    })
  }else{
    for(const file of input instanceof File?[input]:Array.from(input||[])){
      if(!(file instanceof File))throw Error('请选择网页文件夹、HTML 或 ZIP。')
      add(file.webkitRelativePath||file.name,budget=>{
        if(file.size>budget)throw tooLarge()
        return file
      })
    }
  }
  // A directory picker includes the chosen directory name. An archive may
  // likewise contain a single enclosing folder. Do not strip nested folders.
  const first=files.keys().next().value?.split('/')[0]+'/'
  if(files.size&&Array.from(files.keys()).every(k=>k.startsWith(first))){
    return new Map(Array.from(files,([path,read])=>[path.slice(first.length),read]))
  }
  return files
}

export async function open(input){
  const files=await indexFiles(input)
  const entries=Array.from(files.keys()).filter(k=>/\.html?$/i.test(k)).sort((a,b)=>
    a.split('/').length-b.split('/').length||Number(!/(^|\/)index\.html?$/i.test(a))-Number(!/(^|\/)index\.html?$/i.test(b))||a.localeCompare(b))
  if(!entries.length)throw Error('没有找到 HTML 入口，请选择含有 HTML 的网页文件夹或 ZIP。')
  return {entries,async pack(entry=entries[0]){
    if(!entries.includes(entry))throw Error('找不到入口 '+entry+'。可选入口：'+entries.slice(0,8).join('、'))
    return pack(files,entry)
  }}
}
export async function importWeb(input,{entry}={}){
  return (await open(input)).pack(entry)
}
export async function webProject(input,options){
  const {name,html}=await importWeb(input,options)
  return {name,slides:[{type:'canvas',title:name,advanceOnClick:false,
    layers:[{id:'web',type:'webview',name,html,x:0,y:0,w:1280,h:720}]}]}
}

async function pack(files,entry){
  const cache=new Map(),assets=new Map()
  let remaining=limit,expanded=0,modified=false
  // Budget repeated replacements as well as distinct input files.
  function reserve(length){
    expanded+=length
    if(expanded>limit)throw tooLarge()
  }
  async function read(path,from){
    if(cache.has(path))return cache.get(path)
    const load=files.get(path)
    if(!load)throw Error(from+' 找不到 '+path+'。请检查路径和大小写，并选择完整文件夹或 ZIP。')
    const blob=await load(remaining)
    remaining-=blob.size
    cache.set(path,blob)
    return blob
  }
  async function code(path,from,pattern){
    if(!pattern.test(path))throw Error(from+' 引用了不支持的代码文件：'+path)
    const file=await read(path,from)
    reserve(file.size)
    try{return new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}
    catch{throw Error('请将 '+path+' 另存为 UTF-8 编码。')}
  }
  async function dataURI(from,url){
    const ref=resolve(from,url)
    if(!ref)return url
    const {path,fragment}=ref
    if(!Object.hasOwn(media,ext(path)))throw Error(from+' 引用了不支持的资源类型：'+path)
    if(!assets.has(path)){
      const file=await read(path,from)
      const data=await readURL(file.slice(0,file.size,media[ext(path)]))
      assets.set(path,data)
    }
    const data=assets.get(path)
    reserve(data.length)
    return data+fragment
  }
  async function style(text,from,parents=[],context='stylesheet'){
    if(!/(url|@import|image-set|\\)/i.test(text))return text
    const ast=parseCss(text,{context,parseCustomProperty:true,positions:true})
    const parts=[]
    walk(ast,function(node){
      const kind=node.type
      if(kind==='Atrule'&&node.name.toLowerCase()==='import'){
        const target=node.prelude?.children?.first
        if(!target?.value)throw Error(from+' 的 @import 格式无效。')
        const ref=resolve(from,target.value)
        if(!ref)throw Error(from+' 的 @import 需要本地 CSS 路径。')
        const extra=text.slice(target.loc.end.offset,node.prelude.loc.end.offset).trim()
        if(/^(?:layer|supports)\b/i.test(extra))throw Error(from+' 请先合并带 layer 或 supports 的 @import。')
        parts.push({node,imported:ref.path,extra})
        return walk.skip
      }
      if(kind==='Url'||kind==='String'&&/^(?:-webkit-)?image-set$/i.test(this.function?.name)){
        parts.push({node})
      }
    })
    let last=0,css=''
    for(const {node,imported,extra} of parts){
      css+=text.slice(last,node.loc.start.offset)
      last=node.loc.end.offset
      if(imported){
        if(parents.includes(imported)||from===imported)throw Error('样式表循环引用：'+[...parents,from,imported].join(' → '))
        if(parents.length>=24)throw Error('样式表嵌套过深：'+from)
        const nested=await style(await code(imported,from,/\.css$/i),imported,[...parents,from])
        css+=extra?'@media '+extra+'{'+nested+'}':nested
      }else{
        const url=await dataURI(from,node.value)
        css+=url===node.value?text.slice(node.loc.start.offset,last):'url("'+url.replace(/["\\\n\r]/g,encodeURIComponent)+'")'
      }
    }
    return css+text.slice(last)
  }
  const html=await code(entry,entry,/\.html?$/i)
  if(!html.trim())throw Error('入口网页为空：'+entry)
  const graph=moduleGraph({entry,resolve,code,dataURI})
  const doc=parse(html),defer=[],body=doc.childNodes.find(n=>n.tagName==='html').childNodes.find(n=>n.tagName==='body')
  let title=''
  function put(node,value){
    node.childNodes=[{nodeName:'#text',value,parentNode:node}]
    modified=true
  }
  const nodes=[doc]
  while(nodes.length){
    const el=nodes.pop(),tag=el.tagName
    const children=(el.content||el).childNodes
    for(let i=(children?.length||0)-1;i>=0;i--)nodes.push(children[i])
    if(!tag)continue
    const attr=k=>el.attrs.find(a=>a.name===k)
    const get=k=>attr(k)?.value||''
    const text=()=>el.childNodes.map(n=>n.value||'').join('')
    if(tag==='title'&&!title&&el.parentNode.tagName==='head')title=text().trim()
    if(tag==='base'&&attr('href'))throw Error(entry+' 请移除 <base href> 并使用相对路径。')
    if(tag==='link'&&get('rel').toLowerCase().split(/\s+/).includes('stylesheet')){
      const ref=resolve(entry,get('href'))
      if(!ref)throw Error(entry+' 的样式表需要本地 CSS 路径。')
      const css=await style(await code(ref.path,entry,/\.css$/i),ref.path)
      el.nodeName=el.tagName='style'
      el.attrs=el.attrs.filter(a=>!['rel','href','integrity','crossorigin'].includes(a.name))
      put(el,css.replace(/<\/style/gi,'<\\/style'))
    }else if(tag==='style'){
      const css=await style(text(),entry)
      if(css!==text())put(el,css.replace(/<\/style/gi,'<\\/style'))
    }else if(tag==='link'&&get('rel').toLowerCase().split(/\s+/).includes('modulepreload')){
      // A corresponding import determines reachability and load order.
      el.attrs=el.attrs.filter(a=>a.name!=='href')
      modified=true
    }else if(tag==='script'&&get('type').trim().toLowerCase()==='importmap'){
      throw Error('请移除自定义 importmap，并使用相对路径引用本地脚本模块。')
    }else if(tag==='script'&&get('type').trim().toLowerCase()==='module'){
      const source=attr('src')?await graph.external(get('src')):await graph.inline(text())
      if(attr('src')||source!==text()){
        el.attrs=el.attrs.filter(a=>!['src','integrity','crossorigin'].includes(a.name))
        put(el,source.replace(/<\/script/gi,'<\\/script')+'\n')
      }
    }else if(tag==='script'&&attr('src')){
      const ref=resolve(entry,get('src'))
      if(!ref)throw Error(entry+' 的脚本需要本地 JS 路径。')
      const js=await code(ref.path,entry,/\.[cm]?js$/i)
      await graph.classic(js,ref.path)
      const later=attr('defer')&&!attr('async')&&get('type')!=='module'
      el.attrs=el.attrs.filter(a=>!['src','integrity','crossorigin','async','defer'].includes(a.name))
      put(el,js.replace(/<\/script/gi,'<\\/script')+'\n')
      // Inline classic scripts ignore defer. Place them after the markup in
      // document order, before DOMContentLoaded, without wrapping their scope.
      if(later){
        let root=el
        while(root.parentNode)root=root.parentNode
        if(root!==doc)continue // Never activate a script inside a <template>.
        const list=el.parentNode.childNodes
        list.splice(list.indexOf(el),1)
        el.parentNode=body
        defer.push(el)
      }
    }else if(tag==='script'&&(!get('type')||/^(text|application)\/(javascript|ecmascript)$/i.test(get('type')))){
      await graph.classic(text(),entry)
    }
    for(const a of el.attrs){
      let value=a.value
      if(a.name==='style')value=await style(value,entry,[],'declarationList')
      else if(a.name==='srcset'&&['img','source'].includes(tag)){
        const candidates=parseSrcset(value),urls=[]
        for(const c of candidates){
          const size=c.w?' '+c.w+'w':c.d!=null?' '+c.d+'x':''
          urls.push(await dataURI(entry,c.url)+size)
        }
        value=urls.join(', ')
      }else if(a.name==='src'&&['img','video','audio','track','source','input'].includes(tag)||
         a.name==='poster'&&tag==='video'||a.name==='href'&&['image','feImage','use'].includes(tag)||
         a.name==='background'&&['body','table','td','th'].includes(tag)){
        value=await dataURI(entry,value)
      }
      if(a.value!==value){a.value=value;modified=true}
    }
  }
  body.childNodes.push(...defer)
  const bootstrap=graph.code()
  if(bootstrap){
    const head=doc.childNodes.find(n=>n.tagName==='html').childNodes.find(n=>n.tagName==='head')
    const script={nodeName:'script',tagName:'script',namespaceURI:head.namespaceURI,attrs:[],parentNode:head}
    put(script,bootstrap)
    head.childNodes.unshift(script)
  }
  const output=modified?serialize(doc):html
  const bytes=sizeOf(output)
  if(bytes>limit)throw tooLarge()
  return {html:output,name:title||entry.split('/').pop().replace(/\.html?$/i,''),entry,
    resources:Array.from(cache.keys()).filter(path=>path!==entry),bytes,...graph.info()}
}
