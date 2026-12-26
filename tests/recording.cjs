const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {spawnSync}=require('node:child_process')
const {withStudio}=require('../scripts/browser.cjs')
const {main:film,parseArgs}=require('../scripts/film.cjs')
const ok=s=>console.log('✓',s)
const dir=path.resolve('.build/test/recording'),file=name=>path.join(dir,name)
fs.mkdirSync(dir,{recursive:true})
// A short pulse at sample zero, followed by silence. Its origin is independent
// of the visual cue and can also be found after lossy audio encoding.
function pulse(){
  const samples=44100,buf=Buffer.alloc(44+samples*2)
  buf.write('RIFF');buf.writeUInt32LE(buf.length-8,4);buf.write('WAVEfmt ',8)
  buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(1,22)
  buf.writeUInt32LE(44100,24);buf.writeUInt32LE(88200,28)
  buf.writeUInt16LE(2,32);buf.writeUInt16LE(16,34);buf.write('data',36)
  buf.writeUInt32LE(samples*2,40)
  for(let i=0;i<441;i++)buf.writeInt16LE((i%12<6?1:-1)*20000,i*2+44)
  return buf
}
const p={name:'同步测试',slides:[
  {id:'one',type:'canvas',bg:'#000000',title:'A',notes:'未校订的讲稿',layers:[
    {id:'switch',type:'ellipse',x:100,y:300,w:120,h:120,color:'#555555'},
    {id:'picture',type:'rect',x:550,y:270,w:180,h:180,color:'#FFFFFF'}],
    interactions:[{id:'reveal',mode:'once',on:{event:'click',sourceId:'switch'},effects:[{targetId:'picture',type:'appear'}]}]},
  {id:'two',type:'canvas',bg:'#000000',title:'B',transition:'fade',duration:100,notes:'甲\n乙',layers:[
    {id:'last',type:'rect',x:550,y:270,w:180,h:180,color:'#00FF00',animation:{type:'fade',trigger:'click',duration:100}}]}]}
const actions=[{slideId:'one',sourceId:'switch',at:240},{slideId:'one',action:'end',at:600},
  {slideId:'two',action:'next',at:110},{slideId:'two',action:'end',at:400}]
const captions=[{slideId:'one',start:240,end:560,text:'亮起'}]
const src='data:audio/wav;base64,'+pulse().toString('base64')
const settings={actions,captions,narration:{src,offset:240,volume:.5},width:320}
async function check(page){
  const report=await page.evaluate(async({p,settings})=>{
    const stored=JSON.stringify(p)
    const reel=await Yingye.createTimeline(p,settings)
    const pixels=[]
    for(const t of [0,239,240,599,810,860,910,239,1240]){
      const c=await reel.seek(t)
      pixels.push([...c.getContext('2d').getImageData(160,90,1,1).data].slice(0,3))
    }
    const pcm=(await audioMix(reel)).getChannelData(0)
    const first=pcm.findIndex(x=>Math.abs(x)>.05)
    const {chapters,subtitles,duration,warnings}=reel
    const vtt=reel.captions('vtt'),srt=await Yingye.exportCaptions({...p,playback:settings},'srt')
    const still=await Yingye.createTimeline(p,{width:320})
    const end=await Yingye.createTimeline(p,{width:320,missing:'final'})
    const initial=still.render(950)===reel.render(0),final=end.render(0)===reel.render(500)
    const missed=still.warnings.map(w=>w.code)
    reel.dispose();still.dispose();end.dispose()
    const bad=[]
    for(const options of [
      {actions:[{slideId:'unknown',sourceId:'switch',at:100}]},
      {actions:[{slideId:'one',sourceId:'bad',at:100}]},
      {actions:[settings.actions[0],settings.actions[0]]},
      {actions:[settings.actions[1],{...settings.actions[0],at:601}]},
      {actions:[{slideId:'one',action:'next',at:1}]},
      {actions:[{...settings.actions[0],at:-2}]},
      {actions:[{...settings.actions[0],at:1,code:'unknown'}]},
      {actions:[settings.actions[0],{...settings.actions[1],at:2}]},
      {captions:[{...settings.captions[0],end:12000}]},
      {captions:[...settings.captions,...settings.captions]},
      {narration:{src:'https://example.com/narration.wav'}},
      {narration:{src:settings.narration.src,volume:2}}
    ]){
      try{(await Yingye.createTimeline(p,options)).dispose();bad.push('')}
      catch(e){bad.push(e.message)}
    }
    const controller=new AbortController()
    let cancelled=false
    try{await Yingye.exportMovie(p,{...settings,signal:controller.signal,progress:()=>controller.abort()})}
    catch(e){cancelled=/取消/.test(e.message)}
    return {first,peak:pcm[first],missed,initial,final,cancelled,bad,vtt,srt,subtitles,pixels,chapters,duration,warnings,untouched:stored===JSON.stringify(p)}
  },{p,settings})
  assert.deepEqual(report.pixels.map(v=>v[0]),[0,0,255,255,0,0,0,0,0])
  assert.deepEqual(report.pixels.map(v=>v[1]).slice(4),[0,128,255,0,255])
  assert.deepEqual(report.missed,['UNRECORDED_CLICK'])
  assert.ok(report.initial&&report.final&&report.untouched&&report.cancelled)
  assert.equal(report.duration,1240);assert.equal(report.chapters[1].start,600)
  assert.deepEqual(report.chapters[1].offsets,[0,110])
  assert.equal(report.warnings[0].code,'NARRATION_HOLD')
  assert.ok(Math.abs(report.first-10584)<=1&&Math.abs(report.peak-.305)<.01)
  assert.match(report.vtt,/^WEBVTT\n\n00:00:00\.240 --> 00:00:00\.560\n亮起/)
  assert.match(report.srt,/00:00:00,700 --> 00:00:01,240\n甲\n乙/)
  assert.doesNotMatch(report.srt,/未校订/)
  assert.ok(report.bad.every(Boolean),JSON.stringify(report.bad))
  ok('逐毫秒抽检点击、切页、字幕、主动画和音轨采样，倒放可重现，取消与无动作记录有明确结果')
  ok('非法动作、重叠字幕、外部旁白与无效音量被拒绝，失败不改原始工程')
  await page.click('#file');await page.click('#sampleTriggers')
  await page.click('#file');await page.click('#webm')
  await page.click('#takeStart')
  await page.waitForSelector('#presentation[open]')
  const b=await page.locator('#screen').boundingBox()
  const click=(x,y)=>page.mouse.click(b.x+x/1280*b.width,b.y+y/720*b.height)
  await click(210,420);await click(210,420)
  await page.keyboard.press('ArrowRight')
  await page.locator('#counter').filter({hasText:'2 / 2'}).waitFor()
  await click(150,350);await click(760,350)
  await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight')
  await page.locator('#takeResult').filter({hasText:'录制了 6'}).waitFor()
  assert.deepEqual(await page.evaluate(()=>movieDraft.actions.map(e=>e.sourceId||e.action)),['button','end','left','right','next','end'])
  await page.locator('#takeRows input').first().fill('200')
  await page.locator('#takeRows input').last().fill('1400')
  await page.locator('#cueRows input').last().fill('1200')
  await page.locator('#cueRows textarea').first().fill('校订后')
  assert.equal(await page.isDisabled('#takeSave'),true)
  await page.click('#takeApply')
  await page.locator('#takeResult').filter({hasText:'已更新预览'}).waitFor()
  await page.check('#takeShow')
  assert.equal(await page.locator('#movieCaption').textContent(),'校订后')
  const download=page.waitForEvent('download')
  await page.click('#takeSrt')
  assert.match(fs.readFileSync(await (await download).path(),'utf8'),/00:00:01,200\n校订后/)
  await page.click('#takeSave');await page.click('#closeMovie')
  const saved=await page.evaluate(()=>Yingye.getProject().playback)
  assert.equal(saved.actions.find(e=>e.slideId==='reveal').at,200)
  assert.equal(saved.captions[0].text,'校订后')
  await page.click('#undo')
  assert.equal(await page.evaluate(()=>!!Yingye.getProject().playback),false)
  ok('实际录制两页三次独立点击，重复点击不计入，校订动作和字幕、下载、保存与撤销均可用')
}

