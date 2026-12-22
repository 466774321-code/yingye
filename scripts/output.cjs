// Stage sibling files until all renderers, validation and browser shutdown
// have succeeded. A failed rename also restores earlier replacements.
const fs=require('node:fs'),path=require('node:path')
async function stageOutput(dest,produce,{inputs=[]}={}){
  const file=path.resolve(dest),parent=path.dirname(file)
  fs.mkdirSync(parent,{recursive:true})
  const tmp=fs.mkdtempSync(path.join(parent,'.yingye-'))
  const part=path.join(tmp,'new'),backup=path.join(tmp,'old')
  fs.mkdirSync(part);fs.mkdirSync(backup)
  const paths=[],undo=[]
  let retained=false
  function list(dir){
    for(const d of fs.readdirSync(dir,{withFileTypes:true})){
      const source=path.join(dir,d.name)
      if(d.isDirectory()){list(source);continue}
      if(!d.isFile())throw Error('输出应为普通文件')
      const target=path.join(parent,path.relative(part,source))
      if(inputs.some(i=>path.resolve(i)===target))throw Error('输出与输入同名 '+target)
      if(fs.existsSync(target)&&!fs.lstatSync(target).isFile())throw Error('无法替换输出位置 '+target)
      paths.push({source,target})
    }
  }
  try{
    const result=await produce(path.join(part,path.basename(file)))
    list(part)
    if(!paths.some(p=>p.target===file))throw Error('缺少主要输出文件 '+file)
    for(const [i,{source,target}] of paths.entries()){
      fs.mkdirSync(path.dirname(target),{recursive:true})
      if(fs.existsSync(target)){
        const old=path.join(backup,String(i))
        fs.renameSync(target,old)
        undo.push(()=>fs.renameSync(old,target))
      }
      fs.renameSync(source,target)
      undo.push(()=>fs.unlinkSync(target))
    }
    return result
  }catch(error){
    for(const restore of undo.reverse())try{restore()}catch{retained=true}
    if(retained)throw Error(error.message+'。无法自动恢复所有副本，备份位于 '+backup)
    throw error
  }finally{
    if(!retained)fs.rmSync(tmp,{recursive:true,force:true})
  }
}
module.exports={stageOutput}
