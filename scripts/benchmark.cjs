// Measure the same source scenes and actual OOXML checks on every run.
// Browser heap peaks are sampled. These are not process RSS or GPU usage.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {withStudio,writeBlob}=require('./browser.cjs')
const {stageOutput}=require('./output.cjs')

function fixture(count,video){
  const slides=[]
  const text=(id,x,y,w,h,size,value,props={})=>({type:'text',id,x,y,w,h,font:'Arial',size,text:value,color:'#101A39',...props})
  const curve=Array.from({length:72},(_,i)=>' L '+(i+1)*5+' '+Math.round(54+40*Math.sin(i*.26))).join('')
  for(let i=0;i<count;i++){
    const id='p'+(i+1),num=String(i+1).padStart(3,'0')
    const layers=[
      text('title',52,36,900,66,44,'Projection / '+num+'   三项指标',{bold:true}),
      text('next',1060,48,170,42,21,'Next  →',{jump:'p'+((i+1)%count+1),align:'right'})
    ]
    const kind=i%5
    if(kind===0||kind===1){
      for(let row=0;row<10;row++)for(let col=0;col<2;col++)layers.push(
        text('copy-'+row+'-'+col,52+col*600,118+row*53,570,44,17,
          '序列 '+(row+1)+'    A single editable line.  Updated 24.5%  /  0.0001'))
    }else if(kind===2){
      for(let n=0;n<12;n++)layers.push({id:'path-'+n,type:'path',x:55+n%3*397,y:131+Math.floor(n/3)*133,
        w:352,h:103,viewW:360,viewH:110,d:'M 0 54'+curve+' L 360 108 L 0 108 Z',color:n%2?'#CDE3FF':'#97EDDF',
        stroke:{width:1.25,color:'#2D538A'},animation:{type:'fade',trigger:'with',duration:300,delay:12}})
    }else if(kind===3){
      const data=Array.from({length:16},(_,n)=>['S'+n,n/18,n===7?null:(16-n)/20])
      layers.push({id:'line',type:'chart',chartType:'line',x:44,y:130,w:715,h:470,data,series:['East','West'],percent:true,decimals:1,size:14},
        {id:'grid',type:'table',x:797,y:134,w:400,h:450,rows:[['ID','East','West'],...data.map(r=>r.map(v=>v??'—'))],size:14,padding:3})
    }else{
      for(const [n,x] of [50,658].entries())layers.push({type:'webview',id:'widget-'+n,x,y:126,w:565,h:214,
        name:'Local '+n,html:'<button>0</button>',javascript:'const b=document.querySelector("button");b.onclick=()=>b.textContent=Number(b.textContent)+1'})
      layers.push({type:'media',id:'media',x:50,y:370,w:480,h:270,src:video,poster:'__poster__'},
        text('notes',650,395,520,210,25,'Video and two local widgets\nPPTX uses still previews for web content.'))
    }
    slides.push({type:'canvas',id,bg:'#F7F9FC',notes:'Frame '+num,title:'Frame '+num,layers})
  }
  return {name:'Yingye / '+count,slides,master:[text('footer',54,668,650,32,15,'Y I N G Y E   /   REPRODUCIBLE SOURCE')]}
}
function stats(values){
  const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b)
  if(!sorted.length)return null
  const i=Math.floor(sorted.length/2)
  return {median:sorted.length%2?sorted[i]:(sorted[i-1]+sorted[i])/2,max:sorted.at(-1)}
}
const round=v=>Math.round(v*100)/100
const metrics=['exportMs','verifyMs','bytes','peakJS','retainedJS']
async function setup(page,size,clip){
  return page.evaluate(async p=>{
    const c=document.createElement('canvas')
    c.width=128;c.height=72
    const ctx=c.getContext('2d')
    ctx.fillStyle='#142062';ctx.fillRect(0,0,128,72);ctx.fillStyle='#38D6C7';ctx.fillRect(10,10,55,32)
    const poster=c.toDataURL()
    for(const s of p.slides)for(const l of s.layers)if(l.poster==='__poster__')l.poster=poster
    const plan=Yingye.planExport(p)
    if(!plan.canExport||plan.summary.editableText!==plan.summary.text)throw Error('预检或原生文字要求未通过')
    window.bench={p,plan}
    return {source:await Yingye.revision(p),objects:plan.summary.objects,texts:plan.summary.text,webviews:plan.summary.webviews}
  },fixture(size,clip))
}
async function measure(page,cdp,keep){
  const heap=async()=>{
    const {metrics}=await cdp.send('Performance.getMetrics')
    return metrics.find(m=>m.name==='JSHeapUsedSize')?.value??null
  }
  const collect=async()=>{await cdp.send('HeapProfiler.collectGarbage');return heap()}
  const before=await collect()
  let peakJS=before,pending
  const timer=setInterval(()=>{
    if(!pending)pending=heap().then(n=>{if(n!=null)peakJS=Math.max(peakJS||0,n)}).finally(()=>pending=null)
  },25)
  let result
  try{
    result=await page.evaluate(async keep=>{
      const {p,plan}=window.bench
      const start=performance.now(),blob=await Yingye.exportPptx(p,{signal:new AbortController().signal})
      const end=performance.now(),report=await Yingye.verifyExport(blob,{plan}),finish=performance.now()
      if(!report.ok)throw Error(report.errors.slice(0,5).join('\n'))
      if(keep)window.bench.blob=blob
      return {exportMs:Math.round(end-start),verifyMs:Math.round(finish-end),bytes:blob.size}
    },keep)
  }finally{clearInterval(timer);await pending}
  const after=await collect()
  return {...result,peakJS,retainedJS:after==null||before==null?null:after-before}
}
async function abortProbe(page,cdp){
  async function collect(){
    await cdp.send('HeapProfiler.collectGarbage')
    return (await cdp.send('Performance.getMetrics')).metrics.find(m=>m.name==='JSHeapUsedSize')?.value
  }
  const before=await collect()
  const result=await page.evaluate(async()=>{
    if(!Yingye.capabilities().cancelPptx)return {status:'NOT_AVAILABLE'}
    const controller=new AbortController(),{p}=window.bench
    const source=await Yingye.revision(p)
    let completed=0
    try{
      await Yingye.exportPptx(p,{signal:controller.signal,progress:(n,total)=>{
        completed=n
        if(n>=Math.ceil(total/2))controller.abort()
      }})
    }catch(e){
      if(e.name==='AbortError'&&await Yingye.revision(p)===source)return {status:'ABORTED',completed}
      throw e
    }
    throw Error('取消后仍返回了文件')
  })
  const after=await collect()
  if(result.status==='ABORTED')result.retainedJS=before==null||after==null?null:after-before
  return result
}
async function localEditProbe(page){
  return page.evaluate(async()=>{
    const p=window.bench.p
    Yingye.preview(p)
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
    const base=layout
    let calls=0
    const measurements=[]
    try{
      layout=function(...args){calls++;return base(...args)}
      for(let i=0;i<7;i++){
        const start=performance.now()
        slideNow().layers[0].text='Edit '+i
        draw(false)
        measurements.push(Math.round(100*(performance.now()-start))/100)
        await new Promise(r=>requestAnimationFrame(r))
      }
    }finally{layout=base}
    return {pages:p.slides.length,calls,syncMs:measurements}
  })
}
function compare(before,current){
  if(!before)return
  const comparisons=[]
  const same=before.version===current.version&&['platform','arch','browser','cpu','node','font'].every(k=>before.environment[k]===current.environment[k])
  for(const item of current.sizes){
    const prior=before.sizes?.find(s=>s.pages===item.pages&&s.source===item.source)
    for(const [metric,aggregate] of [['exportMs','median'],['verifyMs','median'],['peakJS','max'],['bytes','median']]){
      const a=prior?.stats?.[metric]?.[aggregate],b=item.stats[metric]?.[aggregate]
      const enough=same&&before.runs>=5&&current.runs>=5&&a>0&&Number.isFinite(b)
      const change=enough?round(100*(b-a)/a):null
      comparisons.push({pages:item.pages,metric,aggregate,changePct:change,status:!enough?'NOT_COMPARABLE':change>15?'REVIEW':'OK'})
    }
  }
  return comparisons
}

