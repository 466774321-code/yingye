// Local media only. All offsets are measured from the end of the incoming
// slide transition. Sources keep their original encoded bytes in the PPTX.
function mediaElement(l){
  const el=document.createElement(l.src.startsWith('data:video')?'video':'audio')
  el.playsInline=true;el.volume=l.volume??.8
  el.preload='auto'
  return el
}
async function readyClip(layer){
  const el=mediaElement(layer)
  try{
    await new Promise((ok,bad)=>{
      el.onloadeddata=ok
      el.onerror=()=>bad(Error(layerTitle(layer)+' 无法解码，请检查音视频格式或改用单击播放'))
      el.src=layer.src
    })
    el.onloadeddata=el.onerror=null
    if(!positive(el.duration))throw Error('无法读取媒体时长')
    const delay=layer.mediaDelay||0,duration=Math.ceil(el.duration*1000)
    return {el,layer,delay,duration,end:delay+duration,video:!!el.videoWidth}
  }catch(e){releasePlayer(el);throw e}
}
async function automaticMedia(page,mode='auto'){
  if(mode==='poster')return []
  const layers=[]
  walk(page.layers,l=>{if(l.type==='media'&&(l.autoplay||mode==='all')) layers.push(l)})
  const results=await Promise.allSettled(layers.map(readyClip))
  const failed=results.find(r=>r.status==='rejected')
  if(failed){
    for(const r of results)if(r.value)releasePlayer(r.value.el)
    throw failed.reason
  }
  return results.map(r=>r.value)
}
async function readyScene(page,mode){
  const [images,media]=await Promise.allSettled([readyImages(page.layers),automaticMedia(page,mode)])
  if(images.status==='rejected'||media.status==='rejected'){
    for(const t of media.value||[])releasePlayer(t.el)
    throw images.reason||media.reason
  }
  return [images.value,media.value]
}
async function narrationTrack(value){
  const {src,volume=1,offset=0}=value
  if(typeof src!=='string'||!/^data:audio\/(wav|mpeg|mp3);base64,[a-zA-Z0-9+/=]+$/.test(src))throw Error('旁白需要本地 WAV 或 MP3')
  if(!unit(volume)||!Number.isSafeInteger(offset)||offset<0||offset>3600000)throw Error('旁白音量应为 0 到 1，延迟应为 0 到 3600000 整数毫秒')
  const clip=await readyClip({type:'media',name:'旁白',src,volume})
  return {...clip,start:offset,narration:true}
}
function releasePlayer(el){
  el.onloadeddata=el.onended=el.onpause=el.onplaying=el.onerror=el.onseeked=null
  el.pause()
  el.removeAttribute('src');el.load()
}
async function sampleVideo(scene,elapsed){
  for(const {el,layer,delay,duration,video} of scene.media){
    if(!video)continue
    if(elapsed<delay){
      scene.images.players.delete(layer.id)
      continue
    }
    const t=clamp(elapsed-delay,0,Math.max(0,duration-2))/1000
    if(el.seeking||Math.abs(el.currentTime-t)>.0005){
      await new Promise((resolve,reject)=>{
        el.onseeked=resolve
        el.onerror=()=>reject(Error('无法定位视频帧'))
        el.currentTime=t
      })
      el.onseeked=el.onerror=null
    }
    scene.images.players.set(layer.id,el)
  }
}
function audioBytes(src){
  if(!/^data:(audio\/(mpeg|mp3|wav)|video\/mp4);base64,[a-zA-Z0-9+/=]+$/.test(src)) throw Error('需要内嵌的 WAV、MP3 或 MP4')
  return Uint8Array.from(atob(src.split(',')[1]),c=>c.charCodeAt(0)).buffer
}
async function soundBuffers(tracks){
  const decoder=new OfflineAudioContext(2,1,44100)
  const cache=new Map(),sounds=[]
  for(const item of tracks){
    const src=item.layer.src
    if(item.layer.volume===0) continue
    if(!cache.has(src)){
      try{cache.set(src,await decoder.decodeAudioData(audioBytes(src)))}
      catch{
        if(!item.video) throw Error('浏览器不能解码 '+layerTitle(item.layer)+' 的音轨')
        cache.set(src,null)
      }
    }
    if(cache.get(src)) sounds.push({...item,buffer:cache.get(src)})
  }
  return sounds
}
function scheduleSound(context,out,sounds,at=0){
  for(const {buffer,start,layer,duration} of sounds){
    const source=context.createBufferSource(),gain=context.createGain()
    source.buffer=buffer;gain.gain.value=layer.volume??.8
    source.connect(gain);gain.connect(out)
    source.start(at+start/1000,0,duration/1000)
  }
}
// Frame-accurate PCM for file export. The browser recorder streams in real
// time and never needs to allocate a buffer for the entire presentation.
async function audioMix(reel,rate=44100){
  if(!reel.tracks.length)return
  const sounds=await soundBuffers(reel.tracks)
  if(!sounds.length)return
  const size=Math.ceil(reel.duration*rate/1000)
  if(size>rate*1800) throw Error('超过 30 分钟的音轨请分段导出')
  const mixer=new OfflineAudioContext(2,size,rate)
  scheduleSound(mixer,mixer.destination,sounds)
  return mixer.startRendering()
}
function soundChunk(mix,offset,frames){
  if(!mix)return ''
  const n=Math.min(mix.length-offset,frames)
  if(n<=0)return ''
  const chunk=new Int16Array(n*2)
  for(let j=0;j<2;j++){
    const samples=mix.getChannelData(j)
    for(let i=0;i<n;i++)chunk[2*i+j]=Math.round(32767*clamp(samples[offset+i],-1,1))
  }
  const data=new Uint8Array(chunk.buffer)
  let s=''
  for(let i=0;i<data.length;i+=16384)s+=String.fromCharCode(...data.subarray(i,i+16384))
  return btoa(s)
}
// Convert the actual sample peaks to a single native shape. No screenshot of
// the waveform is stored. Return time information for a synced cursor.
async function waveform(src,options={}){
  if(options.id!=null&&(typeof options.id!=='string'||!options.id.trim()))throw Error('波形 ID 必须为非空字符串')
  const decoder=new OfflineAudioContext(1,1,24000)
  const buffer=await decoder.decodeAudioData(audioBytes(src))
  const n=Math.round(clamp(options.bars??144,3,1024)),w=options.w??880,h=options.h??140
  if(!positive(w)||!positive(h)||!positive(n)||!isColor(options.color||'#6855DF')) throw Error('请检查波形尺寸或颜色')
  const levels=new Float32Array(n)
  for(let ch=0;ch<buffer.numberOfChannels;ch++){
    const data=buffer.getChannelData(ch)
    for(let i=0;i<data.length;i++){
      const idx=Math.floor(i*n/data.length)
      levels[idx]=Math.max(levels[idx],Math.abs(data[i]))
    }
  }
  const peak=Math.max(.0001,...levels)
  const gap=clamp(options.gap??.38,.01,.95)
  const d=Array.from(levels,(v,i)=>{
    const height=Math.max(1,h*(v/peak)**.73)
    return 'M'+((i+gap/2)*w/n).toFixed(3)+' '+((h-height)/2).toFixed(3)+'h'+((1-gap)*w/n).toFixed(3)+'v'+height.toFixed(3)+'h-'+((1-gap)*w/n).toFixed(3)+'Z'
  }).join('')
  return {duration:Math.round(buffer.duration*1000),layer:{type:'path',name:'音频波形',id:options.id??uid(),d,viewW:w,viewH:h,
    w,h,x:options.x??(W-w)/2,y:options.y??(H-h)/2,color:options.color||'#6855DF'}}
}
