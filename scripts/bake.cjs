// Use exactly the same offline renderer as the editor. Publish files only
// after the baked GLB has been reopened to render its compatibility poster.
const fs=require('node:fs'),path=require('node:path')
const {withStudio}=require('./browser.cjs')
const {stageOutput}=require('./output.cjs')

async function main(){
  const files=[],options={}
  let project=false
  for(const arg of process.argv.slice(2)){
    if(arg==='--project')project=true
    else if(/^--(lighting|size|strength|posterSize)=[^=]+$/.test(arg)){
      const [name,value]=arg.slice(2).split('=')
      options[name]=name==='lighting'?value:Number(value)
    }else if(arg.startsWith('-'))throw Error('未知选项 '+arg)
    else files.push(path.resolve(arg))
  }
  if(files.length!==2||!files.every(v=>/\.glb$/i.test(v)))
    throw Error('用法 npm run bake -- 原模型.glb 新模型.glb [--lighting=studio|orbit|rim] [--size=2048] [--strength=0.8] [--posterSize=900] [--project]')
  const [input,output]=files
  if(input===output||fs.existsSync(output)&&fs.realpathSync(output)===fs.realpathSync(input))
    throw Error('请给烘焙后的 GLB 另取文件名')
  const name=path.parse(output).name
  const report=await stageOutput(output,dest=>withStudio(async page=>{
    await page.evaluate(()=>{
      const f=document.createElement('input')
      f.id='bakeFile';f.type='file';f.hidden=true;document.body.append(f)
    })
    await page.locator('#bakeFile').setInputFiles(input)
    const data=await page.evaluate(async({options,name,project})=>{
      const model=await Yingye.bakeModel(document.getElementById('bakeFile').files[0],options)
      const {original,...bake}=model.bake
      const p=project?{name,slides:[{type:'canvas',bg:options.lighting==='studio'||!options.lighting?'#F3F4F8':'#0A0B10',
        layers:[{type:'model3d',name,x:280,y:0,w:720,h:720,model}]}]}:null
      return {bake,glb:project?null:model.data,project:p&&Yingye.prepareProject(p)}
    },{options,name,project})
    const glb=data.glb??data.project.slides[0].layers[0].model.data
    fs.writeFileSync(dest,glb,'base64')
    if(project)fs.writeFileSync(dest.replace(/\.glb$/i,'.json'),JSON.stringify(data.project)+'\n')
    return data.bake
  }),{inputs:[input]})
  console.log(JSON.stringify({output,...report,...(project?{project:output.replace(/\.glb$/i,'.json')}:{})},null,2))
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
