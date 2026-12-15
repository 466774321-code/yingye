// Rebuild a one-slide, real HTML-in-PowerPoint experiment. Only this bundled,
// trusted page is run to make the preview. Imported projects stay inert.
const fs=require('node:fs')
const path=require('node:path')
const JSZip=require('jszip')
const {withStudio,writeBlob}=require('./browser.cjs')
const {pathToFileURL}=require('node:url')
const output=path.resolve(process.argv[2]||'dist/Pendulum')
const source=path.resolve(__dirname,'../src/pendulum.html')
const lab=fs.readFileSync(source,'utf8')
const file=name=>path.join(output,name)
const folder=file('Minimal')
const ink='#102D43',muted='#536977',teal='#09686B',bg='#F5F4EF'
function experiment(poster){
  const layers=[]
  const add=props=>layers.push({id:'lab'+(layers.length+1),...props})
  const text=(text,x,y,w,h,size,color,bold=false,extra={})=>add({type:'text',x,y,w,h,text,size,color,bold,
    wrap:false,leading:size*1.2,valign:'middle',font:'Microsoft YaHei',...extra})
  add({type:'path',name:'单摆标记',x:40,y:32,w:46,h:41,d:'M3 0 H43 M23 0 L38 31 M2 20 Q18 44 42 28',viewW:46,viewH:41,
    fillOpacity:0,stroke:{width:2.6,color:ink}})
  add({type:'ellipse',name:'摆球',x:70,y:56,w:16,h:16,color:'#F87735'})
  text('单摆实验室',105,21,270,60,39,ink,true)
  text('PENDULUM LAB',370,30,280,47,17,teal,true,{font:'Arial',spacing:2})
  text('拖动摆球，松手释放。试试把地球换成月球。',628,29,612,48,20,muted,false,{align:'right'})
  add({type:'webview',id:'pendulum',x:40,y:103,w:1200,h:520,name:'单摆实时模拟',
    html:lab.match(/<body>([\s\S]*?)<script>/)[1].trim(),
    css:lab.match(/<style>([\s\S]*?)<\/style>/)[1].trim(),
    javascript:lab.match(/<script>([\s\S]*?)<\/script>/)[1].trim(),
    poster,alt:'改变摆长、重力加速度和释放角，实时比较模拟周期与小角近似。'})
  add({type:'rect',x:40,y:649,w:1200,h:1,color:'#C5D0CE'})
  text('观察',40,661,65,38,18,teal,true)
  text('从同一侧的最高点出发，再回到这个最高点，才算完成一个周期。',108,661,856,38,18,ink)
  text('理想单摆  /  忽略阻力',955,661,285,38,16,muted,false,{align:'right'})
  return {name:'单摆实验室',slides:[{type:'canvas',id:'experiment',bg,title:'摆长和重力如何影响周期？',layers,advanceOnClick:false,
    notes:['点网页内的“启动交互”，拖动橙色摆球，松手后数一轮往返。时间图上亮线是已经发生的运动，细线是之后的预测。',
      '复位后摆长 1.00 m，重力加速度 9.81 m/s²，释放角 30°。改为月球的 1.62 m/s²，理论周期从约 2.041 s 变为 5.022 s。',
      '摆长缩短为 0.25 m，保持重力和释放角不变，周期减半。把释放角调到 75°，比较小角近似和实际周期。',
      '方程 θ″ = −(g/L) sin θ。固定步长 1/240 s，四阶 Runge–Kutta 法积分。独立使用算术几何平均值计算理论周期。改变参数会从释放点重新开始。',
      '参考 https://www.acs.psu.edu/drussell/Demos/Pendulum/Pendulum.html',
      'https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html'].join('\n')}]}
}
async function pendulumProject(page){
  const tab=await page.context().browser().newPage({viewport:{width:1200,height:520},deviceScaleFactor:1.5})
  await tab.addInitScript(()=>{window.requestAnimationFrame=()=>0})
  await tab.goto(pathToFileURL(source).href)
  await tab.evaluate(()=>{while(t<period*1.06)advance();paint()})
  const poster='data:image/png;base64,'+(await tab.screenshot()).toString('base64')
  await tab.evaluate(()=>{
    const badge=document.createElement('div')
    badge.style.cssText='position:fixed;inset:0;display:grid;place-items:center;background:#08152948'
    const info=document.createElement('div')
    info.style.cssText='font:500 17px/1.75 system-ui;color:#d4e6ed;background:#0e293df7;border:1px solid #91bac5;text-align:center;padding:23px 40px;border-radius:12px;box-shadow:0 12px 34px #0b1d3740'
    info.innerHTML='<b style="display:block;font-size:23px;color:white;margin-bottom:6px">网页封面 · 尚未启动</b>请使用包内启动程序加载映页播放器<br>看到“启动交互”后即可操作'
    badge.append(info);document.body.append(badge)
  })
  const marked='data:image/png;base64,'+(await tab.screenshot()).toString('base64')
  await tab.close()
  return {project:experiment(poster),marked}
}
async function demo(){
  fs.mkdirSync(folder,{recursive:true})
  await withStudio(async page=>{
    const {project,marked}=await pendulumProject(page)
    fs.writeFileSync(file('Pendulum.json'),JSON.stringify(project,null,2))
    fs.writeFileSync(file('Pendulum-Lab.html'),lab)
    await page.evaluate(p=>Yingye.preview(p),project)
    const result=await page.evaluate(()=>Yingye.review())
    if(result.errors.length)throw Error(result.errors.join('\n'))
    console.log('检查',result.pages[0].warnings,result.pages[0].problems)
    await writeBlob(page,file('Pendulum.png'),()=>Yingye.renderSlide(undefined,0,{width:1600}))
    for(const [name,method] of [['Pendulum.html','exportInteractive'],['Pendulum-PowerPoint.zip','exportOfficeBundle']]){
      await writeBlob(page,file(name),async({method,marked})=>{
        const p=Yingye.getProject()
        if(method==='exportOfficeBundle')p.slides[0].layers.find(l=>l.type==='webview').poster=marked
        const blob=await Yingye[method](p)
        return new Promise((resolve,reject)=>{
          const f=new FileReader()
          f.onload=()=>resolve(f.result);f.onerror=reject
          f.readAsDataURL(blob)
        })
      },{method,marked:method==='exportOfficeBundle'?marked:undefined})
    }
  })
  const kit=await JSZip.loadAsync(fs.readFileSync(file('Pendulum-PowerPoint.zip')))
  for(const part of Object.values(kit.files)){
    if(part.dir)continue
    const dest=path.join(folder,part.name)
    fs.mkdirSync(path.dirname(dest),{recursive:true})
    fs.writeFileSync(dest,await part.async('nodebuffer'))
  }
  console.log('已生成',output)
}
module.exports={pendulumProject}
if(require.main===module)demo().catch(e=>{console.error(e);process.exitCode=1})
