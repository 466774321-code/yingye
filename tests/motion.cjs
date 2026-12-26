const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {withStudio,exportPptx}=require('../scripts/browser.cjs')
const dir=path.resolve('.build/test/motion')
fs.mkdirSync(dir,{recursive:true})
const ok=t=>console.log('✓',t)
const input={name:'动画分组',slides:[{id:'main',type:'canvas',bg:'#000000',layers:[
{type:'rect',id:'long',name:'慢轨',x:60,y:50,w:150,h:100,color:'#2F6EE9',morph:'token',animation:{key:'fly',type:'move',trigger:'with',duration:1200,dx:680,dy:0,order:0}},
{type:'rect',id:'quick',name:'短轨',x:60,y:200,w:150,h:100,color:'#FEEC10',animation:{key:'blink',type:'fade',trigger:'with',relativeTo:'fly',duration:240,order:1}},
{type:'rect',id:'follow',name:'跟随',x:60,y:350,w:150,h:100,color:'#FF0000',animation:{key:'delay',type:'fade',trigger:'after',relativeTo:'blink',delay:60,duration:400,order:2}},
{type:'ellipse',id:'simul',name:'并行',x:280,y:200,w:140,h:140,color:'#37C479',animation:{type:'rise',trigger:'with',relativeTo:'fly',duration:400,order:3}},
{type:'rect',id:'last',name:'终点',x:60,y:500,w:150,h:100,color:'#FF7000',animation:{type:'fade',trigger:'after',duration:200,order:4}}
]},{id:'end',type:'canvas',transition:'morph',duration:500,layers:[{type:'rect',id:'destination',x:600,y:180,w:480,h:380,morph:'token',color:'#02D5AA'}]}]}