async function cli(){
  assert.throws(()=>parseArgs(['p','o.mp4','--captions=other']))
  const cmd=process.env.FFMPEG||'ffmpeg'
  if(spawnSync(cmd,['-version'],{stdio:'ignore'}).error){
    console.log('未安装 FFmpeg，未运行 MP4 解码复测')
    return
  }
  const args=[file('source.json'),file('proof.mp4'),'320','25','--captions=both','--actions='+file('actions.json'),
    '--cues='+file('captions.json'),'--narration='+file('test.wav'),'--narration-offset=240','--narration-volume=0.5','--report']
  fs.writeFileSync(args[0],JSON.stringify(p))
  fs.writeFileSync(file('actions.json'),JSON.stringify(actions))
  fs.writeFileSync(file('captions.json'),JSON.stringify(captions))
  fs.writeFileSync(file('test.wav'),pulse())
  await film(args)
  const read=(...opts)=>{
    const r=spawnSync(cmd,['-loglevel','error','-i',args[1],...opts,'-'])
    assert.equal(r.status,0,r.stderr.toString())
    return r.stdout
  }
  const samples=read('-map','0:a:0','-ac','1','-ar','44100','-f','s16le')
  let onset
  for(let i=0;i<samples.length;i+=2)if(Math.abs(samples.readInt16LE(i))>1500){onset=i/88.2;break}
  assert.ok(Math.abs(onset-240)<15,onset)
  const pixels=read('-map','0:v:0','-vf','crop=2:2:160:90,format=gray','-f','rawvideo')
  assert.equal(pixels.length,31*4)
  assert.equal(pixels.findIndex(v=>v>175)/4,6)
  assert.deepEqual(JSON.parse(fs.readFileSync(file('proof.film.json'))).frames,31)
  assert.match(read('-map','0:s:0','-f','srt').toString(),/00:00:00,240 --> 00:00:00,560\n亮起/)
  assert.match(fs.readFileSync(file('proof.vtt'),'utf8'),/00:00:00\.240 --> 00:00:00\.560/)
  ok('真实 MP4 解码验证 31 帧，画面 240 毫秒，字幕 240 毫秒，音轨 '+onset.toFixed(2)+' 毫秒')
  const outputs=['proof.mp4','proof.srt','proof.vtt','proof.film.json'].map(file)
  const saved=outputs.map(f=>fs.readFileSync(f))
  const before=process.env.FFMPEG
  try{
    process.env.FFMPEG=file('no-encoder')
    await assert.rejects(film(args),/ENOENT/)
  }finally{if(before===undefined)delete process.env.FFMPEG;else process.env.FFMPEG=before}
  assert.deepEqual(outputs.map(f=>fs.readFileSync(f)),saved)
  assert.equal(fs.readdirSync(dir).some(n=>n.startsWith('.yingye-')),false)
  ok('编码器不可用时原有 MP4、SRT、VTT 和报告逐字节保持不变')
}
withStudio(check).then(cli).catch(e=>{console.error(e);process.exitCode=1})
