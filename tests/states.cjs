const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {pathToFileURL}=require('node:url')
const {withStudio,exportPptx,writeBlob}=require('../scripts/browser.cjs')
const dir=path.resolve('.build/test/states'),out=n=>path.join(dir,n),ok=t=>console.log('✓',t)
fs.mkdirSync(dir,{recursive:true})
const input={name:'交互选择',slides:[{id:'switch',title:'两个方案',type:'canvas',notes:'保留原始描述',layers:[
...['btn-a','btn-b','reset'].map((id,i)=>({id,type:'text',x:80+i*260,y:90,w:210,h:74,text:['方案 A','方案 B','重新选择'][i],size:42,bold:true})),
...['a','b'].map((id,i)=>({id,type:'rect',x:80,y:225,w:1100,h:380,color:['#1B59DD','#D54F26'][i]})),
{id:'continue',type:'text',text:'完成',jump:'end',x:970,y:90,w:180,h:74,size:42}]},
{id:'end',type:'canvas',layers:[{id:'back',type:'text',text:'返回',jump:'switch',x:80,y:90,w:200,h:74,size:42}]}]}
const spec={slideId:'switch',initial:'home',states:[{id:'home',label:'选择',show:[]},{id:'A',label:'方案 A',show:['a'],overrides:{'btn-a':{color:'#1B59DD'}}},{id:'B',label:'方案 B',show:['b'],overrides:{'btn-b':{color:'#D54F26'}}}],transitions:[{sourceId:'btn-a',to:'A'},{sourceId:'btn-b',to:'B'},{sourceId:'reset',to:'home'}]}

