// Offline, frame-accurate export. Uses the same scene player as the editor.
const fs=require('node:fs'),path=require('node:path')
const {spawn}=require('node:child_process'),{once}=require('node:events')
const {withStudio}=require('./browser.cjs')
const {stageOutput}=require('./output.cjs')

function parseArgs(args){
  const [source,out,...params]=args,options={},pos=[],files={}
  for(const flag of params){
    if(flag.startsWith('--media='))options.mediaMode=flag.slice(8)
    else if(flag.startsWith('--hold='))options.hold=Number(flag.slice(7))
    else if(flag.startsWith('--click-delay='))options.clickDelay=Number(flag.slice(14))
    else if(flag.startsWith('--missing='))options.missing=flag.slice(10)
    else if(flag.startsWith('--narration-offset='))files.offset=Number(flag.slice(19))
    else if(flag.startsWith('--narration-volume='))files.volume=Number(flag.slice(19))
    else if(/^--(actions|captions|cues|narration|take)=.+/.test(flag)){
      const key=flag.slice(2,flag.indexOf('='))
      files[key]=flag.slice(key.length+3)
    }
    else if(flag==='--no-notes')options.useNotes=false
    else if(flag==='--report')files.report=true
    else if(flag.startsWith('--'))throw Error('未知参数 '+flag)
    else pos.push(flag)
  }
  const width=Number(pos[0]||1600),fps=Number(pos[1]||30)
  if(!source||!out||!out.endsWith('.mp4')||path.resolve(source)===path.resolve(out)||pos.length>2||!Number.isInteger(width)||width%32||width<320||width>3840||!Number.isInteger(fps)||fps<1||fps>60)
    throw Error('用法 node scripts/film.cjs 工程.json 成片.mp4 [宽度（32 的倍数）] [帧率] [--media=auto|all|poster] [--hold=1700] [--click-delay=600] [--take=录制.json] [--actions=动作.json] [--captions=srt|vtt|both] [--cues=字幕.json] [--narration=旁白.wav] [--report]')
  if(files.captions&&!['srt','vtt','both'].includes(files.captions))throw Error('字幕格式请选择 srt、vtt 或 both')
  if(!files.narration&&(files.offset!=null||files.volume!=null))throw Error('调整旁白时请指定 --narration')
  return {source,out,fps,options:{...options,width},files}
}
function chaptersText(chapters){
  const title=s=>String(s).replace(/[\r\n\0]+/g,' ').replace(/[\\=;#]/g,'\\$&')
  return ';FFMETADATA1\n'+chapters.map(c=>[
    '[CHAPTER]','TIMEBASE=1/1000','START='+Math.round(c.start),'END='+Math.round(c.end),
    'title='+title(c.title)
  ].join('\n')+'\n').join('')
}
function playbackFiles(files){
  const read=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\ufeff/,''))
  const options=files.take?read(files.take):{}
  if(!options||typeof options!=='object'||Array.isArray(options)||
    Object.keys(options).some(k=>!['actions','captions','narration','useNotes','missing','mediaMode','hold','clickDelay'].includes(k)))throw Error('请使用映页导出的录制 JSON')
  if(files.actions)options.actions=read(files.actions)
  if(files.cues)options.captions=read(files.cues)
  if(files.narration){
    const mime={'.wav':'wav','.mp3':'mpeg'}[path.extname(files.narration).toLowerCase()]
    if(!mime)throw Error('旁白请选择 WAV 或 MP3')
    const src='data:audio/'+mime+';base64,'+fs.readFileSync(files.narration).toString('base64')
    options.narration={src,volume:files.volume??1,offset:files.offset??0}
  }
  return options
}
async function encode(page,{name,out,fps,duration,chapters,samples,srt},temp){
  const audio=path.join(temp,'mix.pcm'),meta=path.join(temp,'chapters.txt'),subs=path.join(temp,'captions.srt')
  fs.writeFileSync(meta,chaptersText(chapters))
  if(srt)fs.writeFileSync(subs,srt)
  for(let offset=0;offset<samples;offset+=441000){
    const src=await page.evaluate(n=>soundChunk(window.music,n,441000),offset)
    fs.appendFileSync(audio,Buffer.from(src,'base64'))
  }
  const audioInput=samples?['-f','s16le','-ar','44100','-ac','2','-i',audio]:[]
  const audioArgs=samples?['-map','1:a:0','-c:a','aac','-b:a','320k']:['-an']
  const metaIndex=samples?2:1
  const subArgs=srt?['-map',(metaIndex+1)+':s:0','-c:s','mov_text']:[]
  const frames=Math.ceil(duration*fps/1000)
  console.log(duration+' ms',chapters.length+' scenes',frames+' frames')
  const stream=spawn(process.env.FFMPEG||'ffmpeg',['-hide_banner','-loglevel','error','-y','-progress','pipe:1','-framerate',String(fps),
    '-f','image2pipe','-vcodec','mjpeg','-i','pipe:0',...audioInput,'-f','ffmetadata','-i',meta,...(srt?['-f','srt','-i',subs]:[]),
    '-map','0:v:0',...audioArgs,...subArgs,'-map_chapters',String(metaIndex),'-metadata','title='+name,
    '-c:v','libx264','-preset','medium','-crf','16','-pix_fmt','yuv420p','-threads','8','-movflags','+faststart',out],
    {stdio:['pipe','pipe','inherit']})
  let broken,progress=''
  stream.stdout.on('data',chunk=>progress=(progress+chunk.toString()).slice(-4096))
  stream.stdin.on('error',err=>{broken=err})
  const done=new Promise(resolve=>stream.once('close',resolve))
  await once(stream,'spawn')
  try{
    for(let i=0;i<frames;i++){
      const frame=await page.evaluate(async t=>(await window.film.frame(t,'image/jpeg',.969)).split(',')[1],i*1000/fps)
      if(broken||stream.stdin.destroyed)throw broken||Error('FFmpeg 已退出')
      if(!stream.stdin.write(Buffer.from(frame,'base64'))){
        await new Promise((resolve,reject)=>{
          const clean=()=>{stream.stdin.off('drain',ready);stream.stdin.off('close',closed)}
          const ready=()=>{clean();resolve()}
          const closed=()=>{clean();reject(broken||Error('FFmpeg 输入提前关闭'))}
          stream.stdin.once('drain',ready);stream.stdin.once('close',closed)
        })
      }
      if(!(i%(fps*3)))console.log(i+' / '+frames)
    }
  }finally{
    stream.stdin.end()
    if((await done)!==0)throw Error('FFmpeg 导出失败')
  }
  const actual=Number([...progress.matchAll(/^frame=\s*(\d+)/gm)].at(-1)?.[1])
  if(actual!==frames||!progress.includes('progress=end')||!fs.statSync(out).size)throw Error('FFmpeg 输出帧数未能通过校验')
  return actual
}
async function main(args=process.argv.slice(2)){
  const {source,out,fps,options,files}=parseArgs(args)
  const raw=fs.readFileSync(source,'utf8')
  const settings={...playbackFiles(files),...options}
  const inputs=[source,files.take,files.actions,files.cues,files.narration].filter(Boolean)
  await stageOutput(out,file=>withStudio(async page=>{
    const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'yingye-film-'))
    try{
      const result=await page.evaluate(async({raw,settings,captions})=>{
        const p=Yingye.parse(raw)
        const reel=window.film=await Yingye.createTimeline(p,settings)
        const {duration,chapters,warnings}=reel
        window.music=await audioMix(reel)
        return {name:p.name,duration,chapters,warnings,tracks:reel.tracks.length,samples:window.music?.length||0,
          srt:captions?reel.captions('srt'):'',vtt:captions?reel.captions('vtt'):'',cueCount:captions?reel.subtitles.length:0}
      },{raw,settings,captions:!!files.captions})
      for(const warning of result.warnings)console.warn(warning.code,warning.message)
      const {duration,chapters,warnings,tracks,samples,srt,vtt,cueCount}=result
      const base=file.slice(0,-4)
      if(files.captions){
        if(!cueCount)throw Error('没有可导出的字幕，请添加讲稿或指定字幕文件')
        if(files.captions!=='vtt')fs.writeFileSync(base+'.srt',srt)
        if(files.captions!=='srt')fs.writeFileSync(base+'.vtt',vtt)
      }
      const frames=await encode(page,{...result,out:file,fps},temp)
      if(files.report)fs.writeFileSync(base+'.film.json',JSON.stringify({version:1,duration,fps,frames,
        width:settings.width,tracks,samples,cueCount,chapters:chapters.map(({title,...c})=>c),warnings},null,2)+'\n')
    }finally{
      try{await page.evaluate(()=>{window.film?.dispose();window.music=null})}
      finally{fs.rmSync(temp,{recursive:true,force:true})}
    }
  }),{inputs})
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1})
module.exports={parseArgs,chaptersText,playbackFiles,main}
