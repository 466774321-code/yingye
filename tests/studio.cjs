const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const JSZip=require('jszip')
const {withStudio,exportPptx,writeBlob}=require('../scripts/browser.cjs')
const out=path.resolve(__dirname,'../.build/test')
fs.mkdirSync(out,{recursive:true})
const file=s=>path.join(out,s)
function ok(condition,label){assert.ok(condition,label);console.log('✓',label)}

async function ui(page){
  const run=fn=>page.evaluate(fn)
  const click=id=>page.locator('#'+id).click()
  const get=()=>page.evaluate(()=>Yingye.getProject().slides[0].layers)
  await click('file');await click('newDeck')
  await click('addText')
  await page.getByLabel('文字',{exact:true}).first().fill('光影')
  ok((await get())[0].text==='光影','插入并修改文本')
  const frame=await page.locator('#stage').boundingBox()
  const x=frame.x+frame.width*.39,y=frame.y+frame.height*.49
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-100,y-70,{steps:6});await page.mouse.up()
  const moved=(await get())[0]
  ok(moved.x<285&&moved.y<245,'指针拖动和缩放坐标')
  await click('undo')
  assert.equal((await get())[0].x,405)
  await click('redo')
  assert.equal((await get())[0].x,moved.x)
  await page.locator('[data-menu="shapes"]').click()
  await page.locator('[data-shape="round"]').click()
  await page.keyboard.press('Control+a');await page.keyboard.press('Control+g')
  ok((await get())[0].children?.length===2,'多选与组合')
  await page.keyboard.press('Control+Shift+g')
  const unpacked=await get()
  ok(unpacked.length===2&&Math.abs(unpacked[0].x-moved.x)<.05,'拆组保持位置')
  await click('copy');await click('up');await click('down');await click('delete')
  ok(await run(()=>Yingye.getProject().slides.length===1),'页面复制、排序与删除')
  await click('ai')
  await page.fill('#json','<article style="background:#1248ae;padding:64px;color:white"><h1>导入测试</h1></article>')
  await click('apply')
  await page.getByText('转为自由画布',{exact:true}).click()
  ok((await get()).some(l=>l.text==='导入测试'),'HTML 转可编辑图层')
  await click('undo')
  ok(await run(()=>Yingye.getProject().slides[0].type==='html'),'撤销转换可恢复 HTML')
  await page.locator('[data-tab="review"]').click()
  await page.locator('.stat').waitFor()
  await click('present')
  await page.waitForSelector('#presentation[open]')
  await page.keyboard.press('Escape')
  await page.locator('#presentation[open]').waitFor({state:'hidden'})
  await click('file');await click('sampleDesign')
  await click('present')
  await page.waitForSelector('#presentation[open]')
  await page.keyboard.press('ArrowRight')
  await page.locator('#counter').filter({hasText:/^2/}).waitFor()
  await page.keyboard.press('Escape')
  await page.locator('#presentation[open]').waitFor({state:'hidden'})
  ok(true,'放映、下一页与退出')
  await page.screenshot({path:file('界面.png')})
  await page.setViewportSize({width:390,height:844})
  const overflow=await run(()=>document.documentElement.scrollWidth-window.innerWidth)
  ok(overflow<2,'移动端无横向溢出')
  await page.setViewportSize({width:1440,height:900})
  const ready=page.waitForEvent('download')
  await click('download')
  const download=await ready
  await download.saveAs(file('design.pptx'))
  ok(fs.statSync(file('design.pptx')).size>7000,'界面导出实际 PPTX')
  const transfer=page.waitForEvent('download')
  await click('file');await click('save')
  await (await transfer).saveAs(file('design.json'))
  await click('file');await click('newDeck')
  await click('file')
  const chooser=page.waitForEvent('filechooser')
  await click('openFile');await (await chooser).setFiles(file('design.json'))
  await page.getByTitle('光的轨迹',{exact:true}).first().waitFor()
  ok(await run(()=>Yingye.getProject().slides.length===4),'保存并重新打开工程')
  await click('ai')
  await page.fill('#json',JSON.stringify({patches:[{index:0,id:'title',changes:{text:'轨迹'}}]}))
  await click('patch')
  await page.locator('#patchReview[open]').waitFor()
  ok((await get()).find(l=>l.id==='title').text==='光的轨迹','旧格式修改先预览，确认前不替换项目')
  await click('patchAccept')
  await page.locator('#patchReview[open]').waitFor({state:'hidden'})
  ok((await get()).find(l=>l.id==='title').text==='轨迹','界面应用局部修改')
  await click('undo')
  ok((await get()).find(l=>l.id==='title').text==='光的轨迹','局部修改整体撤销')
}
async function model(page){
  const result=await page.evaluate(async()=>{
    const checked=[]
    function check(p,label){if(!p) throw Error(label);checked.push(label)}
    const api=window.Yingye
    const input=api.parse('<article data-notes="文字 &amp; 演示" style="padding:64px;background:linear-gradient(117deg,#12151E 0%,#154080 58%,#5030fd 100%);color:white"><h1 data-id="headline">Hello <span style="color:orange">设计</span></h1><svg width="230" height="160" viewBox="0 0 230 160"><defs><linearGradient id="x"><stop offset="0%" stop-color="#ffffbb"/><stop offset="100%" stop-color="#22aaff"/></linearGradient></defs><path fill="url(#x)" stroke="#fff" stroke-width="6" d="M 0 130 Q 84 0 154 70 T 225 110Z"/></svg><div data-id="box" data-enter="fade" data-morph="card" style="position:absolute;top:90px;left:625px;background:#123abc;width:460px;height:270px;transform:rotate(12deg);border:2px solid #eeffff;box-shadow:0 8px 15px rgba(0,0,0,.2);border-radius:20px"></div></article>')
    const errors=api.validate(input)
    check(!errors.length,'网页解析 '+errors.join())
    const scene=api.toCanvas(input,0)
    check(scene.layers[0].gradient.stops[1].at===.58,'渐变保留非均匀色标')
    check(scene.layers[1].runs.length===2&&scene.layers[1].runs[1].color==='#ffa500','HTML 内联富文本')
    check(scene.layers[2].children[0].gradient.stops.length===2,'SVG 渐变')
    const box=scene.layers.find(l=>l.id==='box')
    check(box.radius===20&&Math.abs(box.rotate-12)<.01&&box.shadow.y===8&&box.stroke.width===2,'CSS 旋转、阴影与圆角')
    const changed=api.patchElement(input,0,'box',{x:510})
    check(changed.slides[0].layers.find(l=>l.id==='box').x===510&&input.slides[0].type==='html','纯函数局部修改保留原始项目')
    const next=api.applyPatches(input,[{index:0,id:'box',changes:{x:471}},{index:0,id:'headline',changes:{text:'Hello'}}])
    check(next.slides[0].layers[1].text==='Hello'&&next.slides[0].layers[3].x===471,'跨对象批量修改')
    let failed=false
    try{api.applyPatches(next,[{index:0,id:'box',changes:{x:100}},{index:0,id:'missing',changes:{x:0}}])}catch{failed=true}
    check(failed&&next.slides[0].layers[3].x===471,'批量修改失败时保留原稿')
    const bundle=await JSZip.loadAsync(await api.feedbackBundle(input))
    check(!!bundle.file('slides/01.png')&&!!bundle.file('AI.txt')&&!!bundle.file('overview.png')&&!!bundle.file('inspect.json'),'AI 反馈包包含总览、逐页图片、诊断及修改说明')
    const geometry=api.parseSVG('<svg viewBox="0 0 48 48"><g transform="translate(2 0)"><circle cx="23" cy="23" r="20" fill="#ddd"/><path d="M3 24h9a12 8 30 0 0 24 4v3" stroke="#000" fill="none"/></g></svg>').layer
    check(geometry.children[0].children[1].d.includes('C'),'SVG 圆弧转换为三次贝塞尔')
    const styled=api.parse('<style>:root{--accent:#ffbb44}.hero{font-size:82px;color:var(--accent)}.box{width:100px;height:90px;background:var(--accent);transform:skewX(30deg)}</style><article><div class="hero">标题</div><div class="box"></div></article>')
    const styledLayers=api.toCanvas(styled,0).layers
    check(styledLayers.length===2&&styledLayers[0].size===82&&styledLayers[1].color==='#ffbb44'&&api.getEditability(styled).native===2,'共用 CSS 类、变量与原生倾斜形状')
    const spaces=api.parse('<article><p style="white-space:nowrap">广角　　长焦&nbsp;半角</p></article>')
    check(!api.warnings(spaces).length&&api.toCanvas(spaces,0).layers[0].text==='广角　　长焦\u00a0半角','HTML 全角空格与不换行空格')
    const perspective=api.parse('<article style="background:#ddd;perspective:900px"><div data-id="a" style="position:absolute;left:80px;top:150px;width:520px;height:210px;transform:rotateY(26deg) skewY(-10deg);background:radial-gradient(circle at 25% 20%,#fec,#3dc7ff);border-radius:24px"></div><div data-id="b" style="position:absolute;left:640px;top:210px;width:480px;font-size:52px;transform:rotate(-8deg)">透视测试</div></article>')
    check(api.getEditability(perspective).raster===1&&api.getEditability(perspective,'edit').approx===1,'局部转图与编辑优先')
    const picture=await api.renderSlide(perspective,0)
    check((await api.compareExport(perspective,0,picture)).meanError===0,'相同图像回读差异为零')
    const pair={type:'image',resolved:picture,morph:'photo',fit:'fill',x:10,y:30,w:1280,h:720,rotate:0,opacity:1}
    const imgMap=await readyImages([pair])
    const zoomed=morphLayer(pair,{...pair,crop:{left:.4,right:.2,top:.5,bottom:.2}},.5,imgMap,imgMap)
    check(zoomed.crop.left===.2&&zoomed.crop.top===.25&&zoomed.h===720,'平滑切换时插值可逆裁剪区域')
    const conflict={name:'check',slides:[{type:'canvas',layers:[
      {id:'t',type:'text',x:55,y:40,w:240,h:16,size:64,text:'重叠',color:'#FAFAFA'},
      {id:'u',type:'text',x:60,y:44,w:240,h:100,size:60,text:'重叠'},
    ]}]}
    const problems=(await api.review(conflict)).pages[0].problems
    check(['overlap','text','contrast'].every(k=>problems.some(a=>a.type===k)),'诊断低对比文字、重叠与溢出')
    check(api.validate({name:'a',slides:[{type:'canvas',layers:[box,box]}]}).length>0,'拒绝重复 ID')
    const glass=api.parse('<article style="background:#121230"><div style="position:absolute;left:20px;top:20px;width:420px;height:180px;padding:35px;overflow:hidden;border-radius:22px;backdrop-filter:blur(12px);background:#fff4;color:white">玻璃效果</div></article>')
    check(api.getEditability(glass).raster===1&&api.inspectLayout(glass).elements.find(v=>v.type==='text').kind==='native','毛玻璃的文字独立保留')
    const invalid=[{type:'text',text:'X',size:-1},{type:'rect',gradient:{stops:[]}},{type:'image',src:'missing'},{type:'path',d:'unknown'},{type:'table',rows:[[1,2],[3]]},{type:'group',children:null}]
    check(invalid.every(l=>api.validate({name:'a',slides:[{type:'canvas',layers:[{x:5,y:5,w:32,h:32,...l}]}]}).length>0),'拒绝无效图层并定位到页')
    check(!(await api.review(designStudy)).pages.flatMap(s=>s.problems).length,'出血标记对组合内子对象有效')
    const wave='data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQQAAACAgICA'
    const poster=(await api.renderSlide(input,0,{width:200}))
    const a={type:'canvas',transition:'morph',layers:[
      {type:'rect',id:'aa',morph:'card',x:40,y:50,w:200,h:100,color:'#372ABA',animation:{type:'rise',trigger:'with'}},
      {type:'ellipse',id:'bb',x:520,y:50,w:200,h:100,gradient:{type:'radial',colors:['#ffeaee','#5522aa']},animation:{type:'zoom'}},
      {type:'line',x:0,y:0,w:1,h:1,from:'aa',to:'bb',stroke:{color:'#5214ce',width:5}},
      {type:'table',x:150,y:260,w:520,h:240,rows:[['分类','数据'],['A',564],['B',302]]},
      {type:'image',x:725,y:220,w:480,h:480,src:'lake',radius:40},
      {type:'formula',formula:'x=\\frac{a^2}{\\sqrt{b}}',x:150,y:520,w:480,h:160,size:64}
    ]}
    input.slides.push(a,perspective.slides[0],{type:'canvas',transition:'push',layers:[
      {type:'chart',chartType:'line',x:60,y:40,w:560,h:340,data:[['A',1,4],['B',2,4],['C',6,-1]],size:20},
      {type:'chart',chartType:'pie',x:690,y:40,w:480,h:340,data:[['A',1],['B',2],['C',6]],size:18},
      {type:'media',src:wave,poster,x:70,y:450,w:384,h:216},
      {type:'image',src:'lake',x:580,y:450,w:384,h:216,mask:'ellipse'}
    ]})
    input.slides[2].html=input.slides[2].html.replace('</article>','<div style="position:absolute;left:150px;top:475px;width:420px;height:124px;transform:skew(-25deg);background:#5746de;border-radius:12px"></div></article>')
    window.testDeck=input
    input.master=[{type:'text',id:'footer',text:'映页母版',x:24,y:675,w:215,h:36,size:18,color:'#797A8F'}]
    input.slides[0].master=false
    input.design={tokens:{accent1:'#156AAB'}}
    window.legacyStory=demo
    window.legacyLaunch=launch
    const a1=await api.importPptx(await api.exportPptx(input))
    check(a1.project.master[0].text==='映页母版'&&a1.project.slides[0].master===false&&a1.project.design.tokens.accent1==='#156AAB','母版与主题色回读')
    check(a1.project.slides[1].layers.some(t=>t.type==='table'),'原生表格可回读')
    check(a1.project.slides[1].layers.some(t=>t.type==='formula'&&t.formula.includes('sqrt')),'原生公式可回读')
    check(a1.project.slides.at(-1).layers.filter(t=>t.type==='chart').length===2,'折线和饼图回读')
    check(a1.project.slides.at(-1).layers.some(t=>t.type==='media'),'音频回读')
    const component={name:'品牌',design:{tokens:{brand:'#163695'}},components:{label:{w:200,h:100,layers:[{type:'text',id:'title',x:0,y:0,w:180,h:80,color:'$brand',text:'复用'}]}},slides:[{type:'canvas',layers:[{id:'a',type:'use',component:'label',x:0,y:0,w:400,h:200},{id:'b',type:'use',component:'label',x:520,y:0,w:400,h:200}]}]}
    check(!api.validate(component).length&&api.toCanvas(component,0).layers[1].children[0].color==='#163695','设计变量与可复用组件')
    return checked
  })
  for(const item of result) console.log('✓',item)
  for(const [key,fileName] of [['testDeck','features'],['legacyStory','story'],['legacyLaunch','launch']]){
    await exportPptx(page,file(fileName+'.pptx'),key)
    await writeBlob(page,file(fileName+'.png'),k=>Yingye.renderOverview(window[k],{width:400,columns:2}),key)
  }
}
async function packages(){
  const unpack=async name=>JSZip.loadAsync(fs.readFileSync(file(name+'.pptx')))
  const zip=await unpack('features')
  const xml=await zip.file('ppt/slides/slide1.xml').async('string')
  const master=await zip.file('ppt/slideMasters/slideMaster1.xml').async('string')
  ok(master.includes('映页母版')&&xml.includes('showMasterSp="0"')&&!xml.includes('映页母版'),'共享对象写入真正的幻灯片母版')
  for(const chart of zip.file(/^ppt\/charts\/chart\d+\.xml$/)){
    const data=await chart.async('string')
    if(data.includes('<c:lineChart>')) ok(data.includes('<c:grouping val="standard"')&&!data.includes('invertIfNegative'),'折线图结构')
  }
  ok(xml.includes('<a:custGeom>')&&xml.includes('<a:quadBezTo>')&&xml.includes('pos="58000"')&&xml.includes('<a:outerShdw')&&xml.includes('roundRect'),'原生曲线、渐变、阴影、圆角')
  ok(xml.includes('p:animEffect')&&xml.includes('!!card'),'原生淡入与命名')
  const second=await zip.file('ppt/slides/slide2.xml').async('string')
  ok(['p159:morph','<a:tbl>','<a:srcRect','<p:cxnSp>','<m:oMath>','<p:animScale','<p:anim '].every(s=>second.includes(s)),'平滑切换、表格、可逆裁剪、连接线、公式与动效')
  const third=await zip.file('ppt/slides/slide3.xml').async('string')
  ok(third.includes('<p:pic>')&&third.includes('透视测试')&&third.includes('<a:custGeom>'),'仅透视对象栅格化，邻近文字原生保留')
  const design=await unpack('design')
  const first=await design.file('ppt/slides/slide1.xml').async('string')
  ok((first.match(/<a:custGeom>/g)||[]).length===78&&first.includes('<p:grpSp>'),'78 条原生曲线和组合')
  const story=await unpack('story')
  const pics=story.file(/^ppt\/media\//)
  ok(pics.length===3&&pics.every(p=>p.name.endsWith('.jpeg'))&&fs.statSync(file('story.pptx')).size<1600000,'原图直接嵌入，无 PNG 膨胀')
  ok(story.file(/\.xlsx$/).length===1,'原生图表工作簿')
  const launch=await unpack('launch')
  ok(launch.file(/\.glb$/).length===1&&(await launch.file('ppt/slides/slide2.xml').async('string')).includes('<am3d:model3d'),'GLB 原生模型及兼容预览')
  for(const pkg of [zip,story,launch,design]){
    for(const part of pkg.file(/\.rels$/)){
      const rel=await part.async('string')
      assert.ok(!/TargetMode="External"/.test(rel))
      const base=path.posix.dirname(path.posix.dirname(part.name))
      for(const [_,target] of rel.matchAll(/Target="([^"]+)"/g)){
        const ref=target.startsWith('/')?target.slice(1):path.posix.normalize(path.posix.join(base,target))
        assert.ok(pkg.file(ref),'缺少 '+ref)
      }
    }
  }
  ok(true,'所有关系指向包内有效部件')
}
async function autoMediaChecks(page){
  const wav=Buffer.alloc(44+16000)
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8)
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22)
  wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28)
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(16000,40)
  for(let i=0;i<8000;i++)wav.writeInt16LE(Math.round(20120*Math.sin(2*Math.PI*440*i/16000)),44+2*i)
  const result=await page.evaluate(async({src,clip})=>{
    const c=canvasOf(60,60),g=c.getContext('2d')
    g.fillStyle='#44AA77';g.fillRect(0,0,60,60)
    const tone={id:'beep',type:'media',src,poster:c.toDataURL(),x:30,y:30,w:80,h:80,autoplay:true,volume:.5,mediaDelay:140}
    const wave=await Yingye.waveform(src,{id:'wave',bars:96,w:640,h:110})
    if(wave.layer.id!=='wave')throw Error('需要保留作者指定的波形对象 ID')
    const p={name:'音视频自动播放',slides:[{type:'canvas',advance:120,bg:'#030414',layers:[tone,wave.layer]}]}
    const a=await Yingye.createTimeline(p,{width:320})
    const pcm=await audioMix(a)
    const samples=pcm.getChannelData(0)
    const peak=(start,end)=>Math.max(...samples.slice(Math.round(start*44.1),Math.round(end*44.1)).map(v=>Math.abs(v)))
    const report={peak:peak(142,621),quiet:peak(5,130),bars:wave.layer.d.split('M').length-1,duration:a.duration}
    a.dispose()
    const manual=window.manualFilm={name:'手动音频',slides:[
      {type:'canvas',title:'延时播放',layers:[{...tone,autoplay:false}]},
      {type:'canvas',title:'定时停留',advance:260,layers:[]}
    ]}
    report.modes=[]
    for(const mediaMode of ['auto','all','poster']){
      const f=await Yingye.createTimeline(manual,{width:320,hold:120,mediaMode})
      report.modes.push([f.duration,f.tracks.length,f.chapters[1].title])
      f.dispose()
    }
    const movie=await Yingye.exportMovie(p,{width:480,fps:24})
    const bytes=new Uint8Array(await movie.arrayBuffer())
    report.sound=new TextDecoder().decode(bytes).includes('A_OPUS')
    window.mixExport=movie
    if(document.createElement('video').canPlayType('video/mp4;codecs="avc1.42E01E"')){
      const video={...tone,src:clip,x:0,y:0,w:1280,h:720}
      const second={type:'canvas',advance:0,layers:[video]}
      const b=await Yingye.createTimeline({name:'视频定位',slides:[second]},{width:320})
      const pix=[]
      for(const ms of [50,235,490,235]){
        const canvas=await b.seek(ms)
        pix.push(Array.from(canvas.getContext('2d').getImageData(155,91,1,1).data))
      }
      report.pixels=pix
      b.dispose()
      p.slides.push(second)
    }
    window.autoP=p
    const back=(await Yingye.importPptx(await Yingye.exportPptx(p))).project
    const t=back.slides[0].layers[0]
    report.result=[t.autoplay,t.mediaDelay,t.volume]
    return report
  },{src:'data:audio/wav;base64,'+wav.toString('base64'),clip:'data:video/mp4;base64,'+fs.readFileSync(path.join(__dirname,'clip.mp4'),'base64')})
  ok(result.bars===96&&result.duration===760&&result.peak>.28&&result.peak<.34&&result.quiet===0,'PCM 采样、矢量波形、自动音频延迟和音量')
  ok(result.sound,'WebM 文件包含 Opus 音轨')
  assert.deepEqual(result.modes,[[380,0,'定时停留'],[1020,1,'定时停留'],[380,0,'定时停留']])
  await page.evaluate(()=>Yingye.preview(manualFilm))
  await page.click('#file')
  await page.click('#webm')
  await page.waitForSelector('#movieDialog[open]')
  await page.selectOption('#mediaMovie','all')
  await page.locator('#movieTime').filter({hasText:'2.60'}).waitFor()
  await page.fill('#holdMovie','0.5')
  await page.press('#holdMovie','Tab')
  await page.locator('#movieTime').filter({hasText:'1.40'}).waitFor()
  await page.selectOption('#chapterMovie','1')
  assert.equal(await page.inputValue('#seekMovie'),'1140')
  await page.selectOption('#mediaMovie','poster')
  await page.locator('#movieTime').filter({hasText:'0.76'}).waitFor()
  assert.equal(await page.inputValue('#seekMovie'),'500')
  await page.click('#closeMovie')
  const copy=await page.evaluate(()=>Yingye.getProject().slides[0])
  ok(copy.advance===undefined&&!copy.layers[0].autoplay,'时间轴可跳页、调节停留与手动媒体策略，放映设置保持原样')
  const {parseArgs,chaptersText}=require('../scripts/film.cjs')
  assert.equal(parseArgs(['file.json','movie.mp4','--media=poster','--click-delay=660']).options.clickDelay,660)
  assert.throws(()=>parseArgs(['bad.mp4','bad.mp4']))
  const title=chaptersText([{title:'a;#=b\\c\nd',start:100.6,end:1040}])
  ok(title.includes('START=101')&&title.includes('title=a\\;\\#\\=b\\\\c d'),'MP4 时间参数和章节名转义')
  if(result.pixels){
    const [base,x,y,z]=result.pixels
    ok(base[0]===68&&Math.abs(x[0]-y[0])>140&&x[0]===z[0],'MP4 延迟起播、双向逐帧定位与复现')
  }
  assert.deepEqual(result.result,[true,140,.5])
  ok(true,'自动播放时间和音量导出与回读')
  await exportPptx(page,file('audiovisual.pptx'),'autoP')
  await writeBlob(page,file('mix.webm'),()=>new Promise(resolve=>{
    const file=new FileReader()
    file.onload=()=>resolve(file.result);file.readAsDataURL(window.mixExport)
  }))
  await page.evaluate(()=>{
    Yingye.preview(autoP)
    const raf=window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame=cb=>{
      if(cb.name!=='tick')return raf(cb)
      window.requestAnimationFrame=raf
      return raf(()=>{window.earlyStamp=true;cb(0)})
    }
  })
  await page.click('#present')
  for(let i=0;i<40;i++){
    if(await page.evaluate(()=>showState?.images.players.get('beep')?.currentTime>.035)) break
    await page.waitForTimeout(30)
  }
  ok(await page.evaluate(()=>window.earlyStamp&&showState.transitioning===false),'首帧时间戳早于放映起点时不会读取不存在的上一页')
  ok(await page.evaluate(()=>showState.images.players.get('beep').volume===.5&&showState.images.players.get('beep').currentTime>.035),'实际放映按时间自动播放')
  await page.keyboard.press('Escape')
}
async function mediaPlayback(page){
  const codec=await page.evaluate(()=>document.createElement('video').canPlayType('video/mp4;codecs="avc1.42E01E"'))
  if(!codec){console.log('浏览器不支持 H.264，跳过媒体播放测试');return}
  const until=async fn=>{
    for(let i=0;i<80;i++){
      if(await page.evaluate(fn))return
      await page.waitForTimeout(60)
    }
    throw Error('媒体状态超时 '+String(fn))
  }
  // Small original test pattern alternates a blue and orange centre.
  await page.evaluate(async clip=>{
    const poster=await Yingye.renderSlide(undefined,0,{width:320})
    Yingye.preview({name:'本地视频',slides:[{type:'canvas',layers:[
      {type:'media',id:'movie',src:'data:video/mp4;base64,'+clip,poster,x:0,y:0,w:1280,h:720},
      {type:'rect',id:'top',x:100,y:100,w:40,h:40,color:'#FFDDCC'}
    ]},{type:'canvas',layers:[]}]})
  },fs.readFileSync(path.join(__dirname,'clip.mp4'),'base64'))
  await page.click('#present')
  await page.locator('#showMedia').waitFor({state:'visible'})
  await page.click('#screen')
  await until(()=>{window.movie=showState.images.players.get('movie');return window.movie?.currentTime>.1})
  await until(()=>$('screen').getContext('2d').getImageData(860,480,1,1).data[0]>210)
  await until(()=>$('screen').getContext('2d').getImageData(860,480,1,1).data[0]<40)
  assert.deepEqual(await page.evaluate(()=>Array.from($('screen').getContext('2d').getImageData(170,170,1,1).data)),[255,221,204,255])
  ok(true,'MP4 逐帧播放并保留上层图形')
  await page.keyboard.press('m')
  ok(await page.evaluate(()=>movie.paused),'媒体快捷键暂停')
  await page.click('#screen')
  await until(()=>!movie.paused)
  await page.keyboard.press('ArrowRight')
  await until(()=>showState.index===1&&movie.paused&&!movie.getAttribute('src'))
  ok(true,'恢复播放及换页释放媒体')
  await page.keyboard.press('Escape')
}
async function columnChecks(page){
  const result=await page.evaluate(async()=>{
    const api=Yingye
    const column={type:'text',id:'verse',text:'春江\n秋月',x:10,y:10,w:140,h:360,leading:62,
      color:'#111111',size:42,writingMode:'vertical-rl',spacing:4,valign:'middle',align:'right'}
    const make=(...layers)=>({name:'纵排',slides:[{type:'canvas',bg:'#ffffff',layers}]})
    const input=make(column,{...column,x:200,id:'clause',text:'河山2026\n天一',writingMode:'vertical-lr',align:'left',valign:'bottom'})
    window.columns=input
    const back=(await api.importPptx(await api.exportPptx(input))).project
    const auto=api.inspectLayout(make({...column,text:'春江秋月',wrap:true,h:95})).elements[0]
    const bad=make({...column,h:61,wrap:false})
    const css=api.parse('<article><p style="font-size:24px;writing-mode:vertical-rl;line-height:44px;width:120px;height:180px">江畔<br>孤舟</p></article>')
    const shade={type:'rect',x:0,y:122,w:150,h:123,color:'#111111'}
    const warn=await api.checkContrast(make(shade,column))
    const a={type:'rect',x:0,y:0,w:1280,h:720,color:'#101010',morph:'ink'}
    const seq=await api.createTimeline({name:'画卷',slides:[
      {type:'canvas',advance:500,layers:[a,{type:'rect',x:0,y:0,w:100,h:100,color:'#ffffff'}]},
      {type:'canvas',transition:'morph',duration:1000,layers:[a]}]})
    const frames=[500,1000,1500].map(ms=>seq.draw(ms).getContext('2d').getImageData(24,24,1,1).data[0])
    return {original:api.validate(input),restored:api.validate(back),columns:back.slides[0].layers,
      lines:auto.lines,errors:api.detectOverflow(bad),warn,frames,css:api.inspectLayout(css).elements.find(t=>t.type==='text')?.writingMode}
  })
  assert.deepEqual(result.original,[])
  assert.deepEqual(result.restored,[])
  assert.deepEqual(result.lines,['春江','秋月'])
  ok(result.columns.every(c=>c.w===140&&c.h===360&&c.y===10),'兼容阅读器的竖排留白不改变导入后的文本框')
  ok(result.columns[0].valign==='middle'&&result.columns[0].writingMode==='vertical-rl'&&result.columns[1].text==='河山2026\n天一'&&result.columns[1].writingMode==='vertical-lr','原生东亚直排往返保留列序、对齐与中西文内容')
  ok(result.css==='vertical-rl'&&result.errors[0].type==='text'&&result.warn[0].id==='verse','网页竖排解析，按实际列宽、字高和背景色质检')
  ok(result.frames[0]===255&&Math.abs(result.frames[1]-136)<=2&&result.frames[2]===16,'Morph 保留匹配背景上方的旧图层并逐帧淡出')
  await exportPptx(page,file('columns.pptx'),'columns')
  await page.evaluate(()=>Yingye.preview({name:'题跋',slides:[{type:'canvas',layers:[]}]}))
  await page.locator('#addText').click()
  await page.getByLabel('排版方向').selectOption('vertical-rl')
  const item=await page.evaluate(()=>Yingye.getProject().slides[0].layers[0])
  ok(item.writingMode==='vertical-rl'&&item.align==='right','从属性面板切换文字排版方向')
}
async function pictureChecks(page){
  const r=await page.evaluate(async()=>{
    const api=Yingye
    const c=document.createElement('canvas');c.width=1200;c.height=225
    const g=c.getContext('2d')
    for(const [j,col] of ['#FF0020','#23BF95','#4422FE'].entries()){
      g.fillStyle=col;g.fillRect(j*400,0,400,225)
    }
    const src=c.toDataURL()
    const slides=await api.panorama(src,[{x:0},{x:.5},{x:1}],{morph:'图像'})
    const positions=slides.map(s=>s.layers[0].crop)
    const stage=await api.createTimeline({name:'分镜',slides},{hold:1000,width:320})
    const middle=Array.from(stage.draw(1625).getContext('2d').getImageData(80,90,1,1).data)
    const masks=['arch','star','fan','wave','leaf','slant','hexagon',{d:'M0 24L50 0L100 24V76L50 100L0 76Z',viewW:100,viewH:100}]
    const project={name:'裁切',assets:{silk:src},slides:[{type:'canvas',bg:'#FBF3DD',layers:masks.map((mask,i)=>({
      type:'image',src:'silk',x:35+312*(i%4),y:38+341*Math.floor(i/4),w:272,h:284,mask,fit:'fill',id:'f'+i,stroke:{color:'#182952',width:2}
    }))},...slides]}
    window.maskDemo=project
    const {project:restored}=await api.importPptx(await api.exportPptx(project))
    const a=await api.createTimeline(project),b=await api.createTimeline(restored)
    const sample=t=>[54,152,280,383,472].map(x=>Array.from(t.draw(0).getContext('2d').getImageData(x,58,1,1).data))
    const html=api.parse('<article><img width="180" height="184" style="clip-path:polygon(0 0,100% 0,100% 100%)" src="silk"><div style="background:red;clip-path:path(\'M15 15 L35 15 L25 30 Z\');width:100px;height:100px"></div></article>')
    html.assets={silk:src}
    const web=api.toCanvas(html,0)
    const wrong=structuredClone(project);wrong.slides[0].layers[0].mask={d:'L10 10'}
    return {before:sample(a),after:sample(b),middle,positions,masks:restored.slides[0].layers.filter(l=>l.mask?.d).length,
      native:api.getEditability(project).native,web:web.layers.map(l=>l.mask?.d||l.d),errors:api.validate(wrong),warnings:api.validate(restored)}
  })
  assert.deepEqual(r.before,r.after);assert.deepEqual(r.warnings,[])
  ok(r.masks===8&&r.native===11&&r.errors.length&&r.before[0][0]===251&&r.before[1][1]===191,'原生图片蒙版导出回读，越界像素和错误路径检查')
  ok(r.middle[0]===255&&r.positions[0].left===0&&r.positions[2].right===0,'全景取景与裁剪窗口平滑插值')
  ok(r.web.length===2&&r.web.every(v=>v?.startsWith('M')),'网页多边形及贝塞尔轮廓转原生裁剪与背景')
  await exportPptx(page,file('mask.pptx'),'maskDemo')
  const zip=await JSZip.loadAsync(fs.readFileSync(file('mask.pptx')))
  const xml=await zip.file('ppt/slides/slide1.xml').async('string')
  ok(Object.keys(zip.files).filter(p=>p.endsWith('.png')).length===1&&xml.split('<p:pic>').length===9&&xml.split('<a:custGeom>').length===9,'八个独立可替换的图片对象共用一份源图')
  await page.evaluate(()=>Yingye.preview(maskDemo))
  const bounds=await page.locator('#stage').boundingBox()
  await page.mouse.click(bounds.x+bounds.width*.13,bounds.y+bounds.height*.24)
  await page.getByLabel('图片形状').selectOption('leaf')
  await page.getByLabel('适应方式').selectOption('manual')
  await page.getByLabel('水平取景').fill('0.8')
  const selected=await page.evaluate(()=>Yingye.getProject().slides[0].layers[0])
  ok(selected.mask==='leaf'&&selected.crop.left>.6,'属性面板设置叶片轮廓和取景')
  await page.getByText('全景分镜',{exact:true}).click()
  await page.getByText('在本页后生成分镜',{exact:true}).click()
  const n=await page.evaluate(()=>Yingye.getProject().slides.length)
  await page.keyboard.press('Control+z')
  ok(n===8&&await page.evaluate(()=>Yingye.getProject().slides.length)===4,'一键生成多页分镜，单步撤销')
}
async function jumpChecks(page){
  const flags=await page.evaluate(async()=>{
    const api=Yingye
    const p=api.parse('<article data-slide="menu"><div style="width:200px;height:140px;background:red" data-jump="third">进入</div></article><article data-slide="second"><p>目录</p></article><article data-slide="third"><p data-jump="menu">返回</p></article>')
    const raw=api.inspectLayout(p,0)
    const bad=structuredClone(p);bad.slides.pop()
    p.slides[0]={type:'canvas',id:'menu',layers:[
      {id:'open',name:'入口',type:'ellipse',x:12,y:12,w:320,h:320,color:'#004632',jump:'third'},
      {id:'second',type:'rect',x:400,y:12,w:100,h:120,color:'#00ff00',jump:'second',blur:3}
    ]}
    p.mode='visual'
    window.jumpDemo=p
    api.preview(p)
    const back=(await api.importPptx(await api.exportPptx(p))).project
    return {targets:[back.slides[0].layers[0].jump===back.slides[2].id,
      back.slides[0].layers[1].jump===back.slides[1].id,back.slides[2].layers[0].jump===back.slides[0].id],
      web:raw.elements.map(l=>l.jump),bad:api.validate(bad)}
  })
  ok(flags.web.includes('third')&&flags.bad[0]?.includes('跳转目标不存在'),'解析 HTML 分支，检查缺失的目标页面')
  ok(flags.targets.every(Boolean),'图形、文字与局部转图上的内部链接导出回读')
  await exportPptx(page,file('jumps.pptx'),'jumpDemo')
  await page.locator('#present').click()
  await page.waitForSelector('#presentation[open]')
  const rect=await page.locator('#screen').boundingBox()
  await page.mouse.click(rect.x+rect.width*.1,rect.y+rect.height*.2)
  await page.waitForSelector('#counter:text("3 / 3")')
  await page.locator('#showLinks').selectOption('menu')
  await page.waitForSelector('#counter:text("1 / 3")')
  await page.keyboard.press('Escape')
  await page.waitForSelector('#presentation[open]',{state:'hidden'})
  ok(true,'放映中按对象点击跳转，键盘菜单回到目录')
  await page.locator('#next').click()
  await page.locator('#down').click()
  const dest=()=>page.evaluate(()=>{const p=Yingye.getProject();return p.slides.findIndex(s=>s.id===p.slides[0].layers[1].jump)})
  ok(await dest()===2,'移动页面保持链接目标')
  await page.locator('#delete').click()
  ok(await dest()===-1&&await page.evaluate(()=>Yingye.validate(Yingye.getProject()).length===0),'删除目标页面时移除指向它的链接')
  await page.locator('#undo').click()
  ok(await dest()===2,'撤销删除同时恢复原链接')
}
function calibrationModel(){
  const xyz=new Float32Array([-.7,-.5,0,.85,-.5,0,.12,.64,0,.18,-.1,.85])
  const triangles=new Uint16Array([0,1,2,0,2,3,1,3,2,0,3,1])
  const bytes=Buffer.concat([Buffer.from(xyz.buffer),Buffer.from(triangles.buffer)])
  const model={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],buffers:[{byteLength:bytes.length}],
    bufferViews:[{buffer:0,byteOffset:0,byteLength:48},{buffer:0,byteOffset:48,byteLength:24}],
    accessors:[{bufferView:0,componentType:5126,count:4,type:'VEC3',min:[-.7,-.5,0],max:[.85,.64,.85]},
      {bufferView:1,componentType:5123,count:12,type:'SCALAR'}],
    materials:[{doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[.8,.13,.07,1],metallicFactor:.04,roughnessFactor:.73}}],
    meshes:[{primitives:[{attributes:{POSITION:0},indices:1,material:0}]}]}
  let json=JSON.stringify(model)
  while(json.length%4)json+=' '
  const numbers=(...items)=>Buffer.from(Uint32Array.from(items).buffer)
  return Buffer.concat([numbers(0x46546c67,2,28+json.length+bytes.length,json.length,0x4e4f534a),Buffer.from(json),numbers(bytes.length,0x004e4942),bytes]).toString('base64')
}
async function viewportChecks(page){
  const result=await page.evaluate(async()=>{
    const p=window.rotating,api=Yingye,first=await api.exportPptx(p)
    const again=(await api.importPptx(first)).project
    const zip=await JSZip.loadAsync(await api.exportPptx(again))
    // Project the four actual GLB vertices using only numbers saved in
    // the package. Compare against alpha bounds, independently of Three.js.
    const bytes=await zip.file(/\.glb$/)[0].async('arraybuffer')
    const xyz=new Float32Array(bytes,28+new DataView(bytes).getUint32(12,true),12)
    const errors=[]
    for(const i of [0,1]){
      const doc=xmlDoc(await zip.file('ppt/slides/slide'+(i+1)+'.xml').async('string'))
      const frame=desc(doc,'graphicFrame'),ext=child(child(frame,'xfrm'),'ext')
      const m=desc(frame,'model3d'),transform=child(m,'trans'),c=child(m,'camera')
      if(!child(m,'winViewport')||child(m,'objViewport')||num(ext,'cx')!==num(ext,'cy'))throw Error('需要固定方形视口')
      const u=child(transform,'meterPerModelUnit'),unit=num(u,'n')/num(u,'d')
      const angle=Math.PI/180/60000
      const distance=num(child(c,'pos'),'z')/36e6,fov=num(child(c,'perspective'),'fov')*angle
      const [rx,ry,rz]=['ax','ay','az'].map(k=>num(child(transform,'rot'),k)*angle)
      const shift=['dx','dy','dz'].map(k=>num(child(transform,'preTrans'),k)/36e6)
      const poster=again.slides[i].layers[0].model.poster
      const img=await getImage(poster).promise,n=img.naturalWidth
      const ctx=canvasOf(n,n).getContext('2d')
      ctx.drawImage(img,0,0)
      const px=ctx.getImageData(0,0,n,n).data
      const actual=[n,n,0,0],predicted=[n,n,0,0]
      function include(box,x,y,side=0){
        box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y)
        box[2]=Math.max(box[2],x+side);box[3]=Math.max(box[3],y+side)
      }
      for(let j=0;j<n*n;j++)if(px[j*4+3]>24)include(actual,j%n,Math.floor(j/n),1)
      function turn(a,b,t){return [a*Math.cos(t)-b*Math.sin(t),a*Math.sin(t)+b*Math.cos(t)]}
      for(let j=0;j<xyz.length;j+=3){
        let [x,y,z]=shift.map((v,k)=>xyz[j+k]*unit+v)
        ;[x,y]=turn(x,y,rz)
        ;[y,z]=turn(y,z,rx)
        ;[z,x]=turn(z,x,ry)
        const scale=n/2/(distance-z)/Math.tan(fov/2)
        include(predicted,n/2+x*scale,n/2-y*scale)
      }
      errors.push(Math.max(...actual.map((v,i)=>Math.abs(v-predicted[i]))))
    }
    const file='ppt/slides/slide1.xml',original=await zip.file(file).async('string')
    const edit=xml=>{zip.file(file,xml);return zip.generateAsync({type:'blob'})}
    const changed=await edit(original.replace(/perspective fov="\d+"/,'perspective fov="2280000"').replace('ax="0"','ax="600000"'))
    const audit=await api.auditRoundTrip(p,changed)
    const object=original.replace('<am3d:winViewport/>','<am3d:objViewport viewportSz="8000000"/>')
    const other=(await api.importPptx(await edit(object))).project
    const view=other.slides[0].layers[0].model.sourceView
    const restored=await JSZip.loadAsync(await api.exportPptx(other))
    const xml=await restored.file(file).async('string')
    const posed=await api.poseModel(other.slides[0].layers[0].model,{y:45})
    const old=object.replace('viewportSz="8000000"','viewportSz="'+Math.round(720*9525*1.57)+'"')
      .replace(/perspective fov="\d+"/,'perspective fov="2700000"').replace('z="74988000"','z="74984315"')
    const migrated=await api.importPptx(await edit(old))
    const early=old.replace(/ frame(?:Stamp)?="[^"]*"/g,'')
    const older=await api.importPptx(await edit(early))
    const otherApp=await api.importPptx(await edit(early.replace(/<yy:object[^>]*\/>/g,'')))
    const stock={name:'耳机',slides:[{type:'canvas',layers:[{type:'model3d',x:0,y:0,w:520,h:640}]}]}
    const example=await api.auditRoundTrip(stock)
    const bad=[{fov:0},{z:-1},{size:0},{height:0},{mode:'other'},{z:'10'}].every(patch=>{
      other.slides[0].layers[0].model.sourceView={...view,...patch}
      return !!api.validate(other).length
    })
    return {errors,bad,changes:audit.issues.map(v=>v.code),example:example.ok&&example.cycles.length===2,
      migrated:[migrated,older].every(v=>v.warnings.some(s=>s.includes('固定视口'))&&!v.project.slides[0].layers[0].model.sourceView)&&
        otherApp.project.slides[0].layers[0].model.sourceView?.mode==='object',
      object:view?.mode==='object'&&xml.includes('objViewport viewportSz="8000000"')&&!posed.sourceView}
  })
  assert.ok(result.errors.every(v=>v<2),JSON.stringify(result.errors))
  ok(result.changes.includes('MODEL_VIEW_CHANGED')&&result.changes.includes('MODEL_POSE_CHANGED'),
    '固定视口两种姿态的投影与预览边缘一致，检出相机及三轴角度的外部修改')
  ok(result.object&&result.example&&result.bad&&result.migrated,
    '仅升级旧版映页固定比例取景，保留外部模型和示例的自有视口，过滤无效参数')
}
async function modelPreviewChecks(page){
  const stats=await page.evaluate(async()=>{
    const p=structuredClone(window.rotating)
    p.slides[1].layers[0].officePreview='poster'
    const blob=await Yingye.exportPptx(p),zip=await JSZip.loadAsync(blob)
    const back=await Yingye.importPptx(blob)
    const audit=await Yingye.auditRoundTrip(p,blob)
    const name=i=>'ppt/slides/slide'+i+'.xml'
    const xml=await Promise.all([1,2].map(i=>zip.file(name(i)).async('string')))
    const live=xmlDoc(xml[0]),cached=xmlDoc(xml[1])
    const layer=i=>back.project.slides[i].layers[0]
    const both=xml.every((src,i)=>{
      const m=p.slides[i].layers[0].model,v=layer(i).model
      return src.includes('<mc:Fallback><p:pic>')&&m.data===v.data&&m.poster===v.poster&&
        officePreview(layer(i))===officePreview(p.slides[i].layers[0])
    })
    const cache=desc(cached,'raster')
    const edited=async(i,src)=>{
      zip.file(name(i),src)
      const b=await zip.generateAsync({type:'blob'})
      zip.file(name(i),xml[i-1])
      return b
    }
    const altered=await edited(2,xml[1].replace(/<am3d:raster\b.*?<\/am3d:raster>/,''))
    const check=await Yingye.auditRoundTrip(p,altered)
    const missing=await edited(1,xml[0].replace(/<mc:Fallback>.*?<\/mc:Fallback>/,'<mc:Fallback/>'))
    const broken=await Yingye.verifyExport(missing)
    const third=await edited(2,xml[1].replace('rName="Yingye"','rName="Office &amp; Co"'))
    const imported=await Yingye.importPptx(third)
    const redo=await JSZip.loadAsync(await Yingye.exportPptx(imported.project))
    const restored=await redo.file(name(2)).async('string')
    const modified=structuredClone(p)
    modified.slides[1].layers[0].model.poster=modified.slides[0].layers[0].model.poster
    const diff=await Yingye.auditRoundTrip(modified,blob)
    p.slides[0].layers[0].officePreview='unknown'
    return {both,ok:audit.ok&&!back.warnings.length,native:!desc(live,'raster'),poster:attr(cache,'rName')==='Yingye',
      changed:check.issues.some(v=>v.code==='MODEL_PREVIEW_CHANGED'),invalid:Yingye.validate(p).length>0,
      altered:diff.issues.some(v=>v.code==='MODEL_POSTER_CHANGED'),external:restored.includes('rName="Office &amp; Co"'),
      broken:!broken.ok&&broken.errors.some(e=>e.includes('兼容预览图'))}
  })
  ok(stats.ok&&stats.both&&stats.native&&stats.poster&&stats.external,
    '原生首帧省略跨渲染器缓存，预览模式标明来源，两种模式都保留 GLB 和完整兼容图')
  ok(stats.changed&&stats.invalid&&stats.broken&&stats.altered,
    '识别三维首帧策略改变、无效设置、兼容图缺失及预览图像被替换')
}
async function poseChecks(page){
  const stats=await page.evaluate(async data=>{
    const api=Yingye
    const views=await Promise.all([{x:0,y:0,z:0},{x:12,y:-120,z:6},{x:6,y:-60,z:3}].map(r=>api.poseModel({data},r)))
    const slides=views.map(model=>({type:'canvas',duration:1000,advance:300,bg:'#FFFFFF',transition:'morph',layers:[
      {id:'model',type:'model3d',x:280,y:0,w:720,h:720,model,morph:'形体'}
    ]}))
    const p={name:'三维姿态',slides:slides.slice(0,2)}
    const test=await api.createTimeline(p,{width:320})
    const expected=await api.createTimeline({name:'中点',slides:[slides[2]]},{width:320})
    const pixels=c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data
    const a=pixels(test.draw(0)),b=pixels(test.draw(1400)),m=pixels(test.draw(800)),ref=pixels(expected.draw(0))
    let delta=0,fade=0
    for(let i=0;i<m.length;i++){delta+=Math.abs(m[i]-ref[i]);fade+=Math.abs((a[i]+b[i])/2-m[i])}
    test.dispose();expected.dispose()
    for(const s of p.slides)s.advance=1200
    window.rotating=p
    const back=await api.importPptx(await api.exportPptx(p))
    const model=back.project.slides[1].layers[0].model
    const large=await api.poseModel(model,model.rotation,{posterSize:1536})
    const restored=await api.importPptx(await api.exportPptx({name:'大图',slides:[{type:'canvas',layers:[
      {type:'model3d',x:0,y:0,w:720,h:720,model:large}
    ]}]}))
    const next=await api.poseModel(restored.project.slides[0].layers[0].model,{y:60})
    const widths=await Promise.all([model,large,next].map(async m=>(await getImage(m.poster).promise).naturalWidth))
    const invalid=[]
    for(const posterSize of [255,4097,500.1]){
      try{await api.poseModel(model,model.rotation,{posterSize})}
      catch(e){invalid.push(e.message)}
    }
    api.preview(p)
    return {bytes:model.data===data&&next.data===data,rotation:model.rotation,delta:delta/m.length,fade:fade/m.length,widths,invalid}
  },calibrationModel())
  ok(stats.delta<1&&stats.fade>1,'3D 转场中间帧与独立渲染的中间姿态一致，排除图片交叉淡化')
  ok(stats.bytes&&stats.rotation.y===-120&&stats.rotation.z===6&&stats.rotation.x===12,'GLB 字节不变，三轴原生角度往返一致')
  assert.deepEqual(stats.widths,[900,1536,1536])
  await viewportChecks(page)
  await modelPreviewChecks(page)
  const lighting=await page.evaluate(async()=>{
    const model=window.rotating.slides[0].layers[0].model
    const viewer=await modelViewer(model)
    const models=[]
    try{
      for(const name of ['classic','studio','orbit','rim','material','classic']){
        viewer.setLighting(name)
        models.push({...viewer.result(386),data:model.data})
      }
    }finally{viewer.dispose()}
    const preset={name:'光源',slides:models.slice(1,-1).map((model,i)=>({
      id:'test'+i,type:'canvas',layers:[{type:'model3d',id:'obj',x:250,y:-80,w:880,h:880,model,fit:'contain',bleed:true}]
    }))}
    const file=await Yingye.exportPptx(preset)
    const {project}=await Yingye.importPptx(file)
    const report=await Yingye.auditRoundTrip(preset,file)
    const layers=project.slides.map(s=>s.layers[0])
    const next=await Yingye.poseModel(layers[1].model,{y:45})
    const reset=await Yingye.poseModel(layers[0].model,{}, {lighting:'classic'})
    const zip=await JSZip.loadAsync(file)
    const path='ppt/slides/slide1.xml'
    const doc=xmlDoc(await zip.file(path).async('string'))
    const m=desc(doc,'model3d')
    const lights=childrenNamed(m,'ptLight')
    desc(lights[0],'intensity').setAttribute('n','1')
    zip.file(path,new XMLSerializer().serializeToString(doc))
    const changed=await zip.generateAsync({type:'blob'})
    const audit=await Yingye.auditRoundTrip(preset,changed)
    let invalid
    try{await Yingye.poseModel(model,{},{lighting:'missing'})}catch(e){invalid=e.message}
    return {faces:new Set(models.map(m=>m.poster)).size,same:models[0].poster===models.at(-1).poster,
      round:report.ok,lights:lights.length,rigs:layers.map(l=>l.model.lighting),decoded:layers.every(l=>l.model.data===model.data&&l.bleed),
      next:next.lighting,reset:!reset.lighting,changed:audit.issues.some(v=>v.code==='MODEL_LIGHT_CHANGED'),invalid}
  })
  ok(lighting.faces===5&&lighting.same&&lighting.round&&lighting.lights===3&&lighting.decoded&&
    lighting.next==='orbit'&&lighting.reset&&lighting.changed&&lighting.invalid?.includes('布光')&&
    lighting.rigs.join(',')==='studio,orbit,rim,material','五种布光可切换，原生点光源与出血设置往返保留，外部灯光修改能定位')
  ok(stats.invalid.length===3&&stats.invalid.every(t=>t.includes('预览边长')),'自定模型封面分辨率，导回后转面沿用分辨率并拒绝无效边长')
  await exportPptx(page,file('poses.pptx'),'rotating')
  const zip=await JSZip.loadAsync(fs.readFileSync(file('poses.pptx')))
  ok(Object.keys(zip.files).filter(p=>p.endsWith('.glb')).length===1,'多页不同角度复用一份三维模型')
  const bounds=await page.locator('#stage').boundingBox()
  await page.mouse.click(bounds.x+bounds.width/2,bounds.y+bounds.height/2)
  const firstFrame=page.getByLabel('PowerPoint 首帧')
  assert.equal(await firstFrame.inputValue(),'native')
  await firstFrame.selectOption('poster')
  assert.equal(await page.evaluate(()=>Yingye.getProject().slides[0].layers[0].officePreview),'poster')
  await firstFrame.selectOption('native')
  await page.getByRole('button',{name:'调整 3D 姿态'}).click()
  await page.locator('#pose-y').fill('-15')
  await page.selectOption('#poseLight','studio')
  assert.equal(await page.inputValue('#poseSize'),'900')
  await page.fill('#poseSize','1280')
  await page.locator('#applyPose').click()
  await page.getByText('复制本页并旋转 90°',{exact:true}).click()
  await page.waitForSelector('#thumbs > :nth-child(3)')
  const pose=await page.evaluate(()=>Yingye.getProject().slides[1].layers[0].model.rotation)
  ok(pose.y===75,'精确输入姿态，创建转动 90 度的下一页')
  assert.equal(await page.evaluate(()=>Yingye.getProject().slides[1].layers[0].model.lighting),'studio')
  assert.equal(await page.evaluate(()=>modelPosterSize(Yingye.getProject().slides[1].layers[0].model)),1280)
  await page.getByRole('button',{name:'调整 3D 姿态'}).click()
  await page.selectOption('#poseLight','rim')
  await page.fill('#poseSize','1600')
  await page.click('#resetPose')
  assert.equal(await page.inputValue('#pose-y'),'0')
  assert.equal(await page.inputValue('#poseLight'),'rim')
  await page.click('#restorePose')
  assert.equal(await page.inputValue('#pose-y'),'75')
  assert.equal(await page.inputValue('#poseSize'),'1280')
  ok(await page.inputValue('#poseLight')==='studio','编辑姿态可返回正面，也可完整恢复打开窗口时的朝向、分辨率和布光')
  await page.click('#closePose')
  await page.click('#present');await page.waitForSelector('#presentation[open]')
  const r=await page.locator('#screen').boundingBox()
  await page.mouse.move(r.x+r.width*.5,r.y+r.height*.5)
  await page.mouse.down();await page.mouse.move(r.x+r.width*.63,r.y+r.height*.58,{steps:4})
  await page.waitForSelector('#resetView:not([hidden])')
  const previewWidth=()=>page.evaluate(()=>showState.images.poses.values().next().value.width)
  assert.equal(await previewWidth(),900)
  await page.mouse.up()
  assert.equal(await previewWidth(),1280)
  const sharp=await page.evaluate(async()=>{
    const [id,actual]=showState.images.poses.entries().next().value
    const model=showState.page.layers.find(l=>l.id===id).model
    const ref=await Yingye.poseModel(model,showState.angles.get(id))
    const img=await getImage(ref.poster).promise
    const dest=canvasOf(img.naturalWidth,img.naturalHeight)
    dest.getContext('2d').drawImage(img,0,0)
    const pixels=canvas=>canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data
    const a=pixels(actual),b=pixels(dest)
    let delta=0
    for(let i=0;i<a.length;i++)delta+=Math.abs(a[i]-b[i])
    return {width:img.naturalWidth,delta:delta/a.length,lighting:ref.lighting}
  })
  ok(sharp.width===1280&&sharp.lighting==='studio'&&sharp.delta<1,
    '松手后按原图边长重绘，像素和相同角度、布光的独立高清渲染一致')
  await page.mouse.move(r.x+r.width*.5,r.y+r.height*.5)
  await page.mouse.down();await page.mouse.move(r.x+r.width*.4,r.y+r.height*.5)
  assert.equal(await previewWidth(),900)
  await page.mouse.up()
  assert.equal(await previewWidth(),1280)
  const resumed=await page.evaluate(async()=>{
    const s=showState
    const [id,angle]=s.angles.entries().next().value
    const layer=s.page.layers.find(l=>l.id===id)
    const start={...layer,morph:'机身'}
    const end={...start,id:'other'}
    const turns=await openTurns({layers:[start]},{layers:[end]},s.modelCache,s.angles)
    const middle=Object.fromEntries(['x','y','z'].map(k=>[k,(angle[k]+layer.model.rotation[k])/2]))
    const actual=turns.get('机身')(.5)().toDataURL()
    const viewer=s.modelCache.get(layer.model.data)
    const expected=drawPose(viewer,middle).toDataURL()
    const initial=drawPose(viewer,layer.model.rotation).toDataURL()
    return actual===expected&&actual!==initial
  })
  ok(resumed,'放映中手动转动后，下一页三维平滑切换从当前角度出发')
  await page.waitForTimeout(1260)
  await page.keyboard.press('r')
  await page.waitForSelector('#resetView[hidden]',{state:'attached'})
  assert.equal(await page.evaluate(()=>showState.images.poses.size),0)
  ok((await page.locator('#counter').innerText())==='2 / 3','放映时拖动模型并复位，全程停留本页')
  await page.keyboard.press('Escape')
}
async function directionChecks(page){
  const data=await page.evaluate(async()=>{
    const api=Yingye,dirs=['right','left','up','down']
    const layers=dirs.map((direction,i)=>({type:'rect',x:i*320,y:0,w:320,h:720,color:'#F92047',animations:[
      {type:'wipe',trigger:'with',direction,duration:1000},{type:'wipeOut',trigger:'with',direction,duration:1000,order:4+i,delay:i?0:1000}]}))
    const p=window.fourDirections={name:'光路',slides:[{type:'canvas',bg:'#000000',advance:0,layers},
      {type:'canvas',transition:'wipe',direction:'down',duration:1000,advance:0,bg:'#F92047',layers:[]},
      {type:'canvas',transition:'push',direction:'up',duration:1000,advance:0,bg:'#000000',layers:[]}]}
    layers.forEach((l,i)=>l.animations[0].order=i)
    const css=api.parse('<article data-transition="wipe" data-direction="up"><p data-enter="wipe" data-direction="left">光路</p></article>')
    const round=(await api.importPptx(await api.exportPptx(p))).project
    async function trace(input){
      const reel=await api.createTimeline(input,{width:1280})
      return [500,1500,2500,3500].map(ms=>{
        const c=reel.draw(ms).getContext('2d')
        const at=(x,y)=>c.getImageData(x,y,1,1).data[0]>200?1:0
        return dirs.map((_,i)=>at(320*i+62,98)+''+at(320*i+211,529))
      })
    }
    return {original:await trace(p),copy:await trace(round),dirs:api.motionPlan(round).map(e=>e.direction),
      css:[css.slides[0].direction,api.motionPlan(css)[0].direction]}
  })
  assert.deepEqual(data.original,data.copy)
  assert.deepEqual(data.css,['up','left'])
  assert.deepEqual(data.dirs,['right','left','up','down','right','left','up','down'])
  assert.deepEqual(data.original[0],['10','01','01','10'])
  assert.deepEqual(data.original[1],['01','10','10','01'])
  ok(data.original[2].every(a=>a==='10')&&data.original[3].every(a=>a==='10'),'四向擦除进出场、向下擦除和向上推进转场逐帧回读，网页方向独立')
  await exportPptx(page,file('wipe.pptx'),'fourDirections')
}
async function groupedLinkChecks(page){
  const data=await page.evaluate(async()=>{
    const a={type:'rect',x:20,y:20,w:120,h:76,color:'#377EF1',id:'pad'}
    const group={type:'group',x:80,y:0,w:480,h:400,id:'book',jump:'detail',children:[a,
      {type:'group',id:'more',x:230,y:80,w:180,h:170,children:[
        {...a,id:'nested'}, {...a,id:'own',x:33,y:101,href:'https://example.org/year'}]}]}
    const p=window.groupedBook={name:'章节',slides:[{type:'canvas',layers:[group]},
      {type:'canvas',id:'detail',layers:[{...a,href:'https://example.org/book'}]}]}
    const q=(await Yingye.importPptx(await Yingye.exportPptx(p))).project
    return Yingye.inspectLayout(q,0).elements.map(l=>[l.id,l.jump||l.href||''])
  })
  assert.deepEqual(data,[['book','detail'],['pad',''],['more',''],['nested',''],['own','https://example.org/year']])
  await exportPptx(page,file('nestedlinks.pptx'),'groupedBook')
  const z=await JSZip.loadAsync(fs.readFileSync(file('nestedlinks.pptx')))
  const xml=await z.file('ppt/slides/slide1.xml').async('string')
  const rel=await z.file('ppt/slides/_rels/slide1.xml.rels').async('string')
  ok(xml.split('action="ppaction://hlinksldjump"').length===5&&rel.includes('Target="slide2.xml"'),'组合成员兼容链接按本页引用，导入折叠继承项并保留独立目标')
}
async function referenceChecks(page){
  const link='https://example.org/research?year=2026&paper=42#page=4'
  const result=await page.evaluate(async href=>{
    const a={type:'rect',id:'first',x:60,y:60,w:500,h:420,color:'#89DBFD',href}
    const b={...a,id:'second',x:660,blur:3}
    const p=window.citations={name:'来源',mode:'visual',slides:[{type:'canvas',layers:[a,b]}]}
    const bad=['javascript:bad','https://user@example.org/a','file:///hello','http://example.org','//example.org','https:/bad'].every(v=>Yingye.validate({...p,slides:[{type:'canvas',layers:[{...a,href:v}]}]}).length)
    const html=Yingye.parse('<article><p data-href="https://example.org/research?year=2026&amp;paper=42#page=4">打开原文</p></article>')
    const back=await Yingye.importPptx(await Yingye.exportPptx(p))
    window.savedOpen=window.open
    window.open=(...args)=>window.referenceTest=args
    Yingye.preview(p)
    return {bad,urls:back.project.slides[0].layers.map(l=>l.href),html:Yingye.inspectLayout(html).elements[0].href}
  },link)
  ok(result.bad&&result.html===link&&result.urls.every(s=>s===link),'资料链接保留查询参数与锚点，网页和局部转图可回读，拒绝非 HTTPS')
  await exportPptx(page,file('citations.pptx'),'citations')
  const z=await JSZip.loadAsync(fs.readFileSync(file('citations.pptx')))
  const links=await z.file('ppt/slides/_rels/slide1.xml.rels').async('string')
  ok((links.match(/TargetMode="External"/g)||[]).length===1&&links.includes('2026&amp;paper=42'),'同一资料页共享带正确转义的外部链接关系')
  assert.equal(await page.evaluate(()=>window.referenceTest),undefined)
  await page.click('#present')
  await page.waitForSelector('#presentation[open]')
  const box=await page.locator('#screen').boundingBox()
  await page.mouse.click(box.x+.2*box.width,box.y+.3*box.height)
  const args=await page.evaluate(()=>{window.open=window.savedOpen;return referenceTest})
  assert.deepEqual(args,[link,'_blank','noopener,noreferrer'])
  ok(true,'只有点按资料图形才打开目标，不预先联网')
  await page.keyboard.press('Escape')
  await page.waitForSelector('#presentation[open]',{state:'hidden'})
  const stage=await page.locator('#stage').boundingBox()
  await page.mouse.click(stage.x+stage.width*.2,stage.y+stage.height*.3)
  await page.locator('#editor summary').filter({hasText:'资料链接'}).click()
  await page.getByLabel('HTTPS 网址').fill('https://example.org/book')
  await page.getByText('应用链接',{exact:true}).click()
  ok(await page.evaluate(()=>Yingye.getProject().slides[0].layers[0].href)==='https://example.org/book','属性面板修改资料网址')
}
async function scaleChecks(page){
  const out=await page.evaluate(async()=>{
    const art={id:'logo',x:0,y:20,w:300,h:100,type:'group',viewW:1200,viewH:400,rotate:3,children:[
      {type:'text',id:'brand',x:80,y:44,w:450,h:140,size:100,spacing:12,leading:120,shadow:{x:16,y:8,blur:12,color:'#333333'},
        runs:[{text:'S'},{text:'ALE',size:80}],animation:{type:'move',path:'M-40 0 Q0 20 140 60',trigger:'with'}},
      {type:'group',id:'mark',x:700,y:20,w:400,h:220,viewW:800,viewH:440,children:[
        {type:'path',id:'glyph',x:260,y:48,w:480,h:250,d:'M0 0L480 250L0 200Z',color:'#F5CDE2',stroke:{width:28,color:'#333333'}},
        {type:'ellipse',id:'seal',x:0,y:84,w:180,h:180,color:'#504991'}]}
    ]}
    const p={name:'缩放',slides:[{type:'canvas',layers:[art]}]}
    const before=JSON.stringify(p)
    const q=(await Yingye.importPptx(await Yingye.exportPptx(p))).project
    const r=(await Yingye.importPptx(await Yingye.exportPptx(q))).project
    const s=await Yingye.createTimeline(q,{width:1280})
    const reference=await Yingye.createTimeline(p,{width:1280})
    // Compare the original and reimported right-hand vector mark.
    const raw=seq=>seq.draw(0).getContext('2d').getImageData(166,0,154,160).data
    const x=raw(s),y=raw(reference)
    let err=0
    for(let i=0;i<x.length;i++)err+=Math.abs(x[i]-y[i])
    return {a:q.slides[0].layers[0],b:r.slides[0].layers[0],mae:err/x.length,unchanged:before===JSON.stringify(p)}
  })
  const [t,mark]=out.a.children
  ok(out.unchanged&&out.a.viewW===300&&t.size===25&&t.spacing===3&&t.leading===30&&t.shadow.blur===3&&t.runs[1].size===20,'导出自动换算组合中的字号、字距、行距和阴影，不改动源工程')
  ok(mark.w===100&&mark.viewW===100&&Math.abs(mark.children[0].stroke.width-3.5)<1/9525&&out.b.children[1].children[0].stroke.width===mark.children[0].stroke.width&&out.mae<.15,'双重缩放组合的描边、形状和位置在导入导出后保持稳定')
  ok(t.animation.path.endsWith('35 15')&&t.animation.path.startsWith('M -10 0'),'组合中的运动路径按画面尺寸等比换算')
}
async function pictureFillChecks(page){
  const data=await page.evaluate(async()=>{
    const cv=document.createElement('canvas')
    cv.width=128;cv.height=64
    const ctx=cv.getContext('2d')
    ctx.fillStyle='#FF2500';ctx.fillRect(0,0,64,64)
    ctx.fillStyle='#184BDA';ctx.fillRect(64,0,64,64)
    const assets={sample:cv.toDataURL()}
    const p=window.fillDemo={name:'图片填充',assets,slides:[{type:'canvas',bg:'#FCF6E1',layers:[
      {id:'word',type:'text',font:'Arial',text:'HELLO',size:120,bold:true,pictureFill:'sample',x:110,y:30,w:470,h:160},
      {id:'word2',type:'text',font:'Arial',text:'HELLO',size:115,bold:true,pictureFill:'sample',warp:'textPlain',x:110,y:234,w:1030,h:230},
      {id:'ell',type:'ellipse',x:125,y:513,w:396,h:178,pictureFill:'sample',fillOpacity:.5},
      {id:'tri',type:'path',x:620,y:513,w:406,h:175,d:'M0 0L406 0L203 175Z',pictureFill:'sample'}
    ]}]}
    const css=Yingye.parse('<article><div data-picture-fill="sample" style="height:90px;width:180px;border-radius:50%"></div><h1 data-picture-fill="sample" style="background-clip:text;color:transparent">HELLO</h1></article>')
    css.assets=assets
    const round=async obj=>(await Yingye.importPptx(await Yingye.exportPptx(obj))).project
    const pack=await round(p)
    pack.slides[0].layers[1].text='HOLA'
    const check=await round(pack)
    const movie=await Yingye.createTimeline(p,{width:1280})
    const c=movie.draw(0).getContext('2d')
    const pixel=(x,y)=>[...c.getImageData(x,y,1,1).data]
    function pixels(x,r,g,b){
      const colors=c.getImageData(x,265,470,140).data
      let total=0
      for(let j=0;j<colors.length;j+=4)if(colors[j]===r&&colors[j+1]===g&&colors[j+2]===b)total++
      return total
    }
    const bad=structuredClone(p);bad.slides[0].layers[0].pictureFill='https://example.org/img.png'
    const cs=await round(css)
    return {layers:check.slides[0].layers,assets:Object.keys(check.assets),web:cs.slides[0].layers.map(l=>l.pictureFill),bad:Yingye.validate(bad),pixels:[pixels(126,255,37,0),pixels(644,24,75,218),pixel(200,600),pixel(692,543),pixel(926,544)]}
  })
  ok(data.layers.every(l=>l.pictureFill===data.assets[0])&&data.assets.length===1&&data.layers[1].text==='HOLA'&&data.layers[2].fillOpacity===.5,'直接修改图片填充的文字，形状、透明度和同一张源图原生回读')
  ok(data.bad.length&&data.web.length===2&&data.web.every(Boolean),'网页文字和形状均支持项目图片填充，拒绝外链')
  const [a,b,c,d,e]=data.pixels
  ok(a>10000&&b>10000&&c[1]>111&&c[1]<170&&d[0]===255&&e[2]===218,'艺术字、半透明椭圆及自定义路径采样正确')
  await exportPptx(page,file('art-picture.pptx'),'fillDemo')
  const z=await JSZip.loadAsync(fs.readFileSync(file('art-picture.pptx')))
  const xml=await z.file('ppt/slides/slide1.xml').async('string')
  ok(!xml.includes('<p:pic>')&&(xml.match(/<a:blipFill/g)||[]).length===4&&xml.includes('HELLO')&&z.file(/^ppt\/media\/.*\.png$/).length===1,'四个原生图片填充共享素材，无栅格化的文本或形状')
}
async function repeatChecks(page){
  const data=await page.evaluate(async()=>{
    const a={type:'move',dx:300,dy:0,duration:200,repeat:3,autoReverse:true,trigger:'with'}
    const l={id:'gate',type:'rect',color:'#FF0000',x:40,y:100,w:60,h:45,
      animations:[a,{type:'spin',degrees:360,duration:400,repeat:2,trigger:'after',delay:20}]}
    const p={name:'往返',slides:[{type:'canvas',advance:100,bg:'#000000',layers:[l]}]}
    const test=await Yingye.createTimeline(p,{width:1280})
    window.repeatDemo=p
    const center=[0,100,200,300,400,600,800,1100,1200].map(ms=>{
      const pat=test.draw(ms).getContext('2d').getImageData(0,118,400,1)
      for(let i=0;i<400;i++)if(pat.data[4*i]===255)return i
    })
    const copy=(await Yingye.importPptx(await Yingye.exportPptx(p))).project
    const css=Yingye.parse('<article><div data-enter="scale" data-repeat="4" data-reverse="true" data-duration="100" style="background:red;width:50px;height:50px"></div></article>')
    const wrong=structuredClone(p);wrong.slides[0].layers[0].animations[0].repeat=-1
    return {center,plan:Yingye.motionPlan(p,0),back:Yingye.motionPlan(copy,0),
      invalid:Yingye.validate(wrong),html:Yingye.motionPlan(css,0),duration:test.duration}
  })
  assert.deepEqual(data.center,[40,190,340,190,40,340,40,190,40])
  assert.deepEqual(data.plan,data.back)
  ok(data.duration===2120&&data.plan[1].start===1220&&data.invalid.length,'往返路径完整运行三次，后续旋转按实际结束时刻衔接')
  ok(data.html[0].end===800&&data.html[0].autoReverse,'网页声明与原生动画往返次数一致')
  const from=await page.evaluate(async()=>{
    const p=structuredClone(window.repeatDemo)
    const l=p.slides[0].layers[0]
    l.animations=[{type:'move',duration:600,path:'M-40 0 L0 0',trigger:'with'}]
    const back=(await Yingye.importPptx(await Yingye.exportPptx(p))).project
    const seq=await Yingye.createTimeline(back)
    return [0,300,600].map(ms=>{
      const px=seq.draw(ms).getContext('2d').getImageData(0,120,100,1).data
      return px.findIndex((d,i)=>i%4===0&&d>125)/4
    })
  })
  assert.deepEqual(from,[0,20,40])
  ok(true,'负位移起点回读，动画结束时回到编辑位置')
  const long=await page.evaluate(async()=>{
    const p=structuredClone(window.repeatDemo)
    const a=p.slides[0].layers[0].animations[0]
    a.duration=73200
    const q=(await Yingye.importPptx(await Yingye.exportPptx(p))).project
    const warning=Yingye.inspectLayout(p).warnings[0]
    a.duration=4000000
    return [Yingye.motionPlan(q)[0].end,warning,Yingye.validate(p)]
  })
  ok(long[0]===439200&&long[1].includes('73.2 秒')&&long[2].length,'长动效读写保留完整时长，质检标明容易混用的毫秒和秒')
  await exportPptx(page,file('loops.pptx'),'repeatDemo')
}
async function mergingChecks(page){
  const result=await page.evaluate(async()=>{
    const c=document.createElement('canvas')
    c.width=c.height=6
    const image=color=>{const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,6,6);return c.toDataURL()}
    const pos={x:12,y:36,w:108,h:65}
    const master=[{type:'rect',color:'#123456',x:0,y:699,w:1280,h:21}]
    const a={name:'甲',theme:'pine',assets:{pic:image('#FF0099')},master,components:{logo:{...pos,layers:master}},
      slides:[{id:'a',type:'canvas',layers:[{...pos,id:'own',type:'image',src:'pic'}]}]}
    const b={name:'乙',theme:'blue',master:[{...pos,id:'fixed',type:'rect',jump:'a',pictureFill:'pic'}],
      design:{tokens:{paper:'#F7F8DA',ink:'#544077'},styles:{heading:{color:'$ink',bold:true}}},
      assets:{pic:image('#0066AD')},components:{logo:{w:108,h:65,layers:[{...pos,type:'text',text:'回读',style:'heading',id:'title',jump:'b'}]}},
      slides:[{type:'canvas',id:'a',layers:[{...pos,type:'use',id:'box',component:'logo',x:453}]},
      {type:'html',id:'b',master:false,html:'<article data-slide="b"><img src="pic" data-jump="a" style="width:145px;height:120px"><div data-picture-fill="pic" style="height:160px"></div></article>'},
      {type:'cover',title:'来源主题',id:'c',master:false}]}
    const before=JSON.stringify({a,b})
    const joined=window.joined=await Yingye.appendProject(a,b)
    const refs=Yingye.inspectLayout(joined,1).elements.map(l=>l.jump).filter(Boolean)
    const render=(p,i)=>Yingye.renderSlide(p,i,{width:480})
    const shots=await Promise.all([render(a,0),render(b,0),render(b,1),render(b,2)])
    const after=await Promise.all(joined.slides.map((_,i)=>render(joined,i)))
    const imported=(await Yingye.importPptx(await Yingye.exportPptx(joined))).project
    return {same:shots.map((s,i)=>s===after[i]),kept:before===JSON.stringify({a,b}),
      actions:refs[0]===joined.slides[1].id&&refs[1]==='b'&&refs[0]!=='a',
      html:joined.slides[2].type==='html',assets:Object.keys(joined.assets),back:Yingye.inspectLayout(imported,2).elements.some(l=>l.jump===refs[0])}
  })
  assert.deepEqual(result.same,[true,true,true,true])
  assert.deepEqual(result.assets,['pic','pic-2'])
  ok(result.kept&&result.actions&&result.html&&result.back,'合并母版、组件、主题、同名资产与网页跳转，四页像素一致并保留源工程')
  await exportPptx(page,file('merged.pptx'),'joined')
  await page.evaluate(()=>Yingye.preview({name:'文件测试',slides:[{title:'前一页'}]}))
  await page.click('#file')
  const [picker]=await Promise.all([page.waitForEvent('filechooser'),page.click('#appendFile')])
  await picker.setFiles(file('merged.pptx'))
  await page.locator('#thumbs button').nth(4).waitFor()
  await page.click('#undo')
  ok(await page.evaluate(()=>Yingye.getProject().slides.length===1),'文件菜单追加 PPTX 可整批撤销')
}
async function pdfChecks(page){
  const b64=await page.evaluate(async()=>{
    const p=window.handout={name:'索引测试',slides:[
      {title:'引言',type:'canvas',id:'cover',layers:[
        {type:'text',text:'青空 🌊',id:'a',x:0,y:40,w:1100,h:90,jump:'chapter'},
        {type:'group',id:'group',x:90,y:240,w:960,h:120,children:[
          {type:'text',text:'查看原文',id:'b',x:20,y:0,w:380,h:100,href:'https://example.org/page'}]}]},
      {title:'次页',id:'chapter',type:'canvas',layers:[
        {type:'text',writingMode:'vertical-rl',text:'回到开始',id:'vertical',x:110,y:30,w:96,h:560,jump:'cover'},
        {type:'text',text:Array.from({length:276},(_,i)=>String.fromCharCode(0x4E00+i)).join(''),id:'large',x:300,y:60,w:940,h:590,size:18}]}]}
    const asText=async opts=>new TextDecoder('latin1').decode(await (await Yingye.exportPdf(p,opts)).arrayBuffer())
    const plain=await asText({searchable:false,width:320})
    if(plain.includes('/Type3')||!plain.includes('/Outlines'))throw Error('searchable:false')
    for(const options of [{width:25},{quality:1.25}]){
      if(!await Yingye.exportPdf(p,options).then(()=>false,()=>true))throw Error('bad options')
    }
    const blob=await Yingye.exportPdf(p,{width:800})
    if(blob.type!=='application/pdf')throw Error('mime type')
    return readURL(blob)
  })
  const bytes=Buffer.from(b64.split(',')[1],'base64'),pdf=bytes.toString('latin1')
  fs.writeFileSync(file('handout.pdf'),bytes)
  assert.ok(pdf.startsWith('%PDF-1.7'))
  assert.equal(pdf.match(/\/Type \/Page /g)?.length,2)
  assert.equal(pdf.match(/\/Subtype \/Link /g)?.length,3)
  assert.equal(pdf.match(/\/Subtype \/Type3 /g)?.length,2)
  assert.ok(pdf.includes('<D83CDF0A>')&&pdf.includes('/S /URI')&&pdf.includes('/Width 800 /Height 450'))
  const offset=Number(pdf.match(/startxref\n(\d+)\n%%EOF/)[1])
  const table=pdf.slice(offset).split('\n')
  assert.equal(table[0],'xref')
  for(let i=1;i<Number(table[1].split(' ')[1]);i++)assert.ok(pdf.startsWith(i+' 0 obj\n',Number(table[i+2].slice(0,10))))
  ok(true,'PDF 索引偏移、双向书签链接、网址、跨字库中文和补充字符')
  const {execFileSync}=require('node:child_process')
  fs.writeFileSync(file('handout.json'),JSON.stringify(await page.evaluate(()=>window.handout)))
  execFileSync(process.execPath,['scripts/export.cjs',file('handout.json'),file('handout.pptx'),'--pdf'],{cwd:path.resolve(__dirname,'..')})
  ok(fs.readFileSync(file('handout.pdf'),'latin1').includes('/Width 1920 /Height 1080'),'命令行可同时生成高清 PDF 和 PPTX')
}
async function localExportChecks(page){
  const result=await page.evaluate(async()=>{
    const a={type:'text',id:'copy',text:'目录',size:64,x:50,y:30,w:400,h:160,warp:'textPlain'}
    const b={type:'rect',id:'spot',color:'#000000',x:160,y:320,w:160,h:80}
    const p={name:'定位差异',mode:'visual',slides:[{type:'canvas',layers:[
      {type:'group',id:'safe',exportAs:'native',x:0,y:0,w:500,h:280,children:[a]},
      {...b,exportAs:'image',alt:'图片描述',href:'https://example.org',animation:{type:'fade',duration:450}}
    ]}]}
    const diff=await Yingye.compareExport(p,0,await Yingye.renderSlide(Yingye.patchElement(p,0,'spot',{color:'#FFFFFF'})))
    const stats=Yingye.getEditability(p)
    const html=Yingye.parse('<article><div data-id="a" data-export-as="image">图像</div><p data-id="b" data-export-as="native" data-word-art="puff">文字</p></article>')
    const other=Yingye.getEditability(html,'visual')
    const clip={...p.slides[0].layers[0],clip:true,exportAs:undefined,children:[{...a,href:'https://example.com'}]}
    const q={...p,mode:'balanced',slides:[{type:'canvas',layers:[clip]}]}
    const approx=Yingye.getEditability(q).approx
    clip.exportAs='image'
    const blocked=Yingye.validate(q)
    window.localDemo=p
    return {stats,delta:diff.mae,areas:diff.regions,items:diff.objects,other,approx,blocked}
  })
  const {stats,delta,areas,items,other,approx,blocked}=result
  ok(stats.text.editable===1&&stats.raster===1&&other.text.editable===1&&other.raster===1,'工程与 HTML 可按对象覆盖整稿转图策略')
  ok(approx===1&&blocked.length,'保护含有独立交互的子层，避免组合转图吞掉跳转')
  ok(delta===255/72&&areas.length===2&&areas[0].changed===6400&&items.length===1&&items[0].id==='spot'&&items[0].mae===255,'逐区域与逐对象定位实际渲染差异，像素与误差精确匹配')
  await exportPptx(page,file('local.pptx'),'localDemo')
  const zip=await JSZip.loadAsync(fs.readFileSync(file('local.pptx')))
  const xml=await zip.file('ppt/slides/slide1.xml').async('string')
  ok(xml.includes('图片描述')&&xml.includes('a:hlinkClick')&&xml.includes('p:animEffect')&&xml.includes('a:prstTxWarp')&&xml.includes('<a:t>目录</a:t>'),'局部转图保留替代文本、动画和网址，指定原生的艺术字仍可编辑')
}
async function researchChecks(page){
  const result=await page.evaluate(async()=>{
    const api=Yingye
    const csv=api.parseData('\uFEFF地区,分组 A,分组 B\r\n"湖北,武汉",18.2%,0％\r\n"深圳 ""南山""",3%,22.5%',{chart:true})
    const tsv=api.parseData('测量\t处理甲\t处理乙\n一\t0\t−2.5\n二\t1e-2\t3',{chart:true})
    const cell=api.parseData('"带\n换行","逗号,与空格"\n甲,乙')
    const bad=['标签,数值\n甲,','甲,7\n乙,','甲,13\n乙,11,12','"甲,12'].every(s=>{try{api.parseData(s,{chart:true});return false}catch{return true}})
    const shared='<style>table{width:880px;height:340px;position:absolute;left:170px;top:120px;font:24px Arial;color:#153056;border-top:3px solid #28426A;background:#fff}td{padding:14px;text-align:right}td:first-child{text-align:left;width:48%}th{color:#304060}</style>'
    const rows='<thead><tr><th>样本</th><th>甲</th><th>乙</th></tr></thead><tbody><tr><td>一</td><td>31.4%</td><td>25.1%</td></tr><tr><td>二</td><td>21.7%</td><td>40.0%</td></tr></tbody>'
    const p=api.parse(shared+'<article><table data-id="tbl" data-table-style="threeLine">'+rows+'</table></article>'+
      '<article><table data-id="pair" data-chart="horizontal" data-axis data-percent data-decimals="1" data-min="0" data-max="0.5" data-step="0.1" data-legend-position="top" data-palette="#4572ED,#058269">'+rows+'</table></article>')
    const template=api.toCanvas(p,1).layers[0]
    p.slides.push({type:'canvas',layers:[{...template,chartType:'line',labels:false,axis:true,legend:false}]})
    p.slides.push({type:'canvas',layers:[{...template,chartType:'pie',series:['比重'],data:[['甲',10],['乙',20]],legend:true}]})
    p.slides.push({type:'canvas',layers:[{...template,chartType:'bar',series:tsv.series,data:tsv.data,percent:false,min:-3,max:4,step:1}]})
    window.chartBook=p
    const blob=await api.exportPptx(p)
    const q=(await api.importPptx(blob)).project
    const r=(await api.importPptx(await api.exportPptx(q))).project
    const [a,b,c,d,e]=r.slides.map(s=>s.layers[0])
    const wrong=[{min:.12},{max:.14},{step:-1},{decimals:1.5},{series:['bad']},{chartType:'pie'},{legend:1}].every(s=>
      api.validate({name:'invalid',slides:[{type:'canvas',layers:[{...template,...s}]}]}).length)
    const badTable=[{colWidths:[20]},{rowHeights:[0,0,0]},{colAlign:['bad','right','center']}].every(s=>
      api.validate({name:'invalid',slides:[{type:'canvas',layers:[{...a,...s}]}]}).length)
    const overflow=api.warnings({name:'overflow',slides:[{type:'canvas',layers:[{...a,w:72}]}]})
    const cue={name:'候选',slides:[{type:'canvas',layers:[
      {x:80,y:60,w:480,h:180,type:'text',text:'大字',color:'#000000',warp:'textPlain',id:'art'},
      {x:80,y:420,w:480,h:180,type:'text',text:'保留',color:'#222222',size:110,id:'note'}]}]}
    const actual=await api.renderSlide({name:'empty',slides:[{type:'canvas',layers:[]}]})
    const {suggestions}=await api.compareExport(cue,0,actual)
    const after=api.applyPatches(cue,suggestions)
    return {csv,tsv,cell,bad,wrong,badTable,overflow,a,b,c,d,e,suggestions,after:api.getEditability(after).text}
  })
  const {csv,tsv,cell,bad,wrong,badTable,overflow,a,b,c,d,e,suggestions,after}=result
  assert.deepEqual(csv.data,[['湖北,武汉',.182,0],['深圳 "南山"',.03,.225]])
  assert.deepEqual(tsv.data,[['一',0,-2.5],['二',.01,3]])
  ok(csv.percent&&cell.rows[0][0]==='带\n换行'&&cell.rows[0][1]==='逗号,与空格'&&bad,'CSV、TSV 支持双引号、换行、百分数与负数，不把空值改为零')
  ok(wrong&&badTable&&overflow.length,'校验数轴范围、系列数量、列对齐、行列尺寸与表格溢出')
  ok(a.tableStyle==='threeLine'&&a.ruleWidth===3&&a.colWidths[0]>a.colWidths[1]*1.7&&a.padding===14&&a.colAlign.join()==='left,right,right'&&a.rows[1][1]==='31.4%','HTML 三线表原生导出，列宽、边距与单元格内容两轮往返')
  ok(b.chartType==='horizontal'&&b.series.join()==='甲,乙'&&b.percent&&b.decimals===1&&b.ink==='#153056'&&b.axis&&b.step===.1&&b.max===.5&&b.palette[1]==='#058269'&&b.legend&&b.legendPosition==='top','HTML 图表、数轴、百分比、颜色和图例两轮往返')
  ok(c.chartType==='line'&&!c.legend&&!c.labels&&d.chartType==='pie'&&d.percent&&d.legend&&e.min===-3&&e.data[0][2]===-2.5,'折线、饼图和有负值的柱状图原生往返')
  ok(suggestions.length===1&&suggestions[0].id==='art'&&after.editable===1,'差异分析只推荐特殊文字层，修改可直接应用')
  await exportPptx(page,file('research.pptx'),'chartBook')
  const z=await JSZip.loadAsync(fs.readFileSync(file('research.pptx')))
  const books=z.file(/^ppt\/embeddings\/.*\.xlsx$/)
  assert.equal(books.length,4)
  const wb=await JSZip.loadAsync(await books[0].async('nodebuffer'))
  const cells=await wb.file('xl/worksheets/sheet1.xml').async('string')
  const sheet=await z.file('ppt/slides/slide1.xml').async('string')
  ok(cells.includes('0.314')&&sheet.includes('<a:tbl>')&&sheet.includes('algn="r"')&&sheet.includes('a:lnT w="28575"'),'原生 Excel 内嵌原比例数值，三线表用真实边框与对齐')
  await page.evaluate(()=>Yingye.preview({name:'图表编辑',slides:[{type:'canvas',layers:[]}]}))
  await page.click('#addChart')
  const input=page.getByLabel('数据 · 逗号或制表符分隔')
  await input.fill('类目\t甲\t乙\n一\t4.6%\t9.6%\n二\t12.5%\t18.9%')
  await input.press('Tab')
  await page.getByLabel('图表类型').selectOption('horizontal')
  await page.getByLabel('小数精度').selectOption('1')
  await page.getByLabel('数轴与网格线').selectOption('true')
  const layer=await page.evaluate(()=>Yingye.getProject().slides[0].layers[0])
  await page.getByLabel('图表类型').selectOption('scatter')
  assert.equal(await page.getByLabel('图表类型').inputValue(),'horizontal')
  await input.fill('X,甲,乙\n-2,1,2\n0,3,4')
  await input.press('Tab')
  await page.getByLabel('图表类型').selectOption('scatter')
  await page.getByLabel('连线方式 乙',{exact:true}).selectOption('line')
  await input.fill('X,改名\n-2,1\n0,3')
  await input.press('Tab')
  const chart=await page.evaluate(()=>Yingye.getProject().slides[0].layers[0])
  ok(chart.chartType==='scatter'&&chart.data[0][0]==-2&&chart.series[0]==='改名'&&!chart.scatterLines.length,'无效散点图类型回退，更新列数时清理已删除的连线系列')
  ok(layer.chartType==='horizontal'&&layer.data[1][1]===.125&&layer.decimals===1&&layer.axis&&layer.percent&&layer.series.join()==='甲,乙','属性面板直接粘贴电子表格并切换图表、数轴与精度')
}
async function scatterChecks(page){
  const result=await page.evaluate(async()=>{
    const chart={type:'chart',id:'scatter',chartType:'scatter',x:66,y:40,w:600,h:470,
      xMin:-4,xMax:5,xStep:1,min:-4,max:6,step:2,pointSize:8,
      data:[[-4,-4,0],[-2,-2,1.245],[0,0,-1],[3,3,3.5],[5,5,4.5]],series:['参考','实测'],scatterLines:[0]}
    const eq={type:'formula',id:'eq',x:700,y:165,w:536,h:150,size:45,formula:'E=\\frac{1}{N}\\sum_{i=1}^{N}|X_i-Y_i|'}
    const p=window.scatterTest={name:'散点与公式',slides:[{type:'canvas',layers:[chart,eq]}]}
    const q=await Yingye.importPptx(await Yingye.exportPptx(p))
    const r=await Yingye.importPptx(await Yingye.exportPptx(q.project))
    const invalid=[{xStep:0},{xMin:-2},{scatterLines:[2]},{data:[['missing',2,3]]}].every(diff=>
      Yingye.validate({name:'invalid',slides:[{type:'canvas',layers:[{...chart,...diff}]}]}).length)
    return {layers:r.project.slides[0].layers,invalid,warnings:[...q.warnings,...r.warnings]}
  })
  const [s,e]=result.layers
  assert.deepEqual(result.warnings,[])
  ok(s.chartType==='scatter'&&s.scatterLines.join()==='0'&&s.data[1][2]===1.245&&s.step===2&&s.xMin===-4&&s.xStep===1&&s.data[2][1]===0&&result.invalid,'数值散点图保留负坐标、零和参考线，检查横轴与系列')
  ok(e.type==='formula'&&e.formula.includes('∑')&&e.formula.includes('i=1'),'求和与同位上下标公式两轮回读')
  await exportPptx(page,file('scatter.pptx'),'scatterTest')
  const z=await JSZip.loadAsync(fs.readFileSync(file('scatter.pptx')))
  const slide=await z.file('ppt/slides/slide1.xml').async('string')
  const chart=await z.file(/^ppt\/charts\/chart\d+\.xml$/)[0].async('string')
  const sheet=await JSZip.loadAsync(await z.file(/^ppt\/embeddings\/.*\.xlsx$/)[0].async('nodebuffer'))
  const cells=await sheet.file('xl/worksheets/sheet1.xml').async('string')
  ok(slide.includes('m:sSubSup')&&chart.includes('<c:scatterChart>')&&chart.includes('Sheet1!$A$2:$A$6')&&cells.includes('1.245')&&cells.includes('r="A4"><v>0</v>'),'真实双数轴、Excel 横坐标及 Office Math 同位上下标')
}
async function trialChecks(page){
  const out=await page.evaluate(async()=>{
    const api=Yingye
    const style={type:'text',text:'Glow',warp:'textPlain',x:280,y:210,w:600,h:200,color:'#EC4888',size:100}
    const layers=['a','b','c'].map((id,i)=>({...style,id,glow:{color:'#ABCDEF',radius:5+i}}))
    const group={id:'locked',type:'group',x:0,y:0,w:1000,h:500,locked:true,children:[{...style,id:'z'}]}
    const name='Yingye Missing Face 01759'
    const p={name:'对照',slides:[0,1].map(i=>({type:'canvas',id:'s'+i,layers:[
      ...layers,group,{...style,id:'f',font:name,warp:undefined,y:430,text:'字体核查'}]}))}
    const before=JSON.stringify(p)
    const actual=await api.renderSlide({name:'空白',slides:[{type:'canvas',layers:[]}]})
    const exact=await api.renderSlide(p,1)
    const report=await api.compareExport(p,1,actual,{limit:1})
    const trial=await api.createTrials(p,1,actual)
    const rows=trial.project.slides.map(s=>s.layers.filter(l=>l.exportAs==='image').map(l=>l.id))
    const best=await api.compareTrials(trial,[actual,actual,exact,actual])
    const tied=await api.compareTrials(trial,[exact,exact,exact,exact])
    const res=api.applyPatches(p,best.patches)
    const invalid=[]
    for(const action of [()=>api.createTrials(p,1,exact),()=>api.createTrials(p,1,actual,{limit:0}),()=>api.compareTrials(trial,[actual])]){
      try{await action()}catch(e){invalid.push(e.message)}
    }
    window.trialTest=trial.project
    window.origTrialTest=p
    return {font:(await api.fontReport(p)).find(f=>f.name===name),rows,unchanged:before===JSON.stringify(p),
      tie:report.tieCount,limit:report.suggestions.length,best,tied,invalid,kept:api.getEditability(res).text}
  })
  assert.deepEqual(out.rows,[[],['a'],['b'],['c']])
  ok(out.unchanged&&out.tie===3&&out.limit===1&&out.invalid.length===3,'并列候选独立对照，跳过锁定组合，不修改原稿，检查页数')
  ok(out.best.best.id==='b'&&out.best.best.mae===0&&out.best.patches[0].index===1&&out.tied.best.page===1&&out.tied.patches.length===0,'对照结果按整页误差选优，并列时保留原层')
  ok(out.font.source==='unavailable'&&out.font.pages.join()==='0,1'&&out.font.fallback,'缺失字体报告列出受影响的页面和替代候选')
  await exportPptx(page,file('trial.pptx'),'trialTest')
  const z=await JSZip.loadAsync(fs.readFileSync(file('trial.pptx')))
  const xml=await z.file('ppt/slides/slide3.xml').async('string')
  const notes=await z.file('ppt/notesSlides/notesSlide3.xml').async('string')
  ok((xml.match(/<p:pic>/g)||[]).length===1&&notes.includes('仅把 b 转成图片'),'候选对照稿只转指定一层，备注标出原始对象 ID')
  await page.evaluate(()=>Yingye.preview(origTrialTest,1))
  await page.click('[data-tab="review"]')
  async function choose(label,files){
    const [item]=await Promise.all([page.waitForEvent('filechooser'),page.getByText(label,{exact:true}).click()])
    await item.setFiles(files)
  }
  const [blank,exact]=await page.evaluate(async()=>[
    await Yingye.renderSlide({name:'空白',slides:[{type:'canvas',layers:[]}]}),await Yingye.renderSlide(origTrialTest,1)])
  const image=(n,src)=>({name:'slide-'+n+'.png',mimeType:'image/png',buffer:Buffer.from(src.split(',')[1],'base64')})
  await choose('与实际放映截图比较',image(1,blank))
  await choose('导入对照稿的 4 张整页截图',[image(30,exact),image(40,blank),image(2,blank),image(1,blank)])
  await page.getByText('采用第 3 页设置',{exact:true}).click()
  const adopted=()=>page.evaluate(()=>Yingye.getProject().slides[1].layers.find(v=>v.id==='b').exportAs)
  assert.equal(await adopted(),'image')
  await page.click('#undo')
  ok(!await adopted(),'实际界面按文件名数字排序导入截图，可采用与撤销指定设置')
}
async function pathRecoveryChecks(page){
  const result=await page.evaluate(async()=>{
    const words={id:'ring',type:'text',x:20,y:40,w:510,h:220,size:42,textPath:{d:'M10 120 Q 255 0 500 120',start:.03,end:.96},
      runs:[{text:' A  ',color:'#2468A0'},{text:'字 母 B ',bold:true,size:54}],href:'https://example.org/index',
      animations:[{type:'rise',duration:500,trigger:'click'},{type:'spin',duration:200,degrees:45,trigger:'after'}]}
    const p=window.pathRecovery={name:'弧线',slides:[{type:'canvas',layers:[{
      type:'group',id:'large',x:50,y:70,w:1100,h:550,viewW:550,viewH:275,children:[words]}]}]}
    const read=async blob=>(await Yingye.importPptx(blob)).project.slides[0].layers[0].children[0]
    const blob=await Yingye.exportPptx(p)
    const unedited=await read(blob)
    const key='ppt/slides/slide1.xml',z=await JSZip.loadAsync(blob)
    const xml=await z.file(key).async('string')
    const changed=async text=>{
      z.file(key,text)
      return read(await z.generateAsync({type:'blob'}))
    }
    const after=await changed(xml.replace('<a:t>字</a:t>','<a:t>改</a:t>'))
    const invalid=await changed(xml.replace('checksum="','checksum="0'))
    const missing=await changed(xml.replace(/ curve="[^"]+"/,''))
    const restored=(await Yingye.importPptx(blob)).project
    const a=await Yingye.renderSlide(p,0),b=await Yingye.renderSlide(restored,0)
    return {unedited,after,invalid:invalid.type,missing:missing.type,mae:(await Yingye.compareExport(p,0,b)).mae,
      changed:a!==b,old:JSON.stringify(p)}
  })
  const {unedited:l,after,invalid,missing,mae}=result
  ok(l.text===' A  字 母 B '&&l.textPath.start===.03&&l.size===84&&l.runs[1].size===108&&l.href==='https://example.org/index'&&l.animations.length===2&&mae<.05,'整句恢复路径文字的空格、混排、缩放、链接、时序和布局')
  ok(after.type==='group'&&after.children.map(c=>c.text).join('')==='A改母B'&&invalid==='group'&&missing==='group','外部修改或缺失扩展时保留真实单字，避免覆盖修改')
  await exportPptx(page,file('pathtext.pptx'),'pathRecovery')
}
async function viewerChecks(page){
  const {pathToFileURL}=require('node:url')
  const checks=await page.evaluate(async()=>{
    const src={name:'阅览文稿',slides:[
      {type:'canvas',id:'top',title:'第一页',notes:'请勿在默认阅览版包含这句讲稿',layers:[
        {id:'topic',type:'text',text:'海浪 </script> & 岸',size:49,x:30,y:40,w:800,h:180},
        {id:'move',type:'group',name:'去第二页',jump:'end',x:200,y:320,w:380,h:160,rotate:8,
          children:[{id:'body',type:'rect',x:0,y:0,w:380,h:160,color:'#AA3300'}]}
      ]},
      {type:'canvas',id:'end',title:'第二页',layers:[
        {id:'link',type:'text',name:'延伸阅读',text:'落日散射',href:'https://example.org/paper',x:56,y:72,w:400,h:100}
      ]}
    ]}
    const options={width:640,notes:true}
    const gallery=await Yingye.exportViewer([src,src],options)
    const data=await Yingye.viewerData(src,options)
    const invalid=[]
    for(const opts of [{width:90},{quality:1.5}])try{await Yingye.viewerData(src,opts)}catch(e){invalid.push(e.message)}
    Yingye.preview(src)
    return {first:data.pages[0],type:gallery.type,invalid}
  })
  ok(checks.invalid.length===2&&checks.type.startsWith('text/html')&&checks.first.notes&&checks.first.links[0].page===1&&checks.first.image.startsWith('data:image/jpeg;'),'导出独立离线阅览版，支持多稿、可选讲稿和旋转跳转区域')
  await page.click('#file')
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#saveViewer')])
  await download.saveAs(file('reader.html'))
  const copy=fs.readFileSync(file('reader.html'),'utf8')
  assert(!copy.includes('请勿在默认阅览版包含这句讲稿'))
  const reader=await page.context().browser().newPage({locale:"zh-CN"})
  reader.setDefaultTimeout(6000)
  const errors=[]
  reader.on('pageerror',err=>errors.push(err.message))
  reader.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  try{
    await reader.goto(pathToFileURL(file('reader.html')).href)
    assert.equal(await reader.locator('#labels').textContent(),'海浪 </script> & 岸')
    await reader.locator('[aria-label="去第二页"]').click()
    assert.equal(await reader.innerText('#number'),'02')
    await reader.evaluate(()=>{window.open=(...args)=>window.opened=args})
    await reader.locator('[aria-label="延伸阅读"]').click()
    assert.deepEqual(await reader.evaluate(()=>opened),['https://example.org/paper','_blank','noopener,noreferrer'])
    await reader.keyboard.press('ArrowLeft')
    assert.equal(await reader.innerText('#number'),'01')
    await reader.keyboard.press('/')
    await reader.fill('#filter','散射')
    assert.equal(await reader.locator('.card').count(),1)
    await reader.keyboard.press('Enter')
    await reader.setViewportSize({width:390,height:844})
    assert.equal(await reader.innerText('#number'),'02')
    assert(await reader.evaluate(()=>document.body.scrollWidth<=innerWidth&&$('art').naturalWidth===1600))
    ok(!errors.length,'离线阅览不包含默认讲稿，保留特殊字符、搜索、页内导航与外链，无自动网络请求')
  }finally{await reader.close()}
}
async function stackedTextChecks(page){
  const result=await page.evaluate(async()=>{
    const A=Yingye
    function heading(id,x,y,opts={}){
      return {type:'text',id,x,y,w:420,h:150,text:'回声',size:84,warp:'textPlain',...opts}
    }
    const p={name:'多层文字',slides:[{type:'canvas',layers:[
      heading('a',80,30,{color:'#FFCC44'}),heading('b',80,42,{color:'#112233',stroke:{color:'#664422',width:3}}),
      heading('c',80,53,{color:'#FF4444',animation:{type:'fade',duration:400}}),heading('body',80,450),
      {type:'group',id:'others',x:650,y:250,w:560,h:350,locked:true,children:[heading('x',0,0),heading('y',0,10)]}
    ]}]}
    const old=JSON.stringify(p)
    const groups=A.textStacks(p,0)
    const q=A.replaceStack(p,0,'b','山谷')
    const r=(await A.importPptx(await A.exportPptx(q))).project
    let bad=0
    for(const id of ['body','x','missing']){
      try{A.replaceStack(p,0,id,'失效')}catch{bad++}
    }
    const review=(await A.review(q)).pages[0]
    A.preview(p)
    return {groups,unchanged:JSON.stringify(p)===old,items:r.slides[0].layers.slice(0,4),bad,review:review.problems.some(v=>v.stack?.length===3)}
  })
  assert.deepEqual(result.items.map(l=>l.text),['山谷','山谷','山谷','回声'])
  ok(result.unchanged&&result.groups.length===2&&result.bad===3&&result.review,'只识别同组重叠大字，锁定组合及独立同名文字保持不变')
  ok(result.items[1].stroke.width===3&&result.items[2].animation.type==='fade'&&result.items[0].color==='#FFCC44','叠字整体替换保留描边、动画与各层颜色')
  await page.locator('summary').filter({hasText:'联动改字'}).click()
  await page.getByLabel('联动改字 回声',{exact:false}).first().fill('回响')
  await page.getByText('替换这 3 层',{exact:true}).click()
  const read=()=>page.evaluate(()=>Yingye.getProject().slides[0].layers.slice(0,4).map(l=>l.text))
  assert.deepEqual(await read(),['回响','回响','回响','回声'])
  await page.click('#undo')
  ok((await read()).every(v=>v==='回声'),'界面一键修改和撤销整组叠字')
}
async function numericTableChecks(page){
  const rows=[['原样','编号','其他'],[12,'12',0],[-1.25,2e-7,'004'],['0.00','1.5',4]]
  const check=await page.evaluate(async rows=>{
    const A=Yingye
    const p={name:'混合单元格',slides:[{type:'canvas',layers:[
      {id:'stats',type:'table',x:80,y:80,w:800,h:350,rows,tableStyle:'threeLine'}
    ]}]}
    const blob=await A.exportPptx(p)
    const extract=async file=>(await A.importPptx(file)).project
    const read=p=>p.slides[0].layers[0].rows
    const first=await extract(blob),second=await extract(await A.exportPptx(first))
    const archive=await JSZip.loadAsync(blob),name='ppt/slides/slide1.xml'
    const xml=await archive.file(name).async('string')
    async function revise(changes){
      archive.file(name,changes)
      return read(await extract(await archive.generateAsync({type:'uint8array'})))
    }
    const edited=await revise(xml.replace('>12</a:t>','>001</a:t>').replace('>0</a:t>','>5.00</a:t>')
      .replace('>-1.25</a:t>','>12%</a:t>').replace('>2e-7</a:t>','>8.75</a:t>').replace('>4</a:t>','>N/A</a:t>'))
    const foreign=await revise(xml.replaceAll('urn:yingye:identity:1','urn:unrelated'))
    return {first:read(first),second:read(second),edited,foreign}
  },rows)
  assert.deepEqual(check.first,rows)
  assert.deepEqual(check.second,rows)
  assert.deepEqual(check.edited,[rows[0],['001','12','5.00'],['12%',8.75,'004'],['0.00','1.5','N/A']])
  assert.deepEqual(check.foreign,rows.map(row=>row.map(String)))
  ok(true,'混合表格两轮回读保留数字与编号，编辑后以当前内容为准，忽略无关扩展')
}
async function multiMotionChecks(page){
  const stats=await page.evaluate(async()=>{
    const api=Yingye
    const clips=[
      {type:'move',trigger:'with',duration:1000,dx:400,dy:0,easing:'easeInOut',order:1},
      {type:'spin',degrees:180,trigger:'with',duration:1000,order:2},
      {type:'scale',trigger:'with',duration:1000,factor:.5,order:3},
      {type:'fadeOut',trigger:'after',duration:250,delay:125,order:4}]
    const p={name:'复合动画',slides:[{type:'canvas',bg:'#000000',advance:100,layers:[
      {id:'ship',type:'rect',x:40,y:160,w:120,h:80,color:'#FF0000',animations:clips},
      {id:'star',type:'ellipse',x:920,y:140,w:20,h:20,color:'#DDEEFF',animations:[
        {type:'fade',duration:250,trigger:'with',order:0},{type:'hide',duration:100,trigger:'click',delay:80,order:5}]}
    ]}]}
    window.combined=p
    const seq=await api.createTimeline(p,{width:1280,clickDelay:150})
    function sample(t,x,y=200){
      return seq.draw(t).getContext('2d').getImageData(x,y,1,1).data[0]
    }
    const samples=[sample(250,150),sample(250,223),sample(500,300,242),sample(500,340),sample(1010,500),sample(1250,500),sample(1390,500)]
    const back=await api.importPptx(await api.exportPptx(p))
    const plan=project=>api.motionPlan(project,0).map(r=>[r.type,r.trigger,r.start,r.end,r.step,r.easing])
    const html=api.parse('<article><p data-effects=\''+JSON.stringify(clips)+'\'>一段轨迹</p></article>')
    return {samples,original:plan(p),back:plan(back.project),html:plan(html),factor:back.project.slides[0].layers[0].animations?.[2]?.factor,
      valid:!api.validate(back.project).length,duration:seq.duration,manual:seq.manual}
  })
  assert.deepEqual(stats.samples.slice(0,5),[255,0,255,0,255])
  ok(stats.samples[5]>=126&&stats.samples[5]<=129&&stats.samples[6]===0,'同时运动、旋转、缩放及延迟淡出逐帧验证')
  assert.deepEqual(stats.back,stats.original)
  ok(stats.factor===.5&&stats.valid&&stats.manual===1&&stats.duration===1805,'跨对象动画顺序、缓动和相对延迟往返一致')
  ok(stats.html.map(r=>r[0]).join(',')==='move,spin,scale,fadeOut','HTML data-effects 动画序列')
  await exportPptx(page,file('combined.pptx'),'combined')
  await page.evaluate(()=>Yingye.preview(window.combined))
  await page.locator('[data-tab="motion"]').click()
  await page.getByLabel('后移动画 1',{exact:true}).click()
  let order=await page.evaluate(()=>Yingye.motionPlan(Yingye.getProject()).map(x=>x.id))
  ok(order.join(',')==='ship,star,ship,ship,ship,star','播放顺序脱离图层叠放顺序')
  await page.locator('.motionStep button:first-child').first().click()
  await page.getByText('追加动画',{exact:true}).click()
  await page.getByLabel('动画效果').selectOption('wipeOut')
  const last=await page.evaluate(()=>Yingye.motionPlan(Yingye.getProject()).at(-1))
  ok(last.type==='wipeOut'&&last.id==='ship','追加一段新效果并修改类型')
}
async function artChecks(page){
  await page.evaluate(()=>Yingye.preview({name:'海报',slides:[{type:'canvas',layers:[]}]}))
  await page.locator('[data-menu="wordArt"]').click()
  await page.locator('[data-word-art="chrome"]').click()
  const get=()=>page.evaluate(()=>Yingye.getProject().slides[0].layers.at(-1))
  ok((await get()).warp==='textPlain'&&(await get()).gradient.stops.length>5,'从艺术字面板插入可编辑金属字')
  await page.getByLabel('艺术字样式').selectOption('neon')
  await page.getByText('添加倒影',{exact:true}).click()
  ok((await get()).glow?.radius>0&&(await get()).reflection?.length>0&&!(await get()).gradient,'更换预设及叠加倒影')
  await page.getByLabel('文字变形').selectOption('path')
  await page.getByLabel('文字路径 d').fill('M12 90 Q122 20 350 90')
  ok((await get()).textPath?.d.endsWith('350 90'),'在设计面板修改文字路径')
  const report=await page.evaluate(async()=>{
    const A=Yingye
    const svg=A.parseSVG('<svg width="400" height="80"><defs><linearGradient id="ink"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs><path d="M0 40 Q200 0 400 40" fill="none" stroke="url(#ink)" stroke-width="10"/></svg>')
    const html=A.parse('<article data-advance="1500"><h1 style="color:transparent;-webkit-text-stroke:2px #F05212">镂空</h1><p data-word-art="neon">灯光</p><p data-warp="textWave1">海浪</p></article>')
    const web=A.toCanvas(html,0)
    function label(text,style,i){return {type:'text',id:'w'+i,text,x:50+(i%2)*615,y:44+Math.floor(i/2)*213,w:526,h:133,size:104,align:'center',wrap:false,...style}}
    const p={name:'艺术字预览',slides:[{type:'canvas',bg:'#241043',layers:[
      label('金属',{wordArt:'chrome'},0),label('夜光',A.wordArt('neon',99),1),label('镜面',A.wordArt('mirror',103),2),
      label('波浪',A.wordArt('ripple',123),3),label('轮廓',A.wordArt('outline',102),4),
      label('月相变化',{color:'#FFFFFF',size:60,textPath:{d:'M10 100 C100 -80 355 200 503 45'},animation:{type:'rise',trigger:'click'}},5)
    ]},web,{type:'canvas',layers:[svg.layer]}]}
    window.typeDeck=p
    const blob=await A.exportPptx(p)
    const imported=await A.importPptx(blob)
    const back=imported.project.slides[0].layers
    const xml=await (await JSZip.loadAsync(blob)).file('ppt/slides/slide1.xml').async('string')
    const draw=await A.renderSlide(p,0,{width:700})
    return [
      web.layers.find(l=>l.text==='镂空')?.stroke?.width===2&&web.layers[0].fillOpacity===0&&web.advance===1500,
      web.layers[1].glow&&web.layers[2].warp==='textWave1',
      ['prstTxWarp','textWave1','a:glow','a:reflection','a:gradFill','p:grpSp','p:timing'].every(n=>xml.includes(n))&&!xml.includes('<p:pic>'),
      back[0].gradient?.stops?.length>5&&back[1].glow?.radius>4&&Math.abs(back[2].reflection?.length-.68)<.001&&back[3].warp==='textWave1',
      back[4].fillOpacity===0&&back[4].stroke?.gradient?.stops.length===3&&back[5].text==='月相变化'&&back[5].textPath.d.endsWith('503 45')&&back[5].animation?.type==='rise',
      imported.project.slides[2].layers[0]?.children[0].stroke?.gradient?.stops.length===2,
      !A.validate(imported.project).length&&draw.length>20000&&A.getEditability(p).native>1,
      A.validate({name:'校验',slides:[{type:'canvas',layers:[label('错',{warp:'text-invalid'},0)]}]}).length===1
    ]
  })
  const names=['网页空心字及自动切页','网页艺术字和变形','文字原生效果且无图片','铬色、发光、倒影与原生变形回读','渐变轮廓、路径文字、组合动画回读','SVG 渐变线条回读','艺术字预览、编辑性与再导入','拒绝无效文字变形']
  report.forEach((value,i)=>ok(value,names[i]))
  await exportPptx(page,file('type.pptx'),'typeDeck')
}
async function motionChecks(page){
  const report=await page.evaluate(async()=>{
    const s=(type,a={})=>({type,trigger:'with',duration:300,...a})
    const p={name:'时序',slides:[
      {type:'canvas',advance:90,layers:[
        {type:'rect',id:'train',morph:'train',x:45,y:300,w:116,h:110,animation:s('move',{dx:200,dy:-35})},
        {type:'ellipse',id:'moon',x:655,y:330,w:64,h:64,animation:s('move',{path:'M0 0 Q250 -200 450 -20'})},
        {type:'rect',id:'wheel',x:370,y:330,w:90,h:24,animation:s('spin',{degrees:225})},
        {type:'text',id:'headline',x:40,y:46,w:650,h:112,size:65,text:'出发',animation:s('wipe')}
      ]},
      {type:'canvas',transition:'morph',duration:250,layers:[{type:'rect',id:'train',morph:'train',x:840,y:260,w:170,h:155}]}
    ]}
    window.transitionsCase=p
    const seq=await Yingye.createTimeline(p,{width:512,hold:40})
    const before=seq.render(0),during=seq.render(144),end=seq.render(659)
    const read=await Yingye.importPptx(await Yingye.exportPptx(p))
    const {slides}=read.project
    const recorded=await Yingye.exportMovie(p,{width:512,hold:40,fps:24})
    return [seq.duration,before!==during&&during!==end,slides[0].advance,slides[1].duration,slides[1].transition,
      slides[0].layers.map(l=>l.animation),recorded.size]
  })
  assert.deepEqual(report.slice(0,5),[680,true,90,250,'morph'])
  ok(true,'按毫秒定位动画帧及回读自动换页')
  const [linear,curve,spin,wipe]=report[5]
  ok(linear.dx===200&&linear.dy===-35&&curve.path.startsWith('M 0 0 C')&&spin.degrees===225&&wipe.type==='wipe','直线、曲线、旋转、擦除往返保留')
  ok(report[6]>900,'本地录制 WebM')
  await exportPptx(page,file('motion.pptx'),'transitionsCase')
  await page.evaluate(()=>Yingye.preview(window.transitionsCase))
  await page.locator('[data-tab="motion"]').click()
  await page.getByText('查看动效时间轴',{exact:true}).click()
  await page.waitForSelector('#movieFrame canvas')
  await page.locator('#seekMovie').fill('144')
  ok((await page.locator('#movieTime').innerText()).includes('0.14'),'拖动预览时间轴')
  await page.click('#closeMovie')
  const r=await page.locator('#stage').boundingBox()
  const xy=(x,y)=>[r.x+x*r.width/1280,r.y+y*r.height/720]
  await page.mouse.click(...xy(93,352))
  await page.mouse.move(...xy(303,320))
  await page.mouse.down()
  await page.mouse.move(...xy(333,342),{steps:4})
  await page.mouse.up()
  const dx=await page.evaluate(()=>Yingye.getProject().slides[0].layers[0].animation.dx)
  ok(Math.abs(dx-230)<3,'画布拖动运动路径终点')
  await page.click('#present')
  await page.waitForSelector('#presentation[open]')
  await page.getByText('2 / 2',{exact:true}).last().waitFor()
  await page.keyboard.press('Escape')
  await page.locator('#presentation[open]').waitFor({state:'hidden'})
  ok(true,'实际放映自动切页')
}
async function standalone(){
  const {execFileSync}=require('node:child_process')
  const project={name:'独立演示',assets:{lake:'data:image/jpeg;base64,'+fs.readFileSync(path.resolve(__dirname,'../assets/0.jpg'),'base64')},
    slides:[{title:'工程中的湖',image:'lake'},{title:'旧工程的日出',image:'dawn'}]}
  fs.writeFileSync(file('portable.json'),JSON.stringify(project))
  execFileSync(process.execPath,['build.cjs','--project',file('portable.json'),file('portable.html')],{cwd:path.resolve(__dirname,'..')})
  await withStudio(async page=>{
    const res=await page.evaluate(()=>{
      const p=Yingye.getProject()
      return [Object.keys(photos).join(','),!!headphones,sourceOf('lake',p)===p.assets.lake,Yingye.validate(p).length]
    })
    assert.deepEqual(res,['dawn',false,true,0])
    await page.click('#file')
    await page.click('#newDeck')
    await page.click('#file')
    await page.click('#sampleStarter')
    assert.equal(await page.evaluate(()=>Yingye.getProject().name),'独立演示')
    ok(true,'独立版重开工程，只嵌入引用的旧示例')
  },file('portable.html'))
  await withStudio(async page=>{
    const b=await page.evaluate(async p=>{
      const zip=await JSZip.loadAsync(await Yingye.exportPptx(p))
      const notes=await zip.file('ppt/notesSlides/notesSlide1.xml').async('string')
      return !notes.includes('unsplash')&&p.assets.lake.split(',')[1]===await zip.file('ppt/media/yy-1.jpeg').async('base64')
    },project)
    ok(b,'工程图片优先，保留原图且没有无关署名')
  })
}
async function referencePage(page,source){
  const tab=await page.context().browser().newPage({viewport:{width:1280,height:720}})
  try{
    await tab.setContent('<!doctype html><style>*{box-sizing:border-box;margin:0;padding:0}article{position:relative;width:1280px;height:720px}svg{display:block}</style>'+source)
    return 'data:image/png;base64,'+(await tab.screenshot()).toString('base64')
  }finally{await tab.close()}
}
async function boxChecks(page){
  const source=[
    '<article style="background:#0c1424;padding:60px">',
    '<div data-id="badge" style="width:400px;height:195px;background:linear-gradient(120deg,#02bbfc,#004b7f);border:16px solid #edfcff;border-radius:56px"></div>',
    '<div data-id="accent" style="margin-top:50px;width:445px;height:166px;background:#23354f;border-left:16px solid #ff902b;border-bottom:6px solid #287bc2"></div>',
    '<div data-id="cut" style="position:absolute;left:560px;top:60px;width:570px;height:510px;background:#9bcfff;border-radius:10% 180px 23% 64px / 18% 48px 32% 0px;border:6px solid white"></div>',
    '<div style="position:absolute;left:70px;top:535px;width:350px;height:126px;background:#294675 linear-gradient(to right,transparent,#438eef);border-radius:64px 10px 64px 10px;border:4px solid #ffb511"></div>',
    '<div data-id="slice" style="position:absolute;left:770px;top:590px;width:340px;height:100px;background:#fa7766;clip-path:inset(10px 5% round 20px 4px / 28px 5px)"></div></article>'
  ].join('')
  const result=await page.evaluate(async({source,reference})=>{
    const A=Yingye,p=window.boxProject=A.parse(source)
    const diff=await A.compareExport(p,0,reference)
    const q=(await A.importPptx(await A.exportPptx(p))).project
    const after=await A.compareExport(q,0,reference)
    const item=id=>q.slides[0].layers.find(l=>l.id===id)
    return {mae:diff.mae,read:after.mae,badge:item('badge'),cut:item('cut').type,
      edges:item('accent').children.map(l=>l.id),slice:item('slice').type,stats:A.getEditability(p)}
  },{source,reference:await referencePage(page,source)})
  ok(result.mae<.7&&result.read<.7,'非对称圆角、透明渐变和分边框两轮渲染与浏览器基准一致')
  ok(result.badge.stroke.align==='inside'&&result.badge.gradient.stops.length===2&&Math.abs(result.badge.radius-56)<.001,'描边与渐变同属一个可编辑原生对象')
  assert.deepEqual(result.edges,['accent-bg','accent-edge-bottom','accent-edge-left'])
  ok(result.cut==='path'&&result.slice==='path'&&result.stats.native===result.stats.total,'独立边框和 inset 椭圆裁剪生成原生路径')
  await exportPptx(page,file('web-boxes.pptx'),'boxProject')
}

async function proofChecks(page){
  const result=await page.evaluate(async()=>{
    const api=Yingye
    const label=(id,y)=>({id,type:'text',warp:'textPlain',x:100,y,w:640,h:175,text:'LIGHT',size:116,
      color:'#1556CA',animation:{type:'fade',duration:410}})
    const p={name:'回读校样',slides:[0,1,2].map(i=>({id:'p'+i,type:'canvas',title:'页面 '+i,notes:'讲稿 '+i,layers:[
      label('title',80),{...label('keep',360),exportAs:'native'},
      {id:'group',type:'group',x:810,y:220,w:360,h:220,locked:true,children:[{...label('locked',0),x:0,w:280}]}]}))}
    const old=JSON.stringify(p)
    const exact=await api.renderSlide(p,0)
    const blank=await api.renderSlide({name:'空',slides:[{type:'canvas',layers:[]}]})
    const base=[blank,blank,exact]
    const summary=await api.compareDeck(p,base)
    const calls=[]
    let saved
    async function run(mode,options={}){
      const response=await api.refineExport(p,async(blob,{phase,index,count,pass})=>{
        if(mode==='retry')calls.push([phase,index,pass])
        if(!blob.size)throw Error('空文件')
        if(phase==='baseline'){saved=blob;return base}
        if(phase==='trial'){
          if(count!==2)throw Error('受到保护的对象进入对照稿')
          return {count,read:i=>i===0?blank:exact}
        }
        if(mode==='regression')return [exact,exact,blank]
        if(mode==='fail')return base
        return [exact,blank,exact]
      },options)
      return {...response,original:response.blob===saved}
    }
    const retry=await run('retry')
    const actual=await api.importPptx(retry.blob)
    const rejected=await run('regression'),fail=await run('fail'),cap=await run('cap',{maxChanges:1})
    let bad=0
    for(const f of [()=>api.applyPatches(p,[{id:'locked',index:0,changes:{text:'改动'}}]),
      ()=>api.compareDeck(p,base.slice(1)),()=>run('',{limit:13}),()=>run('',{maxChanges:-1}),()=>api.refineExport(p,null)]){
      try{await f()}catch{bad++}
    }
    return {bad,calls,kept:JSON.stringify(p)===old,exact:summary.pages[2].mae,patches:retry.report.patches,
      lower:retry.report.after.mae<retry.report.before.mae,text:retry.report.textAfter,
      cover:actual.project.slides[0].layers[0],next:actual.project.slides[1].layers[0].type,
      fallback:rejected.original&&fail.original&&rejected.report.patches.length===0&&fail.report.patches.length===0,
      limited:cap.report.patches.length===1&&cap.report.rejected[0].reason}
  })
  assert.deepEqual(result.patches,[{id:'title',index:0,changes:{exportAs:'image'}}])
  assert.deepEqual(result.calls.map(a=>a[0]),['baseline','trial','trial','verify','verify'])
  ok(result.kept&&result.lower&&result.exact===0&&result.text.editable===8,'整稿自动对照只接受复测改善的图层，撤回失败的单页并再导出')
  ok(result.cover.type==='image'&&result.cover.animation.duration===410&&result.next==='text','复核后的真实文件保留原动画及其他页面的原生文字')
  ok(result.bad===5&&result.fallback&&result.limited,'保护锁定组合和原生图层，未改页退化则返回原始文件，限制转图数量')
}

async function proofCliChecks(page){
  const {proofArgs,screenshotFiles,proof}=require('../scripts/proof.cjs')
  const {pathToFileURL}=require('node:url')
  const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'yingye-test-'))
  const shots=path.join(tmp,'截图')
  const input=path.join(tmp,'校样.json')
  const title='导出 </script> <em>比较</em>'
  try{
    fs.mkdirSync(shots)
    fs.writeFileSync(input,JSON.stringify({name:title,slides:[{type:'canvas',title,layers:[]},
      {type:'canvas',title:'第二张',bg:'#000000',layers:[]}]}))
    assert.throws(()=>proofArgs([input,tmp,'--screens='+shots,'--refine']))
    assert.throws(()=>proofArgs([input,tmp,'--threshold=500']))
    const options=proofArgs([input,tmp,'--refine','--limit=5','--min-gain=.8','--max-changes=1']).options
    assert.deepEqual(options,{limit:5,minGain:.8,maxChanges:1})
    for(let i=1;i<=12;i++)fs.writeFileSync(path.join(shots,'幻灯片 '+i+'.PNG'),'')
    assert.equal(path.basename(screenshotFiles(shots,12)[9]),'幻灯片 10.PNG')
    assert.throws(()=>screenshotFiles(shots,2))
    fs.renameSync(path.join(shots,'幻灯片 12.PNG'),path.join(shots,'13.PNG'))
    assert.throws(()=>screenshotFiles(shots,12))
    fs.rmSync(shots,{recursive:true})
    fs.mkdirSync(shots)
    for(const i of [1,2])await writeBlob(page,path.join(shots,'幻灯片'+i+'.png'),
      ()=>Yingye.renderSlide({name:'截图',slides:[{type:'canvas',layers:[]}]}))
    const dest=await proof(proofArgs([input,tmp,'--screens='+shots]))
    const report=JSON.parse(fs.readFileSync(path.join(dest,'report.json')))
    ok(dest!==tmp&&fs.existsSync(input)&&report.before.pages[0].mae===0&&report.after.pages[1].mae>200&&
      !fs.existsSync(path.join(dest,'verified.pptx')),'按数字页码核对外部截图，不覆盖用户文件或擅自采用修正')
    const viewer=await page.context().browser().newPage()
    const errors=[]
    viewer.on('pageerror',e=>errors.push(e.message))
    await viewer.goto(pathToFileURL(path.join(dest,'index.html')).href)
    assert.equal(await viewer.locator('#title').textContent(),'第二张')
    await viewer.focus('#drag')
    await viewer.keyboard.press('ArrowRight')
    assert.equal(await viewer.locator('#drag').inputValue(),'51')
    await viewer.click('#diff')
    await viewer.click('#objects button:first-child')
    assert.ok(await viewer.isVisible('#outline'))
    await viewer.keyboard.press('ArrowLeft')
    await viewer.click('#compare')
    await viewer.setViewportSize({width:360,height:780})
    const valid=await viewer.evaluate(async()=>{
      await Promise.all([...document.images].map(i=>i.decode()))
      return document.body.scrollWidth===innerWidth&&!document.querySelector('em')&&document.querySelector('#change').hidden
    })
    assert.deepEqual(errors,[])
    ok(valid&&await viewer.locator('#title').textContent()===title,'离线报告打开实图，支持键盘翻页、拖动比较、差异定位和窄屏')
    await viewer.close()
  }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}

withStudio(async page=>{
  page.setDefaultTimeout(15000)
  await ui(page)
  await model(page)
  await packages()
  await mediaPlayback(page)
  await motionChecks(page)
  await artChecks(page)
  await columnChecks(page)
  await pictureChecks(page)
  await jumpChecks(page)
  await poseChecks(page)
  await directionChecks(page)
  await groupedLinkChecks(page)
  await referenceChecks(page)
  await scaleChecks(page)
  await pictureFillChecks(page)
  await repeatChecks(page)
  await mergingChecks(page)
  await pdfChecks(page)
  await localExportChecks(page)
  await researchChecks(page)
  await scatterChecks(page)
  await trialChecks(page)
  await pathRecoveryChecks(page)
  await viewerChecks(page)
  await stackedTextChecks(page)
  await numericTableChecks(page)
  await multiMotionChecks(page)
  await autoMediaChecks(page)
  await proofCliChecks(page)
  await proofChecks(page)
  await boxChecks(page)
}).then(standalone).catch(e=>{console.error(e);process.exitCode=1})