withStudio(async page=>{
  page.setDefaultTimeout(5500)
  const visibility=await page.evaluate(async()=>{
    const square=(id,color,x,animation)=>({id,type:'rect',x,y:120,w:160,h:160,color,morph:'same',animation})
    async function sample(exit){
      const p={name:'切换可见性',slides:[
        {id:'one',type:'canvas',bg:'#000000',layers:[square('out','#FF0000',60,exit?{type:'fadeOut',duration:200,trigger:'with'}:undefined)]},
        {id:'two',type:'canvas',bg:'#000000',transition:'morph',duration:1000,
          layers:[square('in','#0000FF',860,exit?undefined:{type:'fade',trigger:'click',duration:500})]}
      ]}
      const actions=[{slideId:'one',action:'end',at:1000}]
      if(!exit)actions.push({slideId:'two',action:'next',at:500})
      actions.push({slideId:'two',action:'end',at:1500})
      const reel=await Yingye.createTimeline(p,{width:1280,actions})
      try{
        const pixel=(time,x)=>[...reel.draw(time).getContext('2d').getImageData(x,190,1,1).data].slice(0,3)
        return [pixel(1500,540),pixel(2100,930),pixel(3090,930)]
      }finally{reel.dispose()}
    }
    return [await sample(false),await sample(true)]
  })
  const [reveal,exited]=visibility
  assert.ok(reveal[0][0]>120&&reveal[0][2]===0)
  assert.ok(exited[0][0]===0&&exited[0][2]>120)
  assert.deepEqual(reveal.slice(1),[[0,0,0],[0,0,255]])
  assert.deepEqual(exited.slice(1),[[0,0,255],[0,0,255]])
  ok('Morph 过程保持入场前和退出后的隐藏状态，单击后再显现')
  const result=await page.evaluate(async p=>{
    const api=Yingye,back=async blob=>api.importPptx(blob)
    const blob=await api.exportPptx(p),q=await back(blob)
    const clock=d=>api.motionPlan(d).map(i=>[i.start,i.end,i.key??'',i.relativeTo??''])
    const frames=async d=>{
      const reel=await api.createTimeline(d,{width:1280})
      try{
        return [290,300,500,710,1190,1300].map(ms=>{
          const c=reel.draw(ms).getContext('2d')
          return [c.getImageData(90,390,1,1).data[0],c.getImageData(90,530,1,1).data[0]]
        })
      }finally{reel.dispose?.()}
    }
    const zip=await JSZip.loadAsync(blob),part='ppt/slides/slide1.xml'
    const xml=xmlDoc(await zip.file(part).async('string'))
    const events=Array.from(xml.getElementsByTagNameNS(mainP,'cTn')).filter(ct=>ct.hasAttribute('presetID'))
    const cond=ct=>desc(child(ct,'stCondLst'),'cond')
    const offsets=events.map(ct=>Number(cond(ct).getAttribute('delay')))
    const key=xml.getElementsByTagNameNS(yyNS,'page')[0]
    const record=key.getAttribute('schedule')
    key.removeAttribute('schedule')
    const save=async()=>{
      zip.file(part,new XMLSerializer().serializeToString(xml))
      return zip.generateAsync({type:'blob'})
    }
    const stripped=await back(await save())
    key.setAttribute('schedule',record)
    cond(events[2]).setAttribute('delay','410')
    const changedBlob=await save(),changed=await back(changedBlob)
    const bad=await api.auditRoundTrip(p,changedBlob,{reopen:false})
    const checks=await api.auditRoundTrip(p,blob)
    const invalid=[]
    for(const edit of [
      l=>l[2].animation.relativeTo='no',
      l=>l[0].animation.relativeTo='blink',
      l=>l[1].animation.key='fly',
      l=>l[2].animation.trigger='click',
      l=>{l[1].animation.trigger='click';delete l[1].animation.relativeTo},
      l=>l[0].animation.relativeTo='later',
      l=>l[0].animation.at=2147483647,
      l=>l[2].animation.at=350,
      l=>l[1].morph='token',
      l=>{l[0].animation.relativeTo='delay';l[2].animation.relativeTo=undefined}
    ]){
      const d=structuredClone(p)
      edit(d.slides[0].layers);invalid.push(api.validate(d).join(' · '))
    }
    const h=api.parse('<article><p data-enter="fade" data-trigger="with" data-motion-key="lead" data-duration="240">示例</p><p data-enter="rise" data-trigger="after" data-relative-to="lead" data-delay="40">二</p><p data-enter="move" data-trigger="with" data-start-at="100">三</p></article>')
    const c={name:'重复组件',components:{c:{w:300,h:400,layers:p.slides[0].layers.slice(0,2).map(l=>({...l,morph:undefined}))}},
      slides:[{type:'canvas',layers:['a','b'].map((id,i)=>({type:'use',component:'c',id,x:i*400,y:0,w:300,h:400}))}]}
    const scoped=api.motionPlan(c).map(v=>[v.key,v.relativeTo||''])
    const morph=api.motionGraph(p,1)
    return {before:clock(p),after:clock(q.project),pixels:await frames(p),pixels2:await frames(q.project),offsets,
      stripped:clock(stripped.project),changed:clock(changed.project),warnings:changed.warnings,issues:bad.issues.map(v=>v.code),
      audit:checks.ok,invalid,graph:api.motionGraph(p),morph,html:clock(h),scoped}
  },input)
  assert.deepEqual(result.before,result.after)
  assert.deepEqual(result.offsets,[0,0,300,0,1200])
  assert.deepEqual(result.before.map(v=>v[0]),result.offsets)
  assert.deepEqual(result.stripped.map(v=>v[0]),result.offsets)
  assert.deepEqual(result.changed.map(v=>v[0]),[0,0,410,0,1200])
  assert.equal(result.changed[2][3],'')
  assert.ok(result.warnings.join(' ').includes('参照关系'))
  assert.ok(result.issues.includes('MOTION_CHANGED')&&result.issues.includes('MOTION_REFS_CHANGED'))
  assert.ok(result.audit)
  assert.deepEqual(result.pixels,result.pixels2)
  assert.ok(result.pixels[0][0]===0&&Math.abs(result.pixels[2][0]-128)<=1&&result.pixels[3][0]===255&&result.pixels[4][1]===0&&Math.abs(result.pixels[5][1]-128)<=1)
  assert.deepEqual(result.graph.steps[0].frames,[0,240,300,400,700,1200,1400])
  assert.deepEqual(result.graph.steps[0].groups[0].items.map(v=>v.objectId),['long','quick','simul'])
  assert.deepEqual(result.morph.morph,[{key:'token',fromId:'long',toId:'destination',status:'matched'}])
  assert.deepEqual(result.html.map(v=>v[0]),[0,280,100])
  assert.deepEqual(result.scoped,[['a/fly',''],['b/fly',''],['a/blink','a/fly'],['b/blink','b/fly']])
  assert.ok(result.invalid.every(Boolean),JSON.stringify(result.invalid))
  assert.match(result.invalid[1],/循环依赖/)
  assert.match(result.invalid[4],/跨单击/)
  assert.match(result.invalid[9],/排在当前动效之前/)
  ok('并行分组、相对短动画结束与绝对起点可核对，输出真实时序及两轮回读画面一致，列出 Morph 匹配')
  ok('删除私有标记不改变时序，外部修改 300 → 410 毫秒使旧参照失效，回读优先采用真实时间')
  ok('HTML、嵌套实例和时间轴采用一致的名称规则，循环、跨单击、缺失与越界等 10 类无效输入会被拒绝')
  await page.evaluate(p=>{Yingye.preview(p);choose('follow')},input)
  await exportPptx(page,path.join(dir,'motion.pptx'))
  await page.click('[data-tab=motion]')
  const starts=()=>page.evaluate(()=>Yingye.motionPlan(Yingye.getProject()).map(v=>v.start))
  assert.equal(await page.inputValue('#motionAnchor'),'1')
  await page.selectOption('#motionAnchor','')
  assert.equal((await starts())[2],1260)
  await page.click('#undo')
  assert.equal((await starts())[2],300)
  await page.evaluate(()=>choose('quick'))
  await page.fill('#motionKey','new-anchor');await page.press('#motionKey','Tab')
  assert.equal(await page.evaluate(()=>Yingye.getProject().slides[0].layers[2].animation.relativeTo),'new-anchor')
  const dup=await page.evaluate(()=>{
    removeLayers()
    const kept=Yingye.getProject().slides[0].layers.length
    choose('long');choose('quick',true);choose('follow',true);duplicateLayers()
    const p=Yingye.getProject()
    return {kept,issues:Yingye.validate(p),list:p.slides[0].layers.map(l=>l.animation)}
  })
  assert.equal(dup.kept,5)
  assert.equal(dup.list.length,8)
  assert.deepEqual(dup.issues,[])
  assert.equal(dup.list[7].relativeTo,dup.list[6].key)
  assert.notEqual(dup.list[7].relativeTo,dup.list[2].key)
  ok('动效面板更改计时参照、改名与撤销正确，复制时重接依赖，删除被引用对象前提示')
}).catch(e=>{console.error(e);process.exitCode=1})
