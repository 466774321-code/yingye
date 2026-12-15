// Offline, frame-accurate export. Uses the same scene player as the editor.
const fs=require('node:fs'),path=require('node:path')
const {spawn}=require('node:child_process'),{once}=require('node:events')
const {withStudio}=require('./browser.cjs')

function parseArgs(args){
  const [source,out,...params]=args,options={},pos=[]
  for(const flag of params){
    if(flag.startsWith('--media='))options.mediaMode=flag.slice(8)
    else if(flag.startsWith('--hold='))options.hold=Number(flag.slice(7))
    else if(flag.startsWith('--click-delay='))options.clickDelay=Number(flag.slice(14))
    else if(flag.startsWith('--'))throw Error('未知参数 '+flag)
    else pos.push(flag)
  }
  const width=Number(pos[0]||1600),fps=Number(pos[1]||30)
  if(!source||!out||!out.endsWith('.mp4')||path.resolve(source)===path.resolve(out)||pos.length>2||!Number.isInteger(width)||width%32||width<320||width>3840||!Number.isInteger(fps)||fps<1||fps>60)
    throw Error('用法 node scripts/film.cjs 工程.json 成片.mp4 [宽度（32 的倍数）] [帧率] [--media=auto|all|poster] [--hold=1700] [--click-delay=600]')
  return {source,out,fps,options:{...options,width}}
}
function chaptersText(chapters){
  const title=s=>String(s).replace(/[\r\n\0]+/g,' ').replace(/[\\=;#]/g,'\\$&')
  return ';FFMETADATA1\n'+chapters.map(c=>[
    '[CHAPTER]','TIMEBASE=1/1000','START='+Math.round(c.start),'END='+Math.round(c.end),
    'title='+title(c.title)
  ].join('\n')+'\n').join('')
}
async function main(){
  const {source,out,fps,options}=parseArgs(process.argv.slice(2))
  const raw=fs.readFileSync(source,'utf8')
  fs.mkdirSync(path.dirname(out),{recursive:true})
  await withStudio(async page=>{
    const {name,duration,chapters,hasMedia,tracks,samples}=await page.evaluate(async({raw,options})=>{
      const p=Yingye.parse(raw)
      window.film=await Yingye.createTimeline(p,options)
      const {duration,chapters,hasMedia}=window.film
      window.music=await audioMix(window.film)
      return {name:p.name,duration,chapters,hasMedia,tracks:film.tracks.length,samples:music?.length||0}
    },{raw,options})
    if(hasMedia) console.log('参与播放的媒体 '+tracks+'，模式 '+(options.mediaMode||'auto'))
    const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'yingye-film-'))
    try{
      const audio=path.join(temp,'mix.pcm'),meta=path.join(temp,'chapters.txt')
      fs.writeFileSync(meta,chaptersText(chapters))
      for(let offset=0;offset<samples;offset+=441000){
        const src=await page.evaluate(n=>soundChunk(window.music,n,441000),offset)
        fs.appendFileSync(audio,Buffer.from(src,'base64'))
      }
      const audioInput=samples?['-f','s16le','-ar','44100','-ac','2','-i',audio]:[]
      const audioArgs=samples?['-map','1:a:0','-c:a','aac','-b:a','320k']:['-an']
      console.log(duration+' ms',chapters.length+' scenes')
      const n=Math.ceil(duration*fps/1000)
      const stream=spawn(process.env.FFMPEG||'ffmpeg',['-hide_banner','-loglevel','error','-y','-framerate',String(fps),
        '-f','image2pipe','-vcodec','mjpeg','-i','pipe:0',...audioInput,'-f','ffmetadata','-i',meta,
        '-map','0:v:0',...audioArgs,'-map_chapters',samples?'2':'1','-metadata','title='+name,
        '-c:v','libx264','-preset','medium','-crf','16','-pix_fmt','yuv420p','-threads','10','-movflags','+faststart',out],
        {stdio:['pipe','inherit','inherit']})
      let broken
      stream.stdin.on('error',err=>{broken=err})
      const done=new Promise(resolve=>stream.on('close',resolve))
      await once(stream,'spawn')
      try{
        for(let i=0;i<n;i++){
          const frame=await page.evaluate(async t=>(await window.film.frame(t,'image/jpeg',.969)).split(',')[1],i*1000/fps)
          if(broken||stream.stdin.destroyed)throw broken||Error('FFmpeg 已退出')
          if(!stream.stdin.write(Buffer.from(frame,'base64'))) await once(stream.stdin,'drain')
          if(!(i%(fps*3)))console.log(i+' / '+n)
        }
      }finally{
        stream.stdin.end()
        if((await done)!==0)throw Error('FFmpeg 导出失败')
      }
    }finally{
      await page.evaluate(()=>window.film.dispose())
      fs.rmSync(temp,{recursive:true,force:true})
    }
  })
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1})
module.exports={parseArgs,chaptersText}
