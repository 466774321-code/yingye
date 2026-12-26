const assert=require('node:assert/strict'),fs=require('node:fs')
const {withStudio,exportPptx}=require('../scripts/browser.cjs')
const ok=t=>console.log('✓',t)
const item=(id,text,w=400)=>({type:'text',id,text,w,h:50,size:24,leading:32})
const title={...item('title','设计目标'),bold:true,size:32,leading:42}
const group={type:'group',id:'list',name:'说明栏',x:100,y:50,w:440,h:300,
  flow:{gap:'$space',padding:20,align:'stretch'},
  children:[title,{type:'ellipse',id:'hide',w:80,h:80,hidden:true},
    {...item('notes','一句正文'),runs:[{text:'一句',size:27},{text:'正文'}]},
    {type:'rect',id:'bar',w:90,h:6,color:'#118899'}]}
const sample={name:'内容变化后更新排版',design:{tokens:{space:15}},slides:[{id:'s',type:'canvas',layers:[group]}]}
async function adaptive(page){
  const result=await page.evaluate(async p=>{
    const a=Yingye,original=JSON.stringify(p)
    const view=p=>Object.fromEntries(a.inspectLayout(p).elements.map(e=>[e.id,e.box]))
    const before=view(p)
    const edited=a.patchElement(p,0,'title',{text:'第一行\n第二行\n第三行'})
    const after=view(edited)
    const narrow=a.patchElement(edited,0,'list',{w:120})
    const expanded=a.updateDesign(edited,{tokens:{space:22}})
    const freeze=a.patchElement(edited,0,'list',{flow:null})
    const free=a.patchElement(freeze,0,'notes',{y:26})
    const changed=a.patchElement(edited,0,'list',{h:138})
    const summary=await a.review(changed)
    const zip=await JSZip.loadAsync(await a.feedbackBundle(edited))
    const feedback=JSON.parse(await zip.file('inspect.json').async('text'))
    const checks=[]
    for(const run of [
      ()=>a.patchElement(p,0,'bar',{x:22}),()=>a.patchElement(p,0,'notes',{h:22}),
      ()=>a.patchElement(p,0,'title',{w:120}),
      ()=>a.applyRevision(edited,{baseRevision:feedback.baseRevision,patches:[{slideId:'s',id:'bar',changes:{y:2}}]})
    ]){
      try{await run();checks.push('')}catch(e){checks.push(e.message)}
    }
    const bad=[[],{direction:'grid'},{padding:150},{gap:Infinity},{gap:-1},{autoHeight:1},{align:'middle'},{justify:'stretch'},{wrap:true}]
      .map(f=>{
        const invalid=structuredClone(p)
        invalid.slides[0].layers[0].flow=f
        return a.validate(invalid)
      })
    const rebound=a.refreshData(p,{datasets:{raw:a.parseDataset('id,name\n01,中文标题遇到宽度不足应该根据每一行文本实际所需要的高度移动后面的内容')},
      bindings:[{slideId:'s',objectId:'title',dataset:'raw',kind:'text',row:'01',column:'name'}]})
    const short=a.refreshData(rebound,{datasets:{raw:a.parseDataset('id,name\n01,短标题',rebound.datasets.raw)}})
    const blob=await a.exportPptx(edited),rt=await a.auditRoundTrip(edited,blob)
    const {project:q}=await a.importPptx(blob),roundtrip=view(q)
    const combined=await a.appendProject(expanded,p)
    window.flowDeck=edited
    return {before,after,narrow:view(narrow),expanded:view(expanded),frozen:view(freeze),free:view(free),
      combined:a.inspectLayout(combined,1).elements.map(e=>e.box),overflow:a.detectOverflow(changed),report:summary.pages[0].problems,
      feedback:feedback.pages[0].elements,checks,bad,retained:original===JSON.stringify(p),prop:a.capabilities().groupFlow,
      rebound:view(rebound),short:view(short),roundtrip,rt,native:!!q.slides[0].layers[0].flow,
      raw:edited.slides[0].layers[0].children[0]}
  },sample)
  const {before,after,checks,rt}=result
  assert.deepEqual(before.title,{x:120,y:70,w:400,h:42})
  assert.equal(before.notes.y,127)
  assert.equal(before.bar.y,174)
  assert.equal(before.bar.w,400)
  assert.equal(before.hide,undefined)
  assert.equal(after.title.h,126)
  assert.equal(after.notes.y,before.notes.y+84)
  assert.equal(after.bar.y,before.bar.y+84)
  assert.equal(result.expanded.bar.y,after.bar.y+14)
  assert.ok(result.narrow.title.h>after.title.h&&result.narrow.notes.y>after.notes.y)
  assert.deepEqual(result.combined,Object.values(before))
  assert.ok(result.retained&&result.prop.export==='fixedFrames')
  assert.ok(!('x' in result.raw)&&result.raw.h===50&&result.raw.w===400)
  assert.deepEqual(result.frozen,after)
  assert.equal(result.free.notes.y,76)
  assert.ok(result.rebound.notes.y>before.notes.y)
  assert.deepEqual(result.short,before)
  ok('横排文字与富文本按行数伸缩，隐藏项不占位，改列宽、拼稿和刷新 CSV 后保留源数据与间距变量')
  assert.equal(result.overflow.length,1)
  assert.equal(result.overflow[0].type,'flow')
  assert.equal(result.overflow[0].extraH,after.bar.y+6+20-50-138)
  assert.ok(result.report.some(v=>v.type==='flow'))
  assert.ok(result.bad.every(v=>v.length))
  assert.ok(checks.every(x=>/自动排版/.test(x)),JSON.stringify(checks))
  assert.ok(result.feedback.every(e=>e.allowedChanges.length===0))
  assert.equal(result.feedback[0].flowMetrics.gap,15)
  ok('组合报告所缺尺寸，非法约束、受控坐标及 AI 越权补丁均拦截，释放排版后仍能手动定位')
  assert.ok(result.native&&rt.ok,JSON.stringify(rt.issues))
  for(const [id,b] of Object.entries(after))for(const k of ['x','y','w','h'])assert.ok(Math.abs(result.roundtrip[id][k]-b[k])<.02)
  fs.mkdirSync('.build/test/flow',{recursive:true})
  await exportPptx(page,'.build/test/flow/layout.pptx','flowDeck')
  ok('普通 PPTX 的原生组合与可编辑文字两轮回读一致，保留排版后的实际位置')
}
async function positioning(page){
  const result=await page.evaluate(p=>{
    const g=p.slides[0].layers[0]
    Object.assign(g,{w:600,h:200,flow:{direction:'row',align:'center',padding:20,justify:'space-between',gap:18}})
    const rect=(id,w,h,rotate=0)=>({type:'rect',id,w,h,rotate})
    g.children=[rect('a',100,40,90),rect('b',200,50),rect('c',80,70)]
    const snapshot=()=>Yingye.inspectLayout(p).elements.map(e=>e.box)
    const spread=snapshot()
    g.flow={...g.flow,align:'end',justify:'end'}
    const end=snapshot()
    g.flow={...g.flow,align:'stretch',justify:'center'}
    const stretched=snapshot()
    g.w=300
    const overflow=Yingye.detectOverflow(p)
    const packed=snapshot()
    g.w=600
    g.children=[{type:'group',id:'inner',flow:{autoHeight:false,align:'center',justify:'center',gap:0},
      w:250,h:100,children:[{type:'text',id:'v',writingMode:'vertical-rl',w:72,h:80,text:'竖排'},
        {type:'rect',id:'line',w:22,h:10}]}]
    const nested=snapshot()
    g.viewW=600;g.viewH=200;g.w=300;g.h=100
    const scaled=snapshot()
    return {spread,end,stretched,packed,overflow,nested,scaled}
  },sample)
  const [,a,b,c]=result.spread
  assert.deepEqual(a,{x:120,y:100,w:40,h:100})
  assert.equal(b.x-a.x-a.w,c.x-b.x-b.w)
  assert.equal(c.x+c.w,680)
  assert.equal(result.end[1].x,324)
  assert.equal(result.end[1].y,130)
  assert.equal(result.stretched[2].h,160)
  assert.equal(result.stretched[1].h,100)
  assert.equal(result.stretched[1].x,222)
  assert.equal(result.overflow[0].extraW,96)
  assert.equal(result.packed[2].x-result.packed[1].x-result.packed[1].w,18)
  assert.deepEqual(result.nested[2],{x:364,y:105,w:72,h:80})
  assert.deepEqual(result.scaled[2],{x:232,y:77.5,w:36,h:40})
  ok('横向均分、居中、末端对齐、旋转外框、拉伸及嵌套缩放可组合，空间不足仍保留最小间距')
}
// Use a repeatable mix of small and oversized frames. DOMMatrix projects
// corners through floats, so allow subpixel rounding in the page bounds.
async function geometry(page){
  const count=await page.evaluate(()=>{
    let seed=23456,visible=0
    const rand=()=> (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296
    const pick=(...items)=>items[Math.floor(rand()*items.length)]
    const eps=.001
    for(let i=0;i<1000;i++){
      const row=rand()<.5,padding=Math.floor(rand()*24),gap=Math.floor(rand()*25)
      const flow={direction:row?'row':'column',align:pick('start','end','center','stretch'),
        justify:pick('center','start','end','space-between'),autoHeight:pick(true,false),padding,gap}
      const children=Array.from({length:Math.floor(1+rand()*8)},(_,index)=>{
        const type=pick('text','rect','ellipse','rect')
        return {type,id:'c'+index,w:Math.max(5,rand()*130),h:Math.max(4,rand()*108),hidden:rand()<.17,
          x:rand()*65,y:-rand()*85,rotate:pick(0,0,0,21,-56,45,90,180),flipH:rand()<.25,
          ...(type==='text'?{text:'测试内容\n实际换行',size:12,leading:16}:{})}
      })
      const g={id:'root',type:'group',x:20,y:20,w:150+rand()*1030,h:82+rand()*545,children,flow}
      const p={name:'外框',slides:[{type:'canvas',layers:[g]}]}
      const before=Yingye.inspectLayout(p)
      const after=Yingye.inspectLayout(Yingye.patchElement(p,0,'root',{flow:null}))
      const check=(valid,message)=>{if(!valid)throw Error('样本 '+i+' '+message)}
      check(!before.issues.length&&!after.issues.length,'排版失败')
      const [parent,...placed]=before.elements,released=after.elements.slice(1)
      const m=parent.flowMetrics,axis=row?'x':'y',size=row?'w':'h'
      check(placed.length===children.filter(l=>!l.hidden).length&&released.length===placed.length,'可见项数')
      check(m.gap>=gap,'最小间距')
      for(const [j,{id,box:b}] of placed.entries()){
        const prev=placed[j-1]?.box
        if(prev)check(Math.abs(b[axis]-prev[axis]-prev[size]-m.gap)<eps,'相邻外框间距')
        check(b.x>=g.x+padding-eps&&b.y>=g.y+padding-eps,'起点内边距')
        check(b.x+b.w<=g.x+g.w-padding+m.extraW+eps&&b.y+b.h<=g.y+g.h-padding+m.extraH+eps,'空间不足量')
        check(released[j].id===id&&['x','y','w','h'].every(k=>Math.abs(b[k]-released[j].box[k])<eps),'释放后的位置与尺寸')
        visible++
      }
    }
    return visible
  })
  assert.equal(count,3792)
  ok('固定种子的 1,000 组混合排版保持可见外框间距，切回自由定位后 3,792 个对象未移动或缩放')
}
async function roundTrip(page){
  const result=await page.evaluate(async p=>{
    const a=Yingye
    const frame=(q,id)=>a.inspectLayout(q).elements.find(item=>item.id===id).box
    const blob=await a.exportPptx(p)
    const zip=await JSZip.loadAsync(blob),path='ppt/slides/slide1.xml',source=await zip.file(path).async('text')
    const restored=(await a.importPptx(blob)).project
    const wider=a.patchElement(restored,0,'list',{w:550})
    const updated=a.patchElement(restored,0,'title',{text:'补充一段\n标题'})
    const check=async xml=>{
      if(xml===source)throw Error('未写入测试改动')
      zip.file(path,xml)
      const file=await zip.generateAsync({type:'blob'})
      const {project:q,warnings}=await a.importPptx(file)
      const g=q.slides[0].layers[0]
      const report=await a.auditRoundTrip(p,file)
      return {flow:!!g.flow,x:frame(q,'title').x,text:g.children[0].text,reported:report.issues.some(issue=>issue.code==='GROUP_FLOW_CHANGED'),warnings}
    }
    const moved=await check(source.replace('<a:off x="190500"','<a:off x="304800"'))
    const changed=await check(source.replace('<a:t>设计目标</a:t>','<a:t>改过的目标</a:t>'))
    const missing=await check(source.replace(/ arrange="[^"]+"/,''))
    const damaged=await check(source.replace(/ arrangeStamp="[^"]+"/,' arrangeStamp="unknown"'))
    const g=p.slides[0].layers[0]
    const row={id:'r',type:'group',x:80,y:120,w:960,h:360,flow:{direction:'row',gap:36,align:'center'},
      children:[g,{id:'box',type:'rect',w:200,h:60}]}
    p.slides[0].layers=[row]
    const nested=(await a.importPptx(await a.exportPptx(p))).project
    const nestedAudit=await a.auditRoundTrip(p)
    row.viewW=row.w;row.viewH=row.h;row.w/=2;row.h/=2
    const scaled=(await a.importPptx(await a.exportPptx(p))).project
    return {edited:frame(updated,'notes').y,wide:frame(wider,'title').w,moved,changed,missing,damaged,
      nested:a.inspectLayout(nested).elements.filter(l=>l.flow).map(l=>l.id),
      scaled:a.inspectLayout(scaled).elements.filter(l=>l.flow).map(l=>l.flow.gap),
      audit:nestedAudit.issues.filter(i=>i.code==='GROUP_FLOW_CHANGED')}
  },sample)
  assert.equal(result.edited,169)
  assert.equal(result.wide,510)
  for(const test of [result.moved,result.changed,result.missing,result.damaged]){
    assert.ok(!test.flow&&test.reported,JSON.stringify(test))
  }
  assert.equal(result.moved.x,132)
  assert.equal(result.changed.text,'改过的目标')
  assert.ok(result.moved.warnings.some(v=>v.includes('自动排版')))
  assert.deepEqual(result.nested,['r','list'])
  assert.deepEqual(result.scaled,[18,7.5])
  assert.deepEqual(result.audit,[])
  ok('未改动的嵌套和缩放组合恢复自动排列，回读后改字与调宽仍会重排')
  ok('直接修改原生文字或位置、移除标记、损坏校验信息时保留真实对象，回读检查有明确记录')
}
async function editor(page){
  page.setDefaultTimeout(5000)
  await page.evaluate(p=>{Yingye.preview(p);choose('list')},sample)
  await page.fill('#flow-gap','19')
  assert.match(await page.textContent('#flowStatus'),/158/)
  await page.evaluate(()=>choose('title'))
  assert.equal(await page.locator('[data-flow-value]:disabled').count(),4)
  await page.fill('#editor textarea','内容一\n内容二')
  assert.equal(await page.inputValue('[data-flow-value="h"]'),'84')
  await page.focus('#stage')
  await page.keyboard.press('ArrowDown')
  assert.equal(await page.evaluate(()=>slideNow().layers[0].children[2].id),'title')
  await page.click('#undo')
  await page.keyboard.press('Control+d')
  assert.equal(await page.evaluate(()=>slideNow().layers[0].children.length),5)
  await page.click('#undo')
  await page.getByText('上层组合',{exact:true}).click()
  await page.fill('#flow-gap','100')
  await page.click('#flowFit')
  assert.equal(await page.locator('#flowFit').count(),0)
  const view=()=>page.evaluate(()=>Yingye.inspectLayout().elements.slice(1).map(e=>e.box))
  const current=await view()
  await page.selectOption('#groupFlow','none')
  assert.deepEqual(await view(),current)
  await page.click('#undo')
  assert.equal(await page.inputValue('#groupFlow'),'column')
  await page.getByText('拆组',{exact:true}).click()
  assert.deepEqual(await page.evaluate(()=>Yingye.inspectLayout().elements.map(e=>e.box)),current)
  await page.click('#undo')
  await page.selectOption('#groupFlow','row')
  await page.selectOption('#flow-align','center')
  await page.selectOption('#flow-justify','space-between')
  await page.selectOption('#flow-height','fixed')
  assert.equal(await page.evaluate(()=>slideNow().layers[0].flow.autoHeight),false)
  ok('编辑器实测改字、调整顺序、复制、撤销、扩展空间、切回自由定位、拆组和更换排列方式')
}
async function align(page){
  page.setDefaultTimeout(5000)
  const rect=(id,x,y,w,h,opts={})=>({type:'rect',id,x,y,w,h,...opts})
  const layers=[rect('a',100,60,100,40,{rotate:90}),rect('b',400,285,90,40,{flipV:true}),
    rect('c',500,430,60,55,{locked:true}),rect('d',630,500,30,60),rect('e',970,620,60,28)]
  const show=async layers=>page.evaluate(layers=>{
    Yingye.preview({name:'位置',slides:[{type:'canvas',layers}]})
    for(const [i,l] of layers.entries())choose(l.id,!!i)
  },layers)
  const frames=()=>page.evaluate(()=>Yingye.inspectLayout().elements.map(l=>l.box))
  const button=name=>page.getByText(name,{exact:true}).click()
  await show(layers.slice(0,2))
  await button('左对齐')
  assert.deepEqual((await frames()).map(b=>b.x),[130,130])
  await button('垂直居中')
  const [first,last]=await frames()
  assert.equal(first.y+first.h/2,last.y+last.h/2)
  await show(layers)
  const original=await frames()
  await button('横向等距')
  const separated=await frames()
  assert.deepEqual(separated.map(v=>v.x),[130,290,500,750,970])
  await button('纵向等距')
  const vertical=await frames()
  assert.deepEqual(vertical.map(v=>v.y),[30,260,430,522.5,620])
  for(const i of [0,2,4])assert.deepEqual(vertical[i],original[i])
  await page.click('#undo')
  assert.deepEqual(await frames(),separated)
  await page.click('#undo')
  assert.deepEqual(await frames(),original)
  await button('右对齐')
  for(const b of await frames())assert.equal(b.x+b.w,560)
  const full=structuredClone(layers)
  full[4].x=645;full[3].w=100
  await show(full)
  const untouched=await frames()
  await button('横向等距')
  assert.match(await page.textContent('#toast'),/空间不足/)
  assert.deepEqual(await frames(),untouched)
  ok('按真实旋转外框对齐，锁定对象分段保留首尾，水平及垂直等距可整步撤销，空间不足不部分应用')
  const t=await page.evaluate(()=>{
    const p={name:'组件对齐',design:{tokens:{left:123,top:88}},components:{
      block:{w:275,h:92,layers:[{type:'rect',id:'fill',x:0,y:0,w:275,h:92,color:'#EE6655'}]}},
      slides:[{type:'canvas',layers:[{type:'use',id:'a',component:'block',x:'$left',y:'$top'},
        {type:'rect',id:'b',x:720,y:370,w:110,h:45}]}]}
    Yingye.preview(p)
    const frames=()=>Yingye.inspectLayout().elements.filter(e=>['a','b'].includes(e.id)).map(e=>e.box)
    choose('a');nudge(1,0)
    const raw=Yingye.getProject().slides[0].layers[0]
    choose('b',true)
    alignSelection('right')
    const right=frames()
    groupSelection()
    const grouped=frames()
    ungroupSelection()
    const released=frames()
    return {raw,right,grouped,released,errors:Yingye.validate(Yingye.getProject())}
  })
  assert.equal(t.raw.x,124)
  assert.equal(t.raw.y,'$top')
  assert.deepEqual(t.right.map(b=>b.x+b.w),[830,830])
  assert.deepEqual(t.grouped,t.right)
  assert.deepEqual(t.released,t.right)
  assert.deepEqual(t.errors,[])
  ok('组件取定义尺寸，微调保留未动轴的变量，组合和拆组保持实际位置')
}
withStudio(async page=>{
  await adaptive(page)
  await positioning(page)
  await geometry(page)
  await roundTrip(page)
  await editor(page)
  await align(page)
}).catch(e=>{console.error(e);process.exitCode=1})
