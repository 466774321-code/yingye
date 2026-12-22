const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {withStudio,exportPptx}=require('../scripts/browser.cjs')
const dir=path.resolve('.build/test')
fs.mkdirSync(dir,{recursive:true})
const ok=label=>console.log('✓',label)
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
      (s,a,l)=>a.effects[0].type='move',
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
  const html=await run(()=>{
    const actions=JSON.stringify(clickStudy.slides[0].interactions)
    const p=Yingye.parse('<article data-advance-on-click="false" data-interactions=\''+actions+'\'><h1 data-id="button">提示</h1><p data-id="detail">说明</p></article>')
    return [Yingye.validate(p),Yingye.toCanvas(p,0).interactions[0].id,p.slides[0].advanceOnClick]
  })
  assert.deepEqual(html,[[],'show-detail',false])
  ok('网页排版输入保留对象标识和单击不换页的交互设置')
}
withStudio(main).catch(e=>{console.error(e);process.exitCode=1})