async function route(page,offline){
  const read=async()=>offline?Number(await page.textContent('#number'))-1:await page.evaluate(()=>showState?.frameLayers?showState.index:-1)
  async function until(n){
    const end=Date.now()+4000
    while(await read()!==n){
      if(Date.now()>end)throw Error('切换页超时 '+n)
      await page.waitForTimeout(30)
    }
  }
  const slide=page.locator(offline?'#stage':'#screen')
  await until(0)
  for(let round=0;round<3;round++){
    for(const [x,to] of [[150,1],[150,1],[415,2],[669,0],[1011,3],[152,0]]){
      const b=await slide.boundingBox()
      await page.mouse.click(b.x+x*b.width/1280,b.y+117*b.height/720)
      await until(to)
      if(!offline)assert.deepEqual(await page.evaluate(()=>['a','b'].map(id=>!!byId(showState.frameLayers,id))),[to===1,to===2])
    }
  }
}
async function run(page){
  page.setDefaultTimeout(5500)
  const checks=await page.evaluate(async({p,spec})=>{
    const api=Yingye,raw=JSON.stringify({p,spec})
    const plan=await api.planStates(p,spec)
    const confirm={planId:plan.planId,confirmPages:plan.totalPages}
    const q=await api.expandStates(p,spec,confirm)
    const result=await api.auditRoundTrip(q)
    window.variants=q
    const errors=[]
    async function fail(fn){try{await fn();errors.push('')}catch(e){errors.push(e.message)}}
    await fail(()=>api.expandStates(p,spec))
    await fail(()=>api.expandStates(p,spec,{...confirm,confirmPages:2}))
    await fail(()=>api.expandStates({...p,name:'改名'},spec,confirm))
    await fail(()=>api.expandStates(p,{...spec,duration:120},confirm))
    for(const change of [
      s=>s.states.push({id:'extra',show:[]}),
      s=>s.states[1].show=['gone'],
      s=>s.states[1].overrides.a={jump:'end'},
      s=>s.states.push(...Array(7).fill(s.states[0])),
      s=>s.transitions.push(s.transitions[0]),
      s=>s.transitions[0].sourceId='continue',
      s=>s.transitions[1].sourceId='a',
      s=>s.transitions[0].to='missing',
      s=>s.states[0].overrides={'btn-a':{opacity:0}}
    ]){
      const request=structuredClone(spec)
      change(request)
      await fail(()=>api.planStates(p,request))
    }
    const noReset=await api.planStates(p,{...spec,transitions:spec.transitions.slice(0,2)})
    const scoped=structuredClone(spec)
    scoped.transitions[2].from='B'
    const path=await api.planStates(p,scoped)
    const mixed=structuredClone(p)
    mixed.slides.push({id:'switch~B',type:'canvas',layers:[]})
    mixed.slides[0].layers.push({type:'text',id:'note',x:25,y:650,w:500,h:52,text:'',size:20})
    mixed.delivery={requires:[{slideId:'switch',objectId:'note',ability:'editText'}]}
    const bound=api.refreshData(mixed,{datasets:{d:api.parseDataset('id,value\n001,20')},
      bindings:[{slideId:'switch',objectId:'note',dataset:'d',row:'001',column:'value',kind:'text'}]})
    const request=structuredClone(spec)
    for(const i of [1,2])request.states[i].show.push('note')
    const boundPlan=await api.planStates(bound,request)
    const expanded=await api.expandStates(bound,request,{planId:boundPlan.planId,confirmPages:5})
    return {same:raw===JSON.stringify({p,spec}),stable:plan.planId===(await api.planStates(p,spec)).planId,plan,result,errors,
      keys:q.slides.map(s=>s.id),notes:q.slides.slice(0,3).map(s=>s.notes),self:q.slides[1].layers[0].jump,
      path:path.states[1].resetVia,noReset:noReset.states[2].resetVia,
      ids:expanded.bindings.map(b=>b.slideId),requirements:expanded.delivery.requires.map(r=>r.slideId)}
  },{p:input,spec})
  assert.ok(checks.same&&checks.stable)
  assert.equal(checks.plan.addedPages,2);assert.equal(checks.plan.totalPages,4)
  assert.equal(checks.plan.shiftedPages,1)
  assert.deepEqual(checks.notes,Array(3).fill(input.slides[0].notes))
  assert.deepEqual(checks.keys,['switch','switch~A','switch~B','end'])
  assert.equal(checks.self,undefined)
  assert.equal(checks.result.ok,true,JSON.stringify(checks.result.issues))
  assert.deepEqual(checks.result.cycles.map(c=>c.summary.links),[10,10])
  assert.ok(checks.errors.every(Boolean),JSON.stringify(checks.errors))
  assert.deepEqual(checks.ids,['switch~A','switch~B-2'])
  assert.deepEqual(checks.requirements,checks.ids)
  assert.deepEqual(checks.path,['btn-b','reset']);assert.equal(checks.noReset,null)
  ok('分页在确认后才展开，保留入口、备注和双向链接，重映射冲突 ID、数据绑定和交付要求，原稿不变')
  ok('支持多步返回路径，找不到返回入口时显式提示，拒绝重复规则、不可达、超限、失效按钮、过期方案与错页数')
  await exportPptx(page,out('states.pptx'),'variants')
  await writeBlob(page,out('states.html'),async()=>readURL(await Yingye.exportInteractive(window.variants,{width:1024})))
  await page.evaluate(p=>Yingye.preview(p),input)
  await page.click('[data-tab=motion]')
  await page.click('#stateOpen')
  const picks=page.locator('#statePairs select')
  for(const [i,v] of ['btn-a','a','btn-b','b'].entries())await picks.nth(i).selectOption(v)
  await page.selectOption('#stateReset','reset');await page.click('#statePreview')
  await page.locator('#stateApprove:enabled').waitFor()
  assert.equal(await page.locator('#stateGallery img').count(),3)
  assert.equal(await page.evaluate(()=>Yingye.getProject().slides.length),2)
  assert.ok(await page.isDisabled('#stateApply'))
  await page.check('#stateApprove')
  await page.selectOption('#stateInitial','first')
  assert.ok(await page.isDisabled('#stateApply'))
  await page.selectOption('#stateInitial','empty')
  await page.click('#statePreview')
  await page.check('#stateApprove')
  await page.click('#stateApply')
  await page.locator('#thumbs button').nth(3).waitFor()
  await page.click('#undo');assert.equal(await page.locator('#thumbs button').count(),2)
  await page.click('#redo');assert.equal(await page.locator('#thumbs button').count(),4)
  await page.click('#present')
  await route(page,false)
  await page.keyboard.press('Escape')
  ok('动效面板提供分页预览、重新确认和整批撤销重做，编辑器连续三轮点击 A、A、B、重置、完成、返回正确')
  const reader=await page.context().browser().newPage({viewport:{width:1440,height:900}})
  const errors=[]
  reader.on('pageerror',e=>errors.push(e.message))
  await reader.route(/^https?:/,route=>{errors.push('不应联网');return route.abort()})
  await reader.goto(pathToFileURL(out('states.html')).href)
  await route(reader,true)
  await reader.close();assert.deepEqual(errors,[])
  ok('交互 HTML 离线复现三轮互斥、重复点选和重置，PPTX 的 10 个普通跳转通过两轮回读')
}
withStudio(run).catch(e=>{console.error(e);process.exitCode=1})
