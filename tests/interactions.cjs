const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {withStudio,exportPptx,writeBlob}=require('../scripts/browser.cjs')
const dir=path.resolve('.build/test')
fs.mkdirSync(dir,{recursive:true})
const ok=label=>console.log('✓',label)
async function transformChecks(page){
  const summary=await page.evaluate(async()=>{
    const box=(id,x,y,color='#DCEEFF')=>({id,type:'rect',x,y,w:80,h:40,color})
    const p=window.transformTest={name:'光路',slides:[{id:'orbit',type:'canvas',bg:'#000000',advanceOnClick:false,
      layers:[box('go',35,40),box('beam',90,230,'#FFA000'),box('antenna',180,485),box('lens',420,486),box('body',710,520)],
      interactions:[{id:'guide',on:{event:'click',sourceId:'go'},mode:'once',effects:[
        {targetId:'beam',type:'move',path:'M0 0 Q240 -240 480 0',duration:520,delay:40,easing:'easeInOut'},
        {targetId:'antenna',type:'spin',degrees:-90,duration:160},
        {targetId:'lens',type:'scale',factor:1.8,repeat:2,autoReverse:true,duration:125},
        {targetId:'body',type:'move',dx:185,dy:-25,duration:180}
      ]}]
    }]}
    const blob=await Yingye.exportPptx(p)
    const {project:reopened,warnings}=await Yingye.importPptx(blob)
    const audit=await Yingye.auditRoundTrip(p)
    const sample=async project=>{
      const t=await Yingye.createTimeline(project,{width:1280,actions:[
        {slideId:'orbit',action:'click',sourceId:'go',at:130},{slideId:'orbit',action:'end',at:900}
      ]})
      try{
        const isGold=(ms,x,y)=>{
          const p=t.draw(ms).getContext('2d').getImageData(x,y,1,1).data
          return p[0]>235&&p[1]>95&&p[2]<15
        }
        return [isGold(160,130,250),isGold(430,370,130),isGold(760,610,250),isGold(780,130,250),isGold(0,130,250)]
      }finally{t.dispose()}
    }
    const file=await JSZip.loadAsync(blob)
    const key='ppt/slides/slide1.xml'
    const doc=xmlDoc(await file.file(key).async('string'))
    const cases=[]
    for(const [node,k,val] of [[desc(doc,'animMotion'),'path','M 0 0 L 0.1 0.1 E'],[desc(doc,'animRot'),'by','60000'],
      [desc(desc(doc,'animScale'),'cTn'),'repeatCount','3000']]){
      const prev=attr(node,k)
      node.setAttribute(k,val)
      file.file(key,new XMLSerializer().serializeToString(doc))
      const c=await Yingye.auditRoundTrip(p,await file.generateAsync({type:'blob'}))
      cases.push(c.issues.some(v=>v.code==='CLICKS_CHANGED'))
      node.setAttribute(k,prev)
    }
    child(desc(doc,'animScale'),'by').setAttribute('x','250000')
    file.file(key,new XMLSerializer().serializeToString(doc))
    const other=await Yingye.importPptx(await file.generateAsync({type:'blob'}))
    return {warnings,actual:await sample(reopened),expected:await sample(p),audit:audit.ok,cases,
      outside:other.warnings.join(),main:Yingye.motionPlan(other.project,0).length,
      replay:reopened.slides[0].interactions[0].effects.slice(1)}
  })
  assert.deepEqual(summary.warnings,[])
  assert.deepEqual(summary.expected,[true,true,true,false,true])
  assert.deepEqual(summary.actual,summary.expected)
  assert.ok(summary.audit)
  assert.deepEqual(summary.cases,[true,true,true])
  assert.match(summary.outside,/等比缩放/)
  assert.equal(summary.main,0)
  assert.deepEqual(summary.replay,[
    {targetId:'antenna',type:'spin',degrees:-90,duration:160},
    {targetId:'lens',type:'scale',factor:1.8,repeat:2,autoReverse:true,duration:125},
    {targetId:'body',type:'move',dx:185,dy:-25,duration:180}
  ])
  ok('对象单击路径逐帧采样和往返，识别位移、转角与循环被修改，非等比缩放保留静态对象')
  const name=path.join(dir,'trigger-transform.html')
  await writeBlob(page,name,async()=>readURL(await Yingye.exportInteractive(transformTest,{width:1280})))
  await exportPptx(page,path.join(dir,'trigger-transform.pptx'),'transformTest')
  const reader=await page.context().browser().newPage()
  try{
    reader.setDefaultTimeout(4500)
    await reader.goto(pathToFileURL(name).href)
    await reader.locator('#targets polygon[role=button]').click()
    const beam=reader.locator('[data-actor="beam"]')
    const x=()=>beam.evaluate(el=>new DOMMatrix(el.style.transform).e)
    for(let i=0;i<90&&await x()!==570;i++)await reader.waitForTimeout(35)
    assert.equal(await x(),570)
    const end=await reader.evaluate(()=>['antenna','lens','body'].map(id=>{
      const m=new DOMMatrix(document.querySelector('[data-actor="'+id+'"]').style.transform)
      return [Math.round(m.b),m.a,m.e,m.f]
    }))
    assert.equal(end[0][0],-1)
    assert.deepEqual(end[1],[0,1,420,486])
    assert.deepEqual(end[2],[0,1,895,495])
    ok('离线交互 HTML 真实点击后，运动路径、旋转和两次往返缩放同时到达终态')
  }finally{await reader.close()}
}
async function main(page){
  const run=fn=>page.evaluate(fn)
  async function until(predicate){
    for(let k=0;k<100;k++){
      if(await run(predicate))return
      await page.waitForTimeout(40)
    }
    throw Error('等待放映状态超时 '+predicate)
  }
  await page.click('#file')
  await page.click('#sampleTriggers')
  await exportPptx(page,path.join(dir,'triggers.pptx'))
  const refs=await run(async()=>{
    const p=Yingye.getProject(),api=Yingye
    const blob=await api.exportPptx(p)
    const doc=await JSZip.loadAsync(blob)
    const pages=[]
    for(let i=0;i<2;i++){
      const xml=xmlDoc(await doc.file('ppt/slides/slide'+(i+1)+'.xml').async('string'))
      const nodes=[...xml.getElementsByTagNameNS(mainP,'cTn')]
      const ids=nodes.map(n=>n.getAttribute('id'))
      if(new Set(ids).size!==ids.length)throw Error('时间节点 ID 重复')
      const shapes=new Map([...xml.getElementsByTagNameNS(mainP,'cNvPr')].map(n=>[n.getAttribute('id'),n.getElementsByTagNameNS(yyNS,'object')[0]?.getAttribute('key')]))
      for(const t of xml.getElementsByTagNameNS(mainP,'spTgt'))if(!shapes.has(t.getAttribute('spid')))throw Error('丢失目标')
      pages.push(nodes.filter(n=>attr(n,'nodeType')==='interactiveSeq').map(n=>({
        source:shapes.get(attr(desc(child(n,'stCondLst'),'spTgt'),'spid')),
        targets:[...new Set([...child(n,'childTnLst').getElementsByTagNameNS(mainP,'spTgt')].map(k=>shapes.get(attr(k,'spid'))))],
        event:attr(desc(n,'cond'),'evt'),restart:attr(n,'restart')
      })))
    }
    const back=await api.importPptx(blob)
    const again=await api.importPptx(await api.exportPptx(back.project))
    const combined=await api.appendProject(p,back.project)
    const source=await doc.file('ppt/slides/slide1.xml').async('string')
    doc.file('ppt/slides/slide1.xml',source.replace('evt="onClick"','evt="onMouseOver"'))
    const foreign=await api.importPptx(await doc.generateAsync({type:'blob'}))
    return {pages,original:p.slides.map(s=>s.interactions),actions:again.project.slides.map(s=>s.interactions),
      main:again.project.slides.map((_,i)=>api.motionPlan(again.project,i).length),
      combined:combined.slides.map(s=>s.interactions),warnings:back.warnings,
      unsupported:[foreign.warnings,api.motionPlan(foreign.project,0).length],macro:Object.keys(doc.files).some(n=>/vbaProject/.test(n))}
  })
  assert.deepEqual(refs.pages,[
    [{source:'button',targets:['detail'],event:'onClick',restart:'never'}],
    [{source:'left',targets:['left-info','accent'],event:'onClick',restart:'never'},
      {source:'right',targets:['right-info'],event:'onClick',restart:'never'}]
  ])
  assert.equal(refs.macro,false)
  assert.deepEqual(refs.warnings,[])
  assert.deepEqual(refs.actions,refs.original)
  assert.deepEqual(refs.combined,refs.original.concat(refs.original))
  assert.deepEqual(refs.main,[0,1])
  assert.equal(refs.unsupported[1],0)
  assert.match(refs.unsupported[0].join(),/触发序列/)
  ok('原生独立序列、源与目标映射、两次回读和拼稿，未知交互不混进主动画')
  const invalid=await run(()=>{
    const p=Yingye.getProject()
    return [
      (s,a,l)=>a.on.sourceId='missing',
      (s,a,l)=>a.effects[0].targetId='missing',
      (s,a,l)=>a.effects[0].targetId='button',
      (s,a,l)=>l.jump='independent',
      (s,a,l)=>l.animation={type:'appear'},
      (s,a,l)=>a.effects[0].duration=.1,
      (s,a,l)=>s.interactions.push({...a,id:'second'}),
      (s,a,l)=>s.layers.find(l=>l.id==='detail').exportAs='image',
      (s,a,l)=>a.effects[0].type='bounce',
      (s,a,l)=>Object.assign(a.effects[0],{type:'move',path:'M0 0 M20 3'}),
      (s,a,l)=>Object.assign(a.effects[0],{type:'move',path:1}),
      (s,a,l)=>Object.assign(a.effects[0],{type:'scale',factor:0}),
      (s,a,l)=>Object.assign(a.effects[0],{type:'spin',degrees:3700}),
      (s,a,l)=>Object.assign(a.effects[0],{type:'spin',factor:2}),
      (s,a,l)=>Object.assign(a.effects[0],{type:'scale',repeat:1000,duration:3500000,autoReverse:true}),
      (s,a,l)=>a.effects[0].delay=-1,
      (s,a,l)=>a.mode='unknown'
    ].map(change=>{
      const q=structuredClone(p),s=q.slides[0]
      change(s,s.interactions[0],s.layers.find(l=>l.id==='button'))
      return Yingye.validate(q).length
    })
  })
  assert.ok(invalid.every(n=>n>0),JSON.stringify(invalid))
  ok('交互冲突、重复目标、无效时间、转图与断引用在写入前被拒绝')
  await page.click('#present')
  await until(()=>showState?.frameLayers)
  const point=async(x,y)=>{
    const b=await page.locator('#screen').boundingBox()
    await page.mouse.click(b.x+x*b.width/1280,b.y+y*b.height/720)
  }
  const state=()=>run(()=>[showState.index,showState.step,showState.clicked.size,byId(showState.frameLayers,'detail')?.opacity??null])
  assert.deepEqual(await state(),[0,0,0,0])
  await point(942,609)
  await point(244,175)
  assert.deepEqual(await state(),[0,0,0,0])
  await point(231,406);await point(231,406)
  assert.deepEqual(await state(),[0,0,1,1])
  await page.keyboard.press('ArrowRight')
  await until(()=>showState?.index===1&&showState.frameLayers)
  await point(763,369)
  await until(()=>byId(showState.frameLayers,'right-info').opacity===1)
  assert.equal(await run(()=>byId(showState.frameLayers,'left-info').opacity),0)
  await point(160,374)
  await until(()=>byId(showState.frameLayers,'accent').reveal===1)
  assert.deepEqual(await state(),[1,0,2,null])
  await page.keyboard.press('ArrowRight')
  await until(()=>byId(showState.frameLayers,'step').opacity===1)
  assert.deepEqual(await state(),[1,1,2,null])
  await page.keyboard.press('Escape')
  await until(()=>!showState)
  await page.click('#present')
  await until(()=>showState?.frameLayers)
  assert.deepEqual(await state(),[0,0,0,0])
  await page.keyboard.press('Escape')
  await until(()=>!showState)
  ok('鼠标放映验证空白、非按钮、重复点击、多目标、独立主序列与重新进入')
  const copied=await run(()=>{
    choose('button');choose('detail',true)
    duplicateLayers()
    const s=slideNow(),act=s.interactions[1]
    const good=actionIds(act).every(id=>chosen.includes(id))
    removeLayers()
    return [good,s.interactions.length,s.layers.length,Yingye.validate(project)]
  })
  assert.deepEqual(copied,[true,2,8,[]])
  await page.click('#undo')
  assert.deepEqual(await run(()=>[slideNow().interactions.length,slideNow().layers.length]),[1,6])
  await page.click('#redo')
  assert.equal(await run(()=>slideNow().interactions.length),2)
  ok('复制同时重接交互，直接删除引用对象被阻止，撤销与重做一致')
  await run(()=>{loadProject(clickStudy);panel='motion';edit()})
  await page.getByRole('button',{name:'移除',exact:true}).first().click()
  const details=page.locator('#editor details').filter({hasText:'单击对象触发'})
  await details.locator('summary').click()
  await details.getByLabel('点击哪个对象').selectOption('button')
  await details.getByLabel('改变哪个对象').selectOption('detail')
  await details.getByLabel('新增效果').selectOption('fade')
  await details.getByText('添加单击触发').click()
  assert.deepEqual(await run(()=>slideNow().interactions[0].effects),[{type:'fade',targetId:'detail'}])
  ok('动效面板可以实际移除并添加对象点击动作')
  await details.getByLabel('触发效果').selectOption('move')
  await details.getByLabel('路径形状').selectOption('curve')
  await details.getByLabel('播放次数').fill('3')
  await details.getByLabel('行程').selectOption('reverse')
  assert.deepEqual(await run(()=>slideNow().interactions[0].effects[0]),
    {type:'move',targetId:'detail',path:'M0 0 Q140 -200 300 0',repeat:3,autoReverse:true})
  await details.getByLabel('触发效果').selectOption('spin')
  await details.getByLabel('旋转角度').fill('-75')
  assert.equal(await run(()=>slideNow().interactions[0].effects[0].degrees),-75)
  await details.getByLabel('触发效果').selectOption('scale')
  await details.getByLabel('缩放倍数').fill('1.35')
  assert.equal(await run(()=>slideNow().interactions[0].effects[0].factor),1.35)
  await details.getByLabel('触发效果').selectOption('fade')
  assert.deepEqual(await run(()=>slideNow().interactions[0].effects),[{type:'fade',targetId:'detail'}])
  ok('单击触发可选弧线、旋转、缩放和往返，切换效果时清除失效的参数')
  const html=await run(()=>{
    const actions=JSON.stringify(clickStudy.slides[0].interactions)
    const p=Yingye.parse('<article data-advance-on-click="false" data-interactions=\''+actions+'\'><h1 data-id="button">提示</h1><p data-id="detail">说明</p></article>')
    return [Yingye.validate(p),Yingye.toCanvas(p,0).interactions[0].id,p.slides[0].advanceOnClick]
  })
  assert.deepEqual(html,[[],'show-detail',false])
  ok('网页排版输入保留对象标识和单击不换页的交互设置')
  await transformChecks(page)
}
withStudio(main).catch(e=>{console.error(e);process.exitCode=1})
