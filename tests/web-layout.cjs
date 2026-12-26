const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {withStudio,exportPptx}=require('../scripts/browser.cjs')
const dir=path.resolve('.build/test/layout')
fs.mkdirSync(dir,{recursive:true})
const ok=s=>console.log('✓',s)
const shape='<svg data-id="vector" style="position:absolute;top:70px;left:50px" width="600" height="240" viewBox="0 0 300 120"><defs><symbol id="icon" viewBox="0 0 20 20"><rect id="box" x="0" y="0" width="20" height="20" fill="currentColor"/><text x="4" y="13" font-size="8" fill="white">Ai</text></symbol><path id="line" d="M0 0H40" stroke="orange" fill="none"/></defs><use data-id="first" href="#icon" x="10" y="10" width="40" height="40" color="#145AEE"/><use href="#icon" x="130" y="10" width="60" height="60" color="green" transform="rotate(30 160 40)"/><use xlink:href="#line" x="100" y="90"/></svg>'
async function vectors(page){
  const result=await page.evaluate(async s=>{
    const api=Yingye
    const p=window.iconDeck=api.parse('<article data-slide="art">'+s+'</article>')
    const l=api.inspectLayout(p),plan=api.planExport(p)
    const blob=await api.exportPptx(p)
    const verified=await api.verifyExport(blob,{plan})
    const zip=await JSZip.loadAsync(blob),xml=await zip.file('ppt/slides/slide1.xml').async('string')
    const back=await api.importPptx(blob)
    const objects=nodesOf(pageAt(back.project,0)).filter(n=>n.layer.type!=='group').map(n=>[n.layer.type,n.layer.color,n.layer.rotate,n.box,n.layer.text])
    const bad=api.parseSVG('<svg width="100" height="80"><defs><g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g><circle id="dupe"/><rect id="dupe"/></defs><use href="https://example.org/a.svg#m"/><use href="#a"/><use href="#dupe"/><use href="#404"/><script>throw Error("unexpected")</script><rect width="20" height="10" onclick="window.changed=true"/></svg>')
    let limited=false
    try{
      const group=n=>'<g id="n'+n+'">'+(n?('<use href="#n'+(n-1)+'"/>').repeat(10):'<rect width="2" height="2"/>')+'</g>'
      api.parseSVG('<svg><defs>'+Array.from({length:7},(_,i)=>group(i)).join('')+'</defs><use href="#n6"/></svg>')
    }catch(e){limited=/20000/.test(e.message)}
    const single=api.parseSVG(s)
    return {errors:verified.errors,objects,paths:(xml.match(/<a:custGeom>/g)||[]).length,pictures:xml.includes('<p:pic>'),
      warnings:bad.warnings,retained:bad.layer.children.length,limited,source:l.sources.find(v=>v.id==='box'),use:l.sources.find(v=>v.id==='first'),
      standalone:single.sources.filter(v=>v.tag==='use').map(v=>v.outputs.length)}
  },shape)
  assert.deepEqual(result.errors,[])
  assert.deepEqual(result.objects.map(o=>o[0]),['path','text','path','text','path'])
  assert.equal(result.paths,3);assert.equal(result.pictures,false)
  assert.equal(result.objects[0][1],'#145AEE');assert.equal(result.objects[2][1],'#008000')
  assert.equal(result.objects[3][2],30);assert.equal(result.objects[3][4],'Ai')
  assert.deepEqual(result.objects[0][3],{x:70,y:90,w:80,h:80})
  assert.ok(Math.abs(result.objects[4][3].x-250)<.01)
  assert.equal(result.source.outputs.length,2)
  assert.equal(result.source.instances.length,2)
  assert.deepEqual(result.standalone,[1,1,1])
  assert.equal(result.use.reference,'html/1/1/1')
  await exportPptx(page,path.join(dir,'symbols.pptx'),'iconDeck')
  ok('内联和独立 SVG 的 symbol、use、xlink、旋转文字与独立颜色展开为原生路径和文本，PPTX 往返可追踪')
  assert.equal(result.retained,1)
  assert.ok(result.limited)
  for(const cause of ['重复','同一文件','成环','缺失','script'])assert.ok(result.warnings.some(msg=>msg.includes(cause)))
  ok('SVG 缺失、重复、循环、外部和超量引用可诊断，其他图形保留，无网络请求')
}
async function typography(page){
  const result=await page.evaluate(async source=>{
    const api=Yingye,p=window.flowDeck=api.parse(source)
    const layout=api.inspectLayout(p),original=layout.elements[0].lines
    const back=await api.importPptx(await api.exportPptx(p))
    const canvas={name:'转换',slides:[api.toCanvas(p,0)]}
    const restored=api.inspectLayout(canvas).elements[0].lines
    canvas.slides[0].layers[0].w=620
    const wide=api.inspectLayout(canvas).elements[0].lines
    const unit=wrapUnits('A（正文），1,234.50% e\u0301 🇨🇳 👩🏽‍💻')
    const measure=api.parse('<article><div style="position:absolute;left:80px;top:64px;width:230px;transform:rotate(15deg);font-size:24px;letter-spacing:2px;line-height:32px;resize:both">中英混排 Mixed Type</div></article>')
    const box=api.inspectLayout(measure).sources[1]
    return {original,restored,wide,unit,box,font:(await api.fontReport(p))[0],pre:layout.elements[1].lines,keep:layout.elements[2].lines,
      upper:layout.elements[3].text,flow:layout.sources[1],back:api.inspectLayout(back.project).elements[0].lines}
  },"<style>.long{font:22px/28px 'Yingye Missing', Arial,sans-serif;width:180px;overflow-wrap:anywhere}p{margin-bottom:20px;}</style><article style=\"padding:36px\"><p data-id=\"mix\" class=\"long\">AI 驱动 <b style=\"color:blue\">混排</b>，不要（拆开括号）。12.50% 和 Supercalifragilistic 👩🏽‍💻</p><p data-id=\"pre\" style=\"white-space:pre-line;font-size:22px\">第一行\n  第二行  <i>Italic</i></p><p data-id=\"stay\" class=\"long\" style=\"word-break:keep-all;overflow-wrap:normal\">InternationalDesign一二三四五六七八</p><div data-id=\"upper\" style=\"text-transform:uppercase\">Hello AI</div></article>")
  assert.deepEqual(result.restored,result.original)
  assert.deepEqual(result.back,result.original)
  assert.ok(result.wide.length<result.original.length)
  assert.equal(result.flow.lines.length,result.original.length)
  assert.equal(result.flow.box.x,36)
  assert.equal(result.flow.font.leading,28)
  assert.equal(result.flow.flow.overflowWrap,'anywhere')
  assert.equal(result.box.box.x,80)
  assert.equal(result.box.font.spacing,2)
  assert.ok(result.box.warnings.some(s=>s.includes('resize')))
  assert.equal(result.box.transform.matrix.length,6)
  assert.ok(result.original.join('').includes('👩🏽‍💻'))
  assert.ok(result.unit.includes('1,234.50%')&&result.unit.includes('e\u0301')&&result.unit.includes('🇨🇳')&&result.unit.includes('👩🏽‍💻'))
  assert.deepEqual(result.pre,['第一行','第二行 Italic'])
  assert.equal(result.upper,'HELLO AI');assert.equal(result.keep.length,1)
  assert.equal(result.font.source,'unavailable')
  assert.ok(result.font.substitutions.some(s=>s.objectId==='mix'&&s.replacement))
  await exportPptx(page,path.join(dir,'flow.pptx'),'flowDeck')
  ok('网页按真实行框测量混排、字距与空白，导出回读逐行相同，修改宽度自动重排，缺字库报告定位到对象')
}
async function flexLayout(page){
  const html=`<article style="padding:40px">
    <section data-id="card" data-name="进度" data-flow data-enter="fade"
      style="display:flex;flex-direction:column;width:560px;height:420px;--space:18px;gap:var(--space);
        background:#dfeeee;border-radius:32px;border:4px solid #127A83;padding:20px 54px;font:25px/34px Arial">
      <p data-id="title">研究进度</p>
      <p style="display:none">隐藏</p>
      <p data-id="body">阶段 <b>01</b></p>
      <div data-id="links" data-flow="fixed" style="display:flex;align-items:center;justify-content:space-between;height:80px;gap:20px">
        <div data-id="left" style="width:88px;height:56px">01</div>
        <div data-id="right" data-href="https://example.org/" style="width:94px;height:56px">02</div>
      </div>
    </section>
    <p data-id="layer-1.2">另一段文字</p>
  </article>`
  const result=await page.evaluate(async source=>{
    const a=Yingye,p=window.flexDeck=a.parse(source),original=JSON.stringify(p)
    const inspect=q=>a.inspectLayout(q)
    const boxes=q=>Object.fromEntries(inspect(q).elements.filter(v=>v.type!=='group').map(v=>[v.id,v.box]))
    const canvas={name:'画布',slides:[a.toCanvas(p,0)]}
    const edited=q=>a.patchElement(q,0,'title',{text:'新的研究标题\n第二行'})
    const fixed=a.parse(source.replaceAll(/ data-flow(?:="fixed")?/g,''))
    const info=inspect(p),card=info.sources.find(s=>s.id==='card')
    const exported=await a.exportPptx(p),back=await a.importPptx(exported),audit=await a.auditRoundTrip(p,exported)
    const rules=q=>inspect(q).elements.filter(v=>v.flow).map(v=>[v.id,v.flow])
    return {original:JSON.stringify(p)===original,issues:info.issues,warnings:info.warnings,card,boxes:boxes(p),fixed:boxes(fixed),
      before:boxes(canvas),after:boxes(edited(canvas)),again:boxes(edited(back.project)),
      rules:rules(p),untagged:rules(fixed),back:rules(back.project),audit:audit.issues,
      animation:inspect(back.project).elements.find(v=>v.id==='card').animation?.type,
      href:inspect(back.project).elements.find(v=>v.id==='right').href,
      attr:a.capabilities().groupFlow.html.attribute}
  },html)
  assert.deepEqual(result.issues,[]);assert.deepEqual(result.warnings,[])
  assert.deepEqual(result.boxes,result.fixed)
  assert.deepEqual(result.boxes,result.before)
  assert.equal(result.attr,'data-flow')
  assert.deepEqual(result.untagged,[])
  assert.ok(result.original)
  assert.equal(result.rules.length,2)
  assert.equal(result.card.flowGroupId,result.rules[0][0])
  assert.notEqual(result.card.flowGroupId,'layer-1.2')
  assert.equal(result.rules[0][1].gap,18)
  assert.equal(result.rules[1][1].justify,'space-between')
  assert.equal(result.rules[1][1].autoHeight,false)
  assert.deepEqual(result.rules,result.back)
  assert.deepEqual(result.audit,[])
  assert.equal(result.animation,'fade')
  assert.equal(result.href,'https://example.org/')
  for(const id of ['body','left','right']){
    assert.equal(result.after[id].y,result.before[id].y+34)
    assert.equal(result.again[id].y,result.after[id].y)
  }
  assert.deepEqual(result.before['card-bg'],result.after['card-bg'])
  await exportPptx(page,path.join(dir,'flex.pptx'),'flexDeck')
  ok('HTML 嵌套 Flex 按需保留组合排版，背景边框不占位，改字可重排，链接、动效和两级规则随 PPTX 回读')
  const cases=await page.evaluate(()=>{
    const report=(css,extra='',value='auto',child='')=>{
      const s='<article><div data-id="parent"><section data-id="stack" data-flow="'+value+'" style="display:flex;flex-direction:column;width:410px;height:300px;gap:12px;'+css+'"><p data-id="top" style="'+extra+'">说明</p>'+child+'</section></div></article>'
      const inspect=html=>Yingye.inspectLayout(Yingye.parse(html))
      const l=inspect(s),original=inspect(s.replace(' data-flow="'+value+'"',''))
      const frames=m=>m.elements.map(v=>[v.id,v.box])
      return {issues:l.issues,warnings:l.sources.find(s=>s.id==='stack').warnings,flows:l.elements.filter(v=>v.flow).map(v=>v.id),
        ids:l.elements.map(v=>v.id),match:JSON.stringify(frames(l))===JSON.stringify(frames(original))}
    }
    return {one:report('line-height:1.32'),painted:report('background:#eee'),fixed:report('','height:100px','fixed'),failures:[
      report('display:grid'),report('flex-wrap:wrap'),report('flex-direction:column-reverse'),report('','margin-top:8px'),
      report('','position:absolute'),report('','height:100px'),report('','','bad'),report('','width:50%'),
      report('','transform:rotate(15deg)'),report('','','auto','<div><p>1</p><p>2</p></div>')]}
  })
  assert.deepEqual(cases.one.flows,['stack'])
  assert.ok(['parent','stack','stack-bg','top'].every(id=>cases.painted.ids.includes(id)))
  assert.deepEqual(cases.fixed.flows,['stack'])
  for(const t of cases.failures){
    assert.deepEqual(t.issues,[]);assert.deepEqual(t.flows,[])
    assert.ok(t.match&&t.warnings.some(s=>s.includes('data-flow')),JSON.stringify(t))
  }
  ok('保留单项、非整数行距和指定框高，遇到换行、定位、Grid 或尺寸不符时按原位输出并定位到 HTML 节点')
}
async function guideExample(page){
  const guide=fs.readFileSync('docs/guide.md','utf8')
  const html=guide.match(/<article data-title="观测日志".*?<\/article>/s)?.[0]
  assert.ok(html,'手册应包含可粘贴的排版示例')
  await page.click('#ai')
  await page.fill('#json',html)
  await page.click('#apply')
  await page.getByText('转为自由画布',{exact:true}).click()
  const view=()=>page.evaluate(()=>{
    const page=Yingye.inspectLayout()
    return {type:Yingye.getProject().slides[0].type,groups:page.elements.filter(l=>l.flow).length,
      body:page.elements.find(l=>l.id==='detail').box.y,title:page.elements.find(l=>l.id==='title').box}
  })
  const state=await view(),box=state.title
  assert.equal(state.groups,1)
  assert.equal(state.type,'canvas')
  const r=await page.locator('#stage').boundingBox()
  await page.mouse.dblclick(r.x+(box.x+40)*r.width/1280,r.y+(box.y+box.h/2)*r.height/720)
  assert.equal(await page.inputValue('#inlineEdit'),'潮汐观测')
  await page.fill('#inlineEdit','北湾日志\n潮汐观测')
  await page.locator('#inlineEdit').blur()
  assert.equal((await view()).body-state.body,76)
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#download')])
  const file=path.join(dir,'guide-flex.pptx')
  await download.saveAs(file)
  const reopened=await page.evaluate(async bytes=>{
    const a=Yingye,{project:p}=await a.importPptx(new Blob([new Uint8Array(bytes)]))
    const title=a.inspectLayout(p).elements.find(e=>e.id==='title')
    const updated=a.patchElement(p,0,'title',{text:'潮汐观测'})
    return {text:title.text,body:a.inspectLayout(updated).elements.find(e=>e.id==='detail').box.y}
  },Array.from(fs.readFileSync(file)))
  assert.deepEqual(reopened,{text:'北湾日志\n潮汐观测',body:state.body})
  await page.click('#undo')
  assert.deepEqual(await view(),state)
  await page.click('#undo')
  assert.equal((await view()).type,'html')
  ok('手册 HTML 可从 AI 设计转为自由画布，双击标题改成两行后正文下移 76 像素，可下载 PPTX 和撤销回源码')
}
async function decomposition(page){
  const result=await page.evaluate(async({card,projection})=>{
    const api=Yingye,p=api.parse(card)
    const complex=api.parse(card.replace('background:#6fdac8','background:linear-gradient(135deg,#6fdac8,#ffaa11)'))
    complex.slides[0].id='complex'
    const panel=api.parse(projection).slides[0]
    panel.interactions=[{id:'go',on:{event:'click',sourceId:'src'},mode:'once',effects:[{targetId:'text',type:'fade'}]}]
    p.slides.push(complex.slides[0],panel)
    p.delivery={requires:[{slideId:'cover',objectId:'headline',ability:'editText'},{slideId:'cover',objectId:'jump',ability:'jump'},
      {slideId:'one',objectId:'src',ability:'click'},{slideId:'one',objectId:'text',ability:'editText'}]}
    window.cards=p
    const original=JSON.stringify(p)
    const plan=api.planExport(p),file=await api.exportPptx(p)
    const audit=await api.verifyExport(file,{plan}),back=await api.importPptx(file)
    const zip=await JSZip.loadAsync(file)
    const checks=[]
    for(const i of [0,2,3]){
      const xml=await zip.file('ppt/slides/slide'+(i+1)+'.xml').async('string')
      const layers=api.inspectLayout(back.project,i).elements
      const comparison=await api.compareExport(p,i,await api.renderSlide(back.project,i))
      checks.push({images:(xml.match(/<p:pic>/g)||[]).length,paths:(xml.match(/<a:custGeom>/g)||[]).length,mae:comparison.mae,
        ids:layers.map(l=>[l.id,l.type,l.jump||'']),errors:api.validate(back.project),triggers:back.project.slides[i].interactions})
    }
    return {checks,untouched:original===JSON.stringify(p),errors:audit.errors}
  },{card:"<article data-slide=\"cover\"><div data-id=\"card\" style=\"position:absolute;top:72px;left:80px;width:500px;height:320px;overflow:hidden;background:#eaf1fd;border-radius:30px\"><div data-id=\"circle\" style=\"background:#6fdac8;position:absolute;top:-90px;right:-50px;width:240px;height:240px;border-radius:50%\"></div><h2 data-id=\"headline\" style=\"position:absolute;top:70px;left:44px;width:300px\">Editable</h2><span data-id=\"jump\" data-jump=\"next\" style=\"position:absolute;left:44px;top:180px\">下一页</span></div></article><article data-slide=\"next\"><h1>Next</h1></article>",projection:"<article data-slide=\"one\" style=\"perspective:900px\"><div data-id=\"panel\" style=\"position:absolute;left:220px;top:120px;width:420px;height:320px;background:#ABCDEF;transform:rotateY(24deg) skewY(-8deg)\"><div data-id=\"src\" style=\"position:absolute;left:20px;top:28px;width:100px;height:100px;background:#C83532;border-radius:50%\"></div><div data-id=\"text\" style=\"position:absolute;left:48px;top:204px;width:300px;font-size:22px\">项目文字</div></div></article>"})
  assert.deepEqual(result.errors,[]);assert.equal(result.untouched,true)
  const [solid,gradient,projection]=result.checks
  assert.equal(solid.images,0);assert.equal(solid.paths,1)
  assert.equal(gradient.images,1)
  for(const report of [solid,gradient]){
    assert.deepEqual(report.errors,[])
    assert.ok(report.mae<.45,report.mae)
    assert.deepEqual(report.ids.find(a=>a[0]==='jump'),['jump','text','next'])
    assert.deepEqual(report.ids.find(a=>a[0]==='headline'),['headline','text',''])
  }
  assert.equal(projection.images,0);assert.equal(projection.paths,2)
  assert.equal(projection.triggers[0].on.sourceId,'src')
  assert.equal(projection.triggers[0].effects[0].targetId,'text')
  assert.deepEqual(projection.ids.find(a=>a[0]==='text'),['text','text',''])
  await exportPptx(page,path.join(dir,'cards.pptx'),'cards')
  ok('圆角容器保留标题和跳转，纯色装饰裁为可改路径，渐变仅局部转图，回读像素平均误差均小于 0.45')
  ok('透视组合投影为独立矢量和近似旋转文本，触发源与目标的引用保持一致')
}
async function clippedPhotos(page){
  const data=await page.evaluate(async()=>{
    const api=Yingye
    const radii=['0','32px','50%','24px 94px 0 24px / 45px 110px 0 64px']
    const cards=radii.map((radius,i)=>'<div data-id="card'+i+'" style="position:absolute;overflow:hidden;left:'+
      (40+i%2*615)+'px;top:'+(45+Math.floor(i/2)*330)+'px;width:520px;height:275px;border-radius:'+radius+'">'+
      '<img data-id="pic'+i+'" src="lake" style="position:absolute;width:640px;height:310px;left:-90px;top:-18px;object-fit:cover;object-position:25% 75%"></div>')
    const p=api.parse('<article data-slide="cards">'+cards.join('')+'</article>')
    const sample=api.toCanvas(p,0)
    // A different child coordinate system, unequal picture and frame sizes,
    // and a noncentral contain fit exercise both axes of the local transform.
    p.slides.push({type:'canvas',id:'rotated',layers:[
      {id:'frame',type:'group',x:110,y:110,w:620,h:410,viewW:460,viewH:300,clip:true,radius:56,children:[
        {type:'image',id:'portrait',src:'lake',fit:'contain',x:-86,y:-100,w:620,h:560,rotate:17,flipV:true,focusY:.4,alt:'photo',jump:'cards'}
      ]},
      {id:'second',type:'group',x:820,y:110,w:380,h:390,clip:true,radius:30,children:[
        {type:'image',id:'crop',src:'lake',x:-44,y:-65,w:490,h:510,mask:'ellipse',flipH:true,
          crop:{left:.06,top:.1,right:.18,bottom:.13},animation:{type:'fade'}}
      ]}
    ]})
    p.delivery={requires:[...radii.map((_,i)=>({slideId:'cards',objectId:'pic'+i,ability:'replaceImage'})),
      {slideId:'rotated',objectId:'portrait',ability:'replaceImage'},{slideId:'rotated',objectId:'portrait',ability:'jump'},
      {slideId:'rotated',objectId:'crop',ability:'animate'}]}
    const stable=JSON.stringify(p)
    const plan=api.planExport(p),blob=await api.exportPptx(p),back=(await api.importPptx(blob)).project
    const zip=await JSZip.loadAsync(blob),part='ppt/slides/slide1.xml'
    const doc=xmlDoc(await zip.file(part).async('string')),pictures=Array.from(doc.getElementsByTagNameNS(mainP,'pic'))
    const checks=[]
    for(const i of [0,1]){
      const result=await api.compareExport(p,i,await api.renderSlide(back,i))
      checks.push([result.mae,result.changedRatio])
    }
    const report=await api.auditRoundTrip(p,blob),media=Object.keys(zip.files).filter(n=>/^ppt\/media\/.+/.test(n))
    const original='data:image/jpeg;base64,'+await zip.file(media[0]).async('base64')===photos.lake
    const custom=pictures.every(pic=>desc(pic,'custGeom'))
    const rect=desc(pictures[0],'srcRect')
    for(const side of ['l','t','r','b'])rect.setAttribute(side,side==='l'?'12000':'0')
    const point=desc(desc(pictures[1],'custGeom'),'pt')
    point.setAttribute('x',String(num(point,'x')+100000))
    zip.file(part,xmlSerializer.serializeToString(doc))
    const changed=await zip.generateAsync({type:'blob'}),edited=(await api.importPptx(changed)).project
    const diff=await api.auditRoundTrip(p,changed,{reopen:false})
    const invalid=structuredClone(sample)
    invalid.layers.find(l=>l.id==='card2').clipRadii=[[20,30]]
    const broken=api.validate({name:'invalid',slides:[invalid]})
    const visual=api.planExport(p,{mode:'visual'})
    const explicit=structuredClone(p)
    explicit.slides[1].layers[0].children[0].exportAs='image'
    window.clipProject=p
    return {checks,original,unchanged:stable===JSON.stringify(p),custom,count:pictures.length,files:media.length,
      issues:report.issues.filter(i=>i.code!=='APPROXIMATION'),ok:report.ok,features:plan.pages[0].objects.filter(v=>v.features.includes('replaceImage')).length,
      rotatedWarning:plan.diagnostics.some(i=>i.objectId==='portrait'&&i.message.includes('旋转蒙版')),
      focus:byId(back.slides[0].layers,'pic0').focusX,edited:byId(edited.slides[0].layers,'pic0').crop,
      changed:diff.issues.map(v=>[v.code,v.objectId]),corners:sample.layers.find(l=>l.id==='card3').clipRadii,
      invalid:broken.length,visual:visual.canExport,forced:api.planExport(explicit).canExport}
  })
  assert.ok(data.ok&&data.unchanged&&data.original&&data.custom&&data.rotatedWarning)
  assert.equal(data.count,4);assert.equal(data.features,4);assert.equal(data.files,1)
  assert.equal(data.focus,.25);assert.equal(data.edited.left,.12)
  assert.deepEqual(data.corners,[[24,45],[94,110],[0,0],[24,64]])
  assert.ok(data.invalid&&!data.visual&&!data.forced)
  assert.deepEqual(data.issues,[])
  assert.ok(data.checks.every(([mae,ratio])=>mae<.1&&ratio<.002),JSON.stringify(data.checks))
  for(const [kind,id] of [['PICTURE_CROP_CHANGED','pic0'],['PICTURE_MASK_CHANGED','pic1']])
    assert.ok(data.changed.some(([k,v])=>k===kind&&v===id),JSON.stringify(data.changed))
  await exportPptx(page,path.join(dir,'clip-photos.pptx'),'clipProject')
  ok('网页矩形、圆角、椭圆与非对称圆角容器输出可替换图片，六个对象共用一份原图，保留取景、翻转、动效和跳转')
  ok('两轮核对保留图片蒙版，外部修改取景范围和路径可分别定位，明确要求可替换时拒绝转图')
  await page.evaluate(()=>{Yingye.preview(clipProject,1);choose('frame')})
  await page.selectOption('#groupClip','ellipse')
  assert.deepEqual(await page.evaluate(()=>slideNow().layers[0].clipRadii),Array(4).fill([230,150]))
  await page.selectOption('#groupClip','custom')
  await page.getByLabel('左上 横向',{exact:true}).fill('38')
  assert.equal(await page.evaluate(()=>slideNow().layers[0].clipRadii[0][0]),38)
  await page.click('#undo')
  assert.equal(await page.evaluate(()=>slideNow().layers[0].clipRadii[0][0]),24)
  ok('编辑器按组合内部坐标建立椭圆和分角裁剪，支持撤销')
}
async function canvasHits(page){
  const info=await page.evaluate(async()=>{
    const p={name:'取景与选中',slides:[
      {type:'canvas',id:'source',advanceOnClick:false,layers:[
        {type:'text',id:'behind',x:0,y:0,w:840,h:550,text:'双击这里修改文字'},
        {type:'group',id:'outer',x:100,y:100,w:200,h:200,clip:true,radius:100,flipH:true,children:[
          {type:'group',id:'inner',x:-20,y:0,w:260,h:170,clip:true,children:[
            {type:'image',id:'lake',src:'lake',x:-180,y:-110,w:710,h:520,jump:'dest'}
          ]}
        ]},
        {type:'image',id:'film',src:'lake',fit:'contain',x:500,y:40,w:320,h:480,jump:'dest'},
        {type:'group',id:'locked',x:870,y:66,w:300,h:100,locked:true,children:[
          {id:'label',type:'text',x:0,y:0,w:200,h:40,text:'锁定组合',jump:'dest'}
        ]}
      ]},{id:'dest',type:'canvas',layers:[]}
    ]}
    Yingye.preview(p)
    await readyImages(activePage.layers)
    const cases=[[105,105],[202,206],[190,285],[470,100],[630,76],[642,290],[951,75]]
    const ids=cases.map(([x,y])=>hitTest({x,y},true)??null)
    await present(0)
    const r=screenCanvas.getBoundingClientRect()
    const clicks=cases.map(([x,y])=>actionUnder({clientX:r.x+x*r.width/W,clientY:r.y+y*r.height/H})?.id??null)
    viewer.close()
    return {ids,clicks}
  })
  assert.deepEqual(info.ids,['behind','lake','behind','behind','behind','film',null])
  assert.deepEqual(info.clicks,[null,'lake',null,null,null,'film','label'])
  const r=await page.locator('#stage').boundingBox()
  await page.mouse.dblclick(r.x+105*r.width/1280,r.y+105*r.height/720)
  assert.equal(await page.inputValue('#inlineEdit'),'双击这里修改文字')
  assert.equal(await page.isVisible('#inlineEdit'),true)
  await page.keyboard.press('Escape')
  ok('嵌套裁剪、翻转与适应框留白不遮挡下层编辑，锁定组合的子项只在放映时可点击')
}
withStudio(async page=>{await vectors(page);await typography(page);await flexLayout(page);await guideExample(page);await decomposition(page);await clippedPhotos(page);await canvasHits(page)}).catch(e=>{console.error(e);process.exitCode=1})
