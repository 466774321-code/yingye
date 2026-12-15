// Three independent content add-ins with a single player and a single port.
const fs=require('node:fs')
const path=require('node:path')
const JSZip=require('jszip')
const {withStudio,writeBlob}=require('./browser.cjs')
const {pendulumProject}=require('./pendulum.cjs')
const output=path.resolve(process.argv[2]||'dist/MultiWeb')
const file=name=>path.join(output,name)
const ink='#102D43',muted='#536977',teal='#09686B',bg='#F5F4EF'
function oscillator(){
  const canvas=document.querySelector('canvas'),c=canvas.getContext('2d')
  const input=document.querySelector('input'),out=document.querySelector('output')
  const pause=document.querySelector('#pause'),reset=document.querySelector('#reset')
  c.scale(2,2)
  const tau=2*Math.PI,col=getComputedStyle(document.body).getPropertyValue('--color')
  let phase=.12,play=true,last=performance.now()
  function draw(){
    const value=Number(input.value)
    out.textContent=signal.label(value)
    c.clearRect(0,0,590,350)
    c.lineWidth=1
    for(let axis=0;axis<2;axis++){
      for(let i=-10;i<=10;i++){
        c.strokeStyle=i?'#e4f8ff16':'#e4f8ff4d'
        c.beginPath()
        const d=30*i
        if(axis){c.moveTo(295.5+d,24);c.lineTo(295.5+d,326)}
        else if(Math.abs(i)<6){c.moveTo(25,175.5+d);c.lineTo(565,175.5+d)}
        c.stroke()
      }
    }
    function trace(a,b,n){
      c.beginPath()
      for(let i=0;i<=n;i++){
        const [x,y]=signal.point(a+(b-a)*i/n,value,tau)
        if(i)c.lineTo(x,y);else c.moveTo(x,y)
      }
      c.stroke()
    }
    c.strokeStyle=col;c.lineWidth=2.4;c.globalAlpha=.6;trace(0,1,900)
    c.lineWidth=4.2;c.shadowColor=col;c.shadowBlur=14;c.lineCap='round'
    for(let i=0;i<18;i++){
      c.globalAlpha=(i+1)/20
      const a=phase-.18+i*.01,b=a+.01
      if(b>0)trace(Math.max(0,a),b,20)
      if(a<0)trace(1+a,1+Math.min(b,0),20)
    }
    const [x,y]=signal.point(phase,value,tau)
    c.globalAlpha=1;c.beginPath();c.arc(x,y,7,0,tau);c.fillStyle='#fff';c.fill();c.shadowBlur=0
  }
  function animate(now){
    if(play){phase=(phase+Math.min(.04,(now-last)*.001)/5)%1;draw()}
    last=now;requestAnimationFrame(animate)
  }
  pause.onclick=()=>{play=!play;pause.textContent=play?'暂停':'继续';pause.setAttribute('aria-pressed',String(!play))}
  reset.onclick=()=>{input.value=input.defaultValue;phase=.12;draw()}
  input.oninput=draw
  draw();requestAnimationFrame(animate)
}
function panel(right){
  const title=right?'李萨如图形':'正弦波'
  const value=right?'min="0" max="180" step="5" value="30"':'min="1" max="6" step="1" value="3"'
  const signal=right?
    '{label:v=>v+"°",point:(t,v,k)=>[295+211*Math.sin(3*k*t+v*k/360),175-132*Math.sin(2*k*t)]}':
    '{label:v=>v+" Hz",point:(t,v,k)=>[25+540*t,175-105*Math.sin(k*v*t)]}'
  const html='<header><h1>'+title+'</h1><span>'+(right?'B  /  X : Y = 3 : 2':'A  /  1 s')+'</span></header>'+
    '<canvas width="1180" height="700" aria-label="'+title+'"></canvas>'+
    '<footer><div><label for="control">'+(right?'初相位':'频率')+'</label><output></output><button id="pause" aria-pressed="false">暂停</button><button id="reset">复位</button></div>'+
    '<input id="control" type="range" '+value+'></footer>'
  const css='body{--color:'+(right?'#FF9865':'#5EE3CE')+';color:#f6f4ee;background:'+(right?'#1e2336':'#0c2734')+';font:18px Arial,"Microsoft YaHei","Noto Sans CJK SC",sans-serif;overflow:hidden}'+
    '*{box-sizing:border-box}header,div{display:flex;align-items:center;gap:10px}header{padding:0 25px;height:64px;justify-content:space-between}'+
    'h1{font-size:23px;margin:0}span{font:bold 16px Arial;letter-spacing:1.5px;color:var(--color)}canvas{display:block;width:590px;height:350px}'+
    'footer{padding:7px 25px 0}label{font-weight:500}output{font:bold 26px Arial;color:var(--color);margin-right:auto}button{cursor:pointer;color:inherit;background:transparent;border:1px solid #ffffff66;border-radius:6px;font:16px system-ui;padding:6px 15px}'+
    'button:hover{background:#ffffff20}input{display:block;width:100%;height:28px;margin:13px 0;cursor:pointer;accent-color:var(--color)}'
  return {type:'webview',id:right?'phase':'frequency',name:title,x:right?650:40,y:103,w:590,h:520,
    html,css,javascript:'const signal='+signal+';\n('+oscillator.toString()+')()'}
}
async function pair(page){
  const layers=[]
  const add=props=>layers.push({id:'pair'+(layers.length+1),...props})
  const text=(text,x,y,w,h,size,color,bold=false,extra={})=>add({type:'text',x,y,w,h,text,size,color,bold,
    wrap:false,leading:size*1.2,valign:'middle',font:'Microsoft YaHei',...extra})
  add({type:'path',x:40,y:32,w:46,h:41,d:'M0 21 Q5 21 10 7 T22 20 T34 34 T46 20',viewW:46,viewH:41,fillOpacity:0,stroke:{width:3.3,color:ink}})
  add({type:'ellipse',x:72,y:56,w:13,h:13,color:'#F87735'})
  text('振动实验室',105,21,264,60,39,ink,true)
  text('WAVE LAB',370,30,230,47,17,teal,true,{font:'Arial',spacing:2})
  text('分别启动两幅图，试试只暂停其中一幅。',604,29,636,48,20,muted,false,{align:'right'})
  for(const item of [panel(false),panel(true)]){
    const tab=await page.context().browser().newPage({viewport:{width:item.w,height:item.h},deviceScaleFactor:1.5})
    await tab.addInitScript(()=>window.requestAnimationFrame=()=>0)
    await tab.goto('about:blank')
    await tab.setContent('<!doctype html><style>body{margin:0}'+item.css+'</style>'+item.html+'<script>'+item.javascript+'</script>')
    await tab.waitForSelector('output:not(:empty)',{timeout:3000})
    item.poster='data:image/png;base64,'+(await tab.screenshot()).toString('base64')
    await tab.close()
    add(item)
  }
  add({type:'rect',x:40,y:649,w:1200,h:1,color:'#C5D0CE'})
  text('对照',40,661,65,38,18,teal,true)
  text('把左侧的频率调到 6 Hz，右侧的初相位应保持 30°。',108,661,848,38,18,ink)
  text('下一页  /  单摆实验室  →',955,661,285,38,16,muted,false,{align:'right'})
  return {type:'canvas',id:'pair',bg,title:'两组独立的振动实验',layers,advanceOnClick:false,
    notes:'分别点击两处“启动交互”。左侧显示一秒内的正弦波形，右侧横、纵频率比为 3∶2。两幅图的光点都以五秒描完一轮作为慢速演示。可分别暂停、复位或拖动滑块。按右方向键进入单摆实验。'}
}
async function run(){
  fs.mkdirSync(file('Minimal'),{recursive:true})
  await withStudio(async page=>{
    const {project}=await pendulumProject(page)
    project.name='振动与单摆'
    project.slides.unshift(await pair(page))
    await page.evaluate(p=>Yingye.preview(p),project)
    const review=await page.evaluate(()=>Yingye.review())
    if(review.errors.length)throw Error(review.errors.join('\n'))
    console.log('页面检查',review.pages.map(p=>[p.warnings,p.problems]))
    fs.writeFileSync(file('MultiWeb.json'),JSON.stringify(project,null,2))
    await writeBlob(page,file('MultiWeb.png'),()=>Yingye.renderSlide(undefined,0,{width:1280}))
    await writeBlob(page,file('MultiWeb.zip'),async()=>{
      const blob=await Yingye.exportOfficeBundle()
      return new Promise((resolve,reject)=>{
        const f=new FileReader()
        f.onload=()=>resolve(f.result);f.onerror=reject
        f.readAsDataURL(blob)
      })
    })
  })
  const kit=await JSZip.loadAsync(fs.readFileSync(file('MultiWeb.zip')))
  for(const name of ['slides.pptx','Start-Windows.cmd']){
    fs.writeFileSync(file('Minimal/'+name),await kit.file(name).async('nodebuffer'))
  }
  console.log('已生成',file('Minimal'))
}
run().catch(e=>{console.error(e);process.exitCode=1})
