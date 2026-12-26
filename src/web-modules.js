// Parse and link literal, relative ESM dependencies without evaluating the
// project. Let the browser retain module scope, live bindings and singletons.
import {parse} from 'acorn'

function installMap(rows){
  if(!HTMLScriptElement.supports?.('importmap')){
    document.addEventListener('DOMContentLoaded',()=>{
      const message=document.createElement('p')
      message.textContent='此网页使用本地脚本模块，请在支持导入映射的浏览器中打开交互 HTML。'
      document.body.prepend(message)
    },{once:true})
    return
  }
  const imports=Object.create(null)
  for(const [key,source] of rows){
    const file=new Blob([source],{type:'text/javascript'})
    imports[key]=URL.createObjectURL(file)
  }
  const map=document.createElement('script')
  map.type='importmap'
  map.textContent=JSON.stringify({imports})
  document.head.append(map)
  window.addEventListener('pagehide',event=>{
    if(!event.persisted)for(const url of Object.values(imports))URL.revokeObjectURL(url)
  })
}
export function moduleGraph({entry,resolve,code,dataURI}){
  const modules=new Map(),links=[]
  function fail(chain,message){
    throw Error('模块依赖 '+chain.join(' → ')+'。'+message)
  }
  function parseProgram(text,chain,type){
    try{return parse(text,{sourceType:type,ecmaVersion:'latest',allowHashBang:true})}
    catch(e){fail(chain,'请检查 JavaScript 语法。'+e.message)}
  }
  async function dependency(from,ref,chain,external=false){
    if(typeof ref!=='string'||!ref||/[?#]/.test(ref))fail(chain,'请使用不含查询参数和片段的模块路径')
    if(!external&&!/^(?:\.\.?\/|\/)/.test(ref))fail(chain,'只接受本地相对路径，无法导入 '+ref.slice(0,100))
    let path
    try{path=resolve(from,ref)?.path}catch(e){fail(chain,e.message)}
    if(!path||!/\.(?:js|mjs)$/i.test(path))fail(chain,'请选择本地 .js 或 .mjs 模块')
    if(chain.includes(path))fail([...chain,path],'存在循环引用，请拆出共享模块')
    if(chain.length>64)fail(chain,'模块依赖超过 64 层')
    links.push({from,to:path})
    if(modules.has(path))return modules.get(path).key
    if(modules.size>=256)fail(chain,'引用模块超过 256 个')
    const record={key:'yy-local-'+modules.size}
    modules.set(path,record)
    let source
    try{source=await code(path,from,/\.(?:js|mjs)$/i)}
    catch(e){fail([...chain,path],e.message)}
    record.text=await rewrite(source,path,[...chain,path])
    return record.key
  }
  async function rewrite(text,from=entry,chain=[entry],type='module'){
    const tree=parseProgram(text,chain,type)
    const work=[tree],edits=[]
    while(work.length){
      const node=work.pop()
      if(!node?.type)continue
      if(node.type==='ImportExpression')fail(chain,'暂不支持动态 import()，请改为静态 import')
      if(node.type==='MetaProperty'&&node.meta?.name==='import')fail(chain,'import.meta 只支持 new URL(本地资源, import.meta.url)')
      if(node.type==='NewExpression'&&node.callee.name==='URL'&&node.arguments.length===2){
        const [src,meta]=node.arguments
        if(meta.object?.type==='MetaProperty'&&meta.object.meta.name==='import'&&meta.property?.name==='url'){
          if(src.type!=='Literal'||typeof src.value!=='string')fail(chain,'模块资源路径必须是字符串字面量')
          let value
          try{value=await dataURI(from,src.value)}catch(e){fail(chain,e.message)}
          if(!/^data:/i.test(value))fail(chain,'资源路径必须指向本地文件')
          edits.push({start:node.start,end:node.end,value:'new URL('+JSON.stringify(value)+')'})
          continue
        }
      }
      if(node.source&&['ImportDeclaration','ExportNamedDeclaration','ExportAllDeclaration'].includes(node.type)){
        if(node.attributes?.length||node.assertions?.length)fail(chain,'暂不支持模块导入属性')
        const key=await dependency(from,node.source.value,chain)
        edits.push({start:node.source.start,end:node.source.end,value:JSON.stringify(key)})
      }
      for(const part of Object.values(node)){
        if(Array.isArray(part)){for(let i=part.length-1;i>=0;i--)if(part[i]?.type)work.push(part[i])}
        else if(part?.type)work.push(part)
      }
    }
    let result='',start=0
    for(const edit of edits.sort((a,b)=>a.start-b.start)){
      result+=text.slice(start,edit.start)+edit.value
      start=edit.end
    }
    return result+text.slice(start)
  }
  return {
    async external(path){return 'import '+JSON.stringify(await dependency(entry,path,[entry],true))},
    inline:text=>rewrite(text),
    async classic(text,from){
      if(/\bimport\s*(?:\/|\()/.test(text))await rewrite(text,from,[from],'script')
    },
    code(){
      if(!modules.size)return ''
      const rows=Array.from(modules.values(),({key,text})=>[key,text])
      return '('+installMap.toString()+')('+JSON.stringify(rows).replaceAll('<','\\u003c')+')'
    },
    info:()=>({modules:[...modules.keys()],links})
  }
}