async function main(){
  const flags={}
  for(const arg of process.argv.slice(2)){
    if(arg==='--samples')flags.samples=true
    else if(/^--(runs|sizes|out|baseline|studio)=.+$/.test(arg))flags[arg.slice(2,arg.indexOf('='))]=arg.slice(arg.indexOf('=')+1)
    else throw Error('未知参数 '+arg)
  }
  const runs=Number(flags.runs??5),sizes=(flags.sizes||'10,50,150').split(',').map(Number)
  if(!Number.isInteger(runs)||runs<1||runs>20||sizes.some(s=>!Number.isInteger(s)||s<2||s>300)||new Set(sizes).size!==sizes.length)throw Error('请选择 1 到 20 轮，每档 2 到 300 页，页数不能重复')
  const previous=flags.baseline?JSON.parse(fs.readFileSync(flags.baseline,'utf8')):null
  const clip='data:video/mp4;base64,'+fs.readFileSync(path.join(__dirname,'../tests/clip.mp4'),'base64')
  const out=path.resolve(flags.out||'.build/quality/benchmark.json')
  if(!/\.json$/i.test(out))throw Error('报告请用 .json 文件')
  const data={version:1,runs,environment:{platform:process.platform,arch:process.arch,cpu:os.cpus()[0]?.model,node:process.version},
    heap:'Chromium JSHeapUsedSize, sampled every 25 ms during export and verification. Excludes GPU and native memory.',
    host:'HOST_NOT_RUN',coldLoads:[],sizes:[]}
  await stageOutput(out,async dest=>{
    for(let i=0;i<runs;i++)await withStudio(async page=>{
      const stamp=await page.evaluate(()=>{
        const time=performance.getEntriesByType('navigation')[0]
        const c=document.createElement('canvas').getContext('2d')
        c.font='24px Arial'
        return {ms:Math.round(time.loadEventEnd||time.duration),font:c.measureText('Yingye 0123456789 中文排版').width}
      })
      data.coldLoads.push(stamp.ms)
      if(i!==runs-1)return
      Object.assign(data.environment,{browser:page.context().browser().version(),font:stamp.font})
      data.coldMs=stats(data.coldLoads)
      const cdp=await page.context().newCDPSession(page)
      await cdp.send('Performance.enable')
      for(const pages of sizes){
        const fixture=await setup(page,pages,clip)
        await measure(page,cdp,false)
        const cancellation=await abortProbe(page,cdp)
        const raw=[]
        for(let run=0;run<runs;run++){
          const result=await measure(page,cdp,!!flags.samples&&run===runs-1)
          raw.push(result)
          console.log(pages+' 页 '+(run+1)+'/'+runs+'  导出 '+result.exportMs+' ms  核对 '+result.verifyMs+' ms  '+result.bytes+' B')
        }
        if(flags.samples)await writeBlob(page,dest.replace(/\.json$/i,'-'+pages+'.pptx'),()=>readURL(window.bench.blob))
        const summary=Object.fromEntries(metrics.map(k=>[k,stats(raw.map(v=>v[k]))]))
        data.sizes.push({pages,...fixture,cancellation,stats:summary,raw})
        if(pages===sizes.at(-1)){
          data.editor=await localEditProbe(page)
          data.editor.stats=stats(data.editor.syncMs)
        }
        await page.evaluate(()=>delete window.bench)
      }
      await cdp.detach()
    },flags.studio)
    data.comparison=compare(previous,data)
    fs.writeFileSync(dest,JSON.stringify(data,null,2)+'\n')
  },{inputs:flags.baseline?[flags.baseline]:[]})
  console.log(out)
  for(const item of data.comparison||[])if(item.status!=='OK')console.log(item.status,item.pages,item.metric,item.changePct??'')
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1})
module.exports={fixture,stats,compare}
