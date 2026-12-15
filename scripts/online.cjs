// A hosted, opt-in PhET lab beside a self-contained period calculator.
// Export never fetches, snapshots or redistributes the remote simulation.
const fs=require('node:fs')
const path=require('node:path')
const JSZip=require('jszip')
const {withStudio,writeBlob}=require('./browser.cjs')
const output=path.resolve(process.argv[2]||'dist/Online')
const file=name=>path.join(output,name)
const url='https://phet.colorado.edu/sims/html/pendulum-lab/latest/pendulum-lab_all.html?locale=zh_CN'
const local={
  type:'webview',id:'period',name:'单摆周期计算器',x:876,y:108,w:364,h:524,
  html:'<header>理论周期 <small>小角近似</small></header><div id="result"><output id="time"></output> s</div>'+
    '<p>T ≈ 2π √(L / g)</p><hr><label for="length">摆长 <output id="lengthVal"></output></label><input id="length" type="range" min="0.1" max="1" value="0.7" step="0.01">'+
    '<label>重力加速度 <output id="gravity"></output></label><nav><button id="earth">地球</button><button id="moon">月球</button></nav>'+
    '<footer>10 次往返约需 <output id="ten"></output></footer>',
  css:'*{box-sizing:border-box}body{padding:27px 26px;background:#103146;color:white;font:18px Arial,"Microsoft YaHei","Noto Sans CJK SC",sans-serif;font-variant-numeric:tabular-nums}header,label,footer{display:flex;align-items:center;justify-content:space-between}header{font-size:22px;font-weight:bold}small{font:15px Arial,"Noto Sans CJK SC",sans-serif;color:#aacabf}#result{font-size:35px;margin:12px 0 0;color:#70e2c6}#time{font-size:86px;letter-spacing:-5px;font-weight:700}p{font:italic 24px Georgia,serif;margin:4px 0 22px;color:#c3dbdf}hr{border:none;border-top:1px solid #446173;margin:0 0 18px}label output{font:bold 20px Arial}input{width:100%;margin:13px 0 26px;accent-color:#71e5c8;height:21px;cursor:pointer}nav{margin:15px 0 16px;display:flex;gap:10px}button{flex:1;font:18px Arial,"Noto Sans CJK SC",sans-serif;color:white;border:1px solid #769196;cursor:pointer;background:transparent;border-radius:6px;height:44px}button[aria-pressed=true]{background:#77dfc7;color:#0a2938;border-color:transparent;font-weight:bold}footer{border-top:1px solid #446173;padding-top:18px;color:#dce8e8;font-size:16px}footer output{font:bold 21px Arial;color:#ffae6b}',
  javascript:'const e=id=>document.getElementById(id);let g=9.81;function update(){const L=Number(e("length").value),T=2*Math.PI*Math.sqrt(L/g);e("time").textContent=T.toFixed(3);e("ten").textContent=(10*T).toFixed(2)+" s";e("lengthVal").textContent=L.toFixed(2)+" m";e("gravity").textContent=g.toFixed(2)+" m/s²";e("earth").setAttribute("aria-pressed",g===9.81);e("moon").setAttribute("aria-pressed",g===1.62)}e("earth").onclick=()=>{g=9.81;update()};e("moon").onclick=()=>{g=1.62;update()};e("length").oninput=update;update()'
}
function cover(){
  const c=document.createElement('canvas')
  c.width=1624;c.height=1048
  const g=c.getContext('2d')
  g.scale(2,2)
  g.fillStyle='#DFECE6';g.fillRect(0,0,812,524)
  for(let x=22;x<810;x+=24)for(let y=22;y<519;y+=24){g.fillStyle='#6b918c48';g.fillRect(x,y,1.6,1.6)}
  const x=482,y=79,r=300
  function pos(a,d=r){return [x+Math.sin(a)*d,y+Math.cos(a)*d]}
  function line(a,b,w,color){
    g.beginPath();g.moveTo(...a);g.lineTo(...b);g.strokeStyle=color;g.lineWidth=w;g.stroke()
  }
  g.beginPath();g.arc(x,y,r,Math.PI/2-.99,Math.PI/2+.99);g.lineWidth=1.8;g.strokeStyle='#70a299';g.stroke()
  for(let i=-12;i<=12;i++)line(pos(.08*i,r+8),pos(.08*i,r+(i%4===0?21:13)),1.5,'#82a6a0')
  line([x-58,y],[x+58,y],5,'#123447')
  for(const [angle,opacity] of [[-.84,.11],[-.55,.14],[-.25,.22],[.08,.25],[.4,.39],[.66,.62],[.84,1]]){
    g.globalAlpha=opacity
    const [a,b]=pos(angle)
    line([x,y],[a,b],2.5,'#123447')
    const grad=g.createRadialGradient(a-10,b-13,1,a-2,b-4,36)
    if(angle===.84){grad.addColorStop(0,'#ffdfaa');grad.addColorStop(.45,'#ff9445');grad.addColorStop(1,'#c84722')}
    else{grad.addColorStop(0,'#aeebd2');grad.addColorStop(1,'#137972')}
    g.beginPath();g.arc(a,b,29,0,Math.PI*2);g.fillStyle=grad;g.fill()
  }
  g.fillStyle='#123447';g.beginPath();g.arc(x,y,8,0,Math.PI*2);g.fill()
  g.font='bold 18px Arial';g.fillStyle='#12675E';g.fillText('PhET   /   ONLINE',36,60)
  g.font='bold 42px Arial,"Noto Sans CJK SC",sans-serif';g.fillStyle='#123447';g.fillText('钟摆实验',33,120)
  g.font='19px Arial,"Noto Sans CJK SC",sans-serif';g.fillText('联网后载入中文实验',36,163)
  g.font='17px Arial,"Noto Sans CJK SC",sans-serif';g.fillText('在线网页封面    /    phet.colorado.edu',36,484)
  return c.toDataURL()
}
function slide(offline,online){
  const ink='#102D43',muted='#536977',teal='#09686B',layers=[]
  const add=(props)=>layers.push({id:'caption'+layers.length,...props})
  const text=(text,x,y,w,h,size,color,bold=false,extra={})=>add({type:'text',x,y,w,h,text,size,color,bold,wrap:false,
    leading:size*1.2,valign:'middle',font:'Microsoft YaHei',...extra})
  add({type:'path',name:'单摆标记',x:40,y:32,w:46,h:41,d:'M3 0 H43 M23 0 L38 31 M2 20 Q18 44 42 28',viewW:46,viewH:41,fillOpacity:0,stroke:{width:2.6,color:ink}})
  add({type:'ellipse',x:70,y:56,w:16,h:16,color:'#F87735'})
  text('摆一次需要多久？',104,20,466,63,39,ink,true)
  text('在线测量',618,28,123,46,19,teal,true,{align:'right'})
  text('PhET  钟摆实验',757,28,180,46,19,muted)
  text('本地验算',980,28,106,46,19,teal,true,{align:'right'})
  text('映页计算器',1103,28,137,46,19,muted)
  add({type:'webview',id:'online',name:'PhET 中文钟摆实验',x:40,y:108,w:812,h:524,url,poster:online,alt:'美国科罗拉多大学博尔德分校 PhET 互动仿真，钟摆实验。'})
  add({...local,poster:offline})
  text('试一试',40,651,88,46,18,teal,true)
  text('左侧选“入门”，小角度释放摆球。两边设成相同摆长，比较 10 次往返的用时。',133,651,1048,46,18,ink)
  return {name:'单摆的周期',slides:[{type:'canvas',id:'lab',bg:'#F6F5F0',title:'单摆的周期',advanceOnClick:false,layers,
    notes:['左侧点载入网页，进入 PhET 的中文钟摆实验，选择入门。右侧点启动交互。两个区域分别设置，互不读取数据。',
      '取摆长 0.70 米，选择地球，释放角不超过 10°，摩擦调到最小。用左侧秒表测 10 个周期，与右侧近似值比较。试试只改变质量，再改变摆长。',
      '左侧来源为 PhET Interactive Simulations, University of Colorado Boulder。需要联网并允许网页嵌入。',url,
      '右侧代码随文稿保存，按小角近似计算理论周期。地球取 9.81 m/s²，月球取 1.62 m/s²。'].join('\n')}]}
}
async function run(){
  fs.mkdirSync(file('Minimal'),{recursive:true})
  await withStudio(async page=>{
    const tab=await page.context().browser().newPage({viewport:{width:local.w,height:local.h},deviceScaleFactor:2})
    await tab.setContent('<!doctype html><style>body{margin:0}'+local.css+'</style>'+local.html+'<script>'+local.javascript+'</script>')
    const image='data:image/png;base64,'+(await tab.screenshot()).toString('base64')
    await tab.close()
    const p=slide(image,await page.evaluate(cover))
    fs.writeFileSync(file('Online.json'),JSON.stringify(p,null,2))
    await page.evaluate(p=>Yingye.preview(p),p)
    const r=await page.evaluate(()=>Yingye.review())
    if(r.errors.length)throw Error(r.errors.join('\n'))
    console.log(r.pages[0].warnings,r.pages[0].problems)
    await writeBlob(page,file('Online.png'),()=>Yingye.renderSlide(undefined,0,{width:1280}))
    for(const [name,fn] of [['Online.zip','exportOfficeBundle'],['Online.html','exportInteractive']]){
      await writeBlob(page,file(name),async method=>{
        const blob=await Yingye[method]()
        return new Promise((resolve,reject)=>{
          const f=new FileReader()
          f.onload=()=>resolve(f.result);f.onerror=reject;f.readAsDataURL(blob)
        })
      },fn)
    }
  })
  const kit=await JSZip.loadAsync(fs.readFileSync(file('Online.zip')))
  for(const name of ['slides.pptx','Start-Windows.cmd'])fs.writeFileSync(file('Minimal/'+name),await kit.file(name).async('nodebuffer'))
  console.log(file('Minimal'))
}
run().catch(e=>{console.error(e);process.exitCode=1})
