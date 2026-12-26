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
withStudio(vectors).catch(e=>{console.error(e);process.exitCode=1})
