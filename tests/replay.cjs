const path=require('node:path'),fs=require('node:fs')
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const {withStudio,writeBlob}=require('../scripts/browser.cjs')
const dir=path.resolve('.build/test/reader'),out=name=>path.join(dir,name)
fs.mkdirSync(dir,{recursive:true})
const ok=title=>console.log('✓',title)
async function test(page){
  await writeBlob(page,out('click.html'),async()=>readURL(await Yingye.exportInteractive(clickStudy,{width:1120,requireInteractive:true})))
  const states=await page.evaluate(async()=>{
    const states={}
    for(const state of ['initial','final','all']){
      const data=await Yingye.viewerData(clickStudy,{width:640,state})
      const html=await (await Yingye.exportViewer(clickStudy,{width:640,state})).text()
      const pdf=await Yingye.exportPdf(clickStudy,{state,width:640})
      states[state]={text:data.pages[0].text,raw:html.includes('我仍然是'),engine:html.includes('function startReaderReplay'),pdf:pdf.size}
    }
    return states
  })
  assert.ok(!states.initial.raw&&states.final.raw&&states.all.raw)
  assert.doesNotMatch(states.initial.text,/我仍然是/)
  assert.ok(Object.values(states).every(s=>!s.engine&&s.pdf>1000))
  await assert.rejects(page.evaluate(()=>Yingye.exportViewer(clickStudy,{state:'unknown'})),/静态状态/)
  ok('静态阅览、PDF 可选起始状态或终态，起始状态的索引不含隐藏文字')
  const reader=await page.context().browser().newPage({viewport:{width:1440,height:900}})
  reader.setDefaultTimeout(4000)
  const errors=[]
  reader.on('pageerror',e=>errors.push(e.message))
  reader.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
  await reader.route(/^https?:/,route=>{errors.push('不应联网');return route.abort()})
  const open=f=>reader.goto(pathToFileURL(out(f)).href)
  const actor=id=>reader.locator('[data-actor="'+id+'"]')
  const alpha=id=>actor(id).evaluate(el=>Number(el.style.opacity))
  async function shown(id){
    for(let i=0;i<50;i++){
      if(await alpha(id)===1)return
      await reader.waitForTimeout(30)
    }
    throw Error('等候显示超时 '+id)
  }
  const arrow=()=>reader.keyboard.press('ArrowRight')
  await open('click.html')
  assert.equal(await alpha('detail'),0)
  const hits=reader.locator('#targets polygon[role=button]')
  const stage=reader.locator('#stage')
  await stage.click()
  const circle=await hits.first().boundingBox()
  await reader.mouse.click(circle.x+2,circle.y+2)
  assert.equal(await alpha('detail'),0)
  await hits.first().click()
  await shown('detail')
  await hits.first().click()
  assert.equal(await alpha('detail'),1)
  assert.equal(await reader.locator('#number').textContent(),'01')
  await arrow()
  assert.equal(await hits.count(),2)
  assert.equal(await alpha('step'),0)
  await hits.nth(1).focus()
  await reader.keyboard.press('Enter')
  await shown('right-info')
  assert.equal(await alpha('left-info'),0)
  await hits.first().click()
  await shown('left-info')
  await reader.waitForTimeout(300)
  assert.equal(await actor('accent').evaluate(x=>x.style.clipPath),'')
  assert.equal(await alpha('step'),0)
  await arrow()
  await shown('step')
  assert.ok(await reader.locator('#forward').isDisabled())
  await reader.keyboard.press('ArrowLeft')
  assert.equal(await alpha('step'),0)
  assert.equal(await alpha('left-info'),1)
  await reader.keyboard.press('ArrowLeft')
  assert.equal(await alpha('detail'),0)
  await reader.click('#home')
  assert.equal(await reader.locator('#replay div').count(),0)
  ok('离线 HTML 实测圆形命中、键盘触发、互不消耗主序列、退步和重进复位')
  await writeBlob(page,out('nested.html'),async()=>{
    const p=structuredClone(clickStudy),s=p.slides[0]
    const pair=s.layers.splice(2,3)
    s.layers.push({id:'rotated',type:'group',x:75,y:10,w:880,h:500,viewW:1280,viewH:720,rotate:-6,children:pair})
    s.layers.push({id:'go',type:'rect',name:'去下一页',jump:'independent',x:70,y:532,w:100,h:48,
      animation:{type:'move',duration:180,path:'M0 0 Q80 -80 200 0',trigger:'click'}})
    s.layers.push({id:'widget',type:'webview',x:930,y:402,w:300,h:180,html:'<button id="n">1</button>',javascript:'n.onclick=()=>n.textContent="2"'})
    return readURL(await Yingye.exportInteractive(p,{width:960,requireInteractive:true}))
  })
  await open('nested.html')
  await reader.setViewportSize({width:820,height:650})
  await hits.first().click()
  await shown('detail')
  const widget=reader.locator('#webviews')
  await widget.locator('button').click()
  const button=widget.frameLocator('iframe').locator('#n')
  await button.click()
  const jump=reader.locator('#targets polygon[role=link]')
  const box=await jump.boundingBox()
  await reader.click('#forward')
  await reader.waitForTimeout(350)
  const moved=await jump.boundingBox()
  assert.ok(moved.x>box.x+70)
  assert.equal(await button.textContent(),'2')
  await jump.click()
  assert.equal(await reader.locator('#number').textContent(),'02')
  assert.equal(await widget.locator('iframe').count(),0)
  await writeBlob(page,out('mask.html'),async()=>{
    const p=window.hitTestProject={name:'取景与点击',slides:[
      {id:'start',type:'canvas',advanceOnClick:false,layers:[
        {id:'oval',type:'group',x:100,y:100,w:400,h:200,viewW:800,viewH:400,clip:true,flipH:true,
          clipRadii:Array.from({length:4},()=>[400,200]),children:[
            {type:'rect',id:'hit',name:'进详情',x:-120,y:-80,w:1060,h:560,color:'#4281FC',jump:'detail',
              animation:{type:'move',dx:1050,dy:0,duration:110,trigger:'click'}},
            {type:'text',id:'off',text:'被裁剪的链接',x:1000,y:120,w:300,h:60,jump:'detail'}
          ]},
        {id:'widgetFrame',type:'group',x:760,y:100,w:300,h:200,clip:true,radius:45,children:[
          {id:'web',type:'webview',x:-50,y:-50,w:400,h:300,html:'<button>本地操作</button>'}
        ]}
      ]},{id:'detail',type:'canvas',layers:[]}
    ]}
    return readURL(await Yingye.exportInteractive(p,{width:960}))
  })
  const handout=await page.evaluate(async()=>{
    const p=window.hitTestProject
    const overview=(await Yingye.viewerData(p,{width:640})).pages[0]
    const pdf=await (await Yingye.exportPdf(p,{width:640})).text()
    const annotations=[...pdf.matchAll(/\/Subtype \/Link .*?\/Rect \[([^\]]+)\]/g)].map(m=>m[1])
    const points=overview.links[0].points
    return {n:overview.links.length,text:overview.text,annotations,
      inside:points.every(([x,y])=>((x-300)/200)**2+((y-200)/100)**2<1.001),count:points.length}
  })
  assert.equal(handout.n,1)
  assert.equal(handout.text,'')
  assert.ok(handout.inside&&handout.count>=32)
  assert.deepEqual(handout.annotations,['75 315 375 465'])
  ok('静态 HTML 仅命中翻转椭圆容器的可见部分，PDF 链接收紧到可见外框，完全被裁的链接和检索文字不再导出')
  const checks=await page.evaluate(async()=>{
    const p=structuredClone(window.hitTestProject),api=Yingye
    const req=id=>({slideId:'start',objectId:id,ability:id==='web'?'runWeb':'jump'})
    const plan=(id,target,state)=>api.planExport(p,{target,state,requires:[req(id)]})
    const results=['pdf','viewer','interactiveHtml'].map(target=>[plan('off',target).canExport,plan('hit',target).canExport])
    const final=plan('hit','pdf','final')
    const thrown=[]
    for(const method of ['exportPdf','exportViewer','exportInteractive']){
      try{await api[method](p,{requires:[req('off')]});thrown.push('')}
      catch(e){thrown.push(e.message)}
    }
    const [container,widget]=p.slides[0].layers
    widget.children[0].x=410
    const hidden=plan('web','interactiveHtml')
    const link=container.children[1]
    link.animation={type:'move',dx:-650,dy:0,duration:120,trigger:'click'}
    const motion=plan('off','interactiveHtml')
    const visible=plan('off','pdf','final')
    return {results,thrown,final:final.canExport,hidden:hidden.canExport,motion:motion.canExport,after:visible.canExport,
      note:motion.diagnostics.some(d=>d.code==='MOTION_VISIBILITY'&&d.objectId==='off')}
  })
  assert.deepEqual(checks.results,[[false,true],[false,true],[false,true]])
  assert.ok(checks.thrown.every(s=>s.includes('off'))&&!checks.final&&!checks.hidden)
  assert.ok(checks.motion&&checks.after&&checks.note)
  ok('分格式预检、真实导出与可见轮廓一致，拦截完全裁掉的跳转和网页，保留移动后进入画面的链接')
  await open('mask.html')
  const area=await reader.locator('#targets').boundingBox()
  const tap=(x,y)=>reader.mouse.click(area.x+x*area.width/1280,area.y+y*area.height/720)
  const active=reader.locator('polygon[aria-label="进详情"]')
  assert.equal(await reader.locator('polygon[aria-label="被裁剪的链接"]').isVisible(),false)
  assert.ok(await active.isVisible())
  assert.equal(await actor('oval').evaluate(el=>el.style.borderRadius),'50%')
  // The empty corner still advances the main sequence as a background click.
  await tap(106,107)
  await active.waitFor({state:'hidden'})
  assert.equal(await reader.locator('#number').textContent(),'01')
  await tap(762,102)
  assert.equal(await widget.locator('iframe').count(),0)
  await tap(910,200)
  await widget.locator('iframe').waitFor()
  await reader.click('#back')
  await active.waitFor({state:'visible'})
  await reader.click('#forward')
  await active.waitFor({state:'hidden'})
  assert.equal(await widget.locator('iframe').count(),1)
  await tap(300,200)
  assert.equal(await reader.locator('#number').textContent(),'01')
  await reader.click('#back')
  await active.waitFor({state:'visible'})
  await tap(300,200)
  assert.equal(await reader.locator('#number').textContent(),'02')
  ok('圆角之外无法激活本地网页，链接移出裁剪区域后不响应，退回原位又能跳转')
  assert.deepEqual(errors,[])
  await reader.close()
  ok('旋转组合和缩放后点击位置跟随对象，曲线路径同步链接，网页状态随切页释放')
}
withStudio(test).catch(e=>{console.error(e);process.exitCode=1})
