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
withStudio(async page=>{await vectors(page);await typography(page);await decomposition(page)}).catch(e=>{console.error(e);process.exitCode=1})
