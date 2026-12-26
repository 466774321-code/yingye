// A draft is independent of the slide editor. Applying a take to the project
// is one explicit, undoable edit. No recording starts on a normal F5 show.
let taking=null,movieDraft=null,takeView=null,takeIndex=-1
const takeRows=$('takeRows'),cueRows=$('cueRows')
function takeDefaults(src={}){
  if(!src||typeof src!=='object'||Array.isArray(src))throw Error('请使用录制 JSON')
  const defaults={actions:[],captions:[],useNotes:true,missing:'initial',narration:null,mediaMode:'auto',hold:1700,clickDelay:600}
  if(Object.keys(src).some(k=>!Object.hasOwn(defaults,k)))throw Error('录制文件包含无法识别的设置')
  return {...defaults,...copyTree(src)}
}
function takeMessage(msg='',error=false){
  $('takeResult').textContent=msg?.message||msg
  $('takeResult').toggleAttribute('data-error',error)
}
function takeStatus(reel){
  const counts=new Map()
  for(const w of reel.warnings)counts.set(w.code,(counts.get(w.code)||0)+(w.sourceIds?.length||1))
  const clicks=reel.chapters.reduce((n,c)=>n+c.actions.filter(e=>e.action==='click').length,0)
  let msg=clicks?'已录制 '+clicks+' 次对象点击。':''
  if(counts.has('UNRECORDED_CLICK'))msg+=counts.get('UNRECORDED_CLICK')+' 个未录制的点击源保留'+(movieDraft.missing==='final'?'结束':'初始')+'状态。'
  if(counts.has('WEB_POSTER'))msg+='网页只显示封面。'
  if(counts.has('NARRATION_HOLD'))msg+=reel.warnings.find(w=>w.code==='NARRATION_HOLD').message
  return msg||'未录制的主动画按默认间隔播放。'
}
function takeBusy(busy){
  for(const el of movieDialog.querySelectorAll('#takeEditor :is(button,input,select,textarea),#takeStart,#takeSrt,#takeVtt'))el.disabled=busy
  if(!busy){
    for(const k of ['clearVoice','voiceDelay','voiceGain'])$(k).disabled=!movieDraft?.narration
    $('takeSrt').disabled=$('takeVtt').disabled=!activeReel?.subtitles.length
  }
}
function syncTake(draft){
  movieDraft=draft
  holdMovie.value=draft.hold/1000
  mediaMovie.value=draft.mediaMode
  $('takeMissing').value=draft.missing
  $('takeNotes').checked=draft.useNotes
  $('voiceDelay').value=draft.narration?.offset??0
  $('voiceGain').value=Math.round(100*(draft.narration?.volume??1))
  $('voiceName').textContent=draft.narration?'整稿旁白':'支持 WAV、MP3'
}
async function startTakeEditor(index=0){
  $('takeEditor').open=false
  $('takeShow').checked=false
  takeMessage()
  let error
  try{syncTake(takeDefaults(project.playback))}
  catch(e){error=e.message;syncTake(takeDefaults())}
  if(await openTimeline(index)){
    if(error)$('movieStatus').textContent=error+'，暂用默认设置。'
    return
  }
  if(project.playback){
    syncTake(takeDefaults())
    if(await openTimeline(index))$('movieStatus').textContent='工程中的录制已失效，暂用默认设置。可重新录制，保存到工程前原始记录仍保留。'
  }
}
async function applyTake(changes,index=chapterMovie.selectedIndex){
  const prior=movieOptions()
  syncTake({...prior,...changes})
  const success=await openTimeline(Math.max(0,index))
  if(success){takeMessage('已更新预览。');return true}
  if(movieDialog.open){
    syncTake(prior)
    takeBusy(false)
    if(editingTake){
      for(const el of movieDialog.querySelectorAll('[data-pending-take]'))el.disabled=true
    }
    takeMessage($('movieStatus').textContent,true)
  }
  return false
}
let editingTake=false,editingCues=false
function clearTakeEdit(){
  if(editingTake){
    for(const el of movieDialog.querySelectorAll('[data-pending-take]')){el.disabled=false;delete el.dataset.pendingTake}
    $('takeDiscard').hidden=true
    editingTake=editingCues=false
  }
}
function markTakeEdit(caption=false){
  pauseTake()
  editingCues||=caption
  if(editingTake)return
  editingTake=true
  // Changes belong to the current chapter. Do not lose them on navigation,
  // or accidentally export the last good preview while a correction is open.
  for(const el of movieDialog.querySelectorAll('button,select,input[type=range],#holdMovie,#takeNotes')){
    if(el.disabled||el.closest('#cueRows,#takeRows')||['takeDiscard','takeApply','takeInsert','closeMovie'].includes(el.id))continue
    el.disabled=true;el.dataset.pendingTake='1'
  }
  $('takeDiscard').hidden=false
  takeMessage('应用或放弃本页修改后可切页和导出。')
}
$('takeDiscard').onclick=()=>{
  clearTakeEdit()
  syncTake(movieOptions())
  takeView=null
  updateTakeView(activeReel,+$('seekMovie').value)
  takeMessage('已恢复上次预览。')
}
takeRows.oninput=$('voiceDelay').oninput=$('voiceGain').oninput=()=>markTakeEdit()
cueRows.oninput=()=>markTakeEdit(true)
function pauseTake(){
  if($('toggleMovie').textContent==='暂停')$('toggleMovie').click()
}
function takeNote(){
  $('takeBadge').textContent='● 正在记录　'+taking.events.length+' 次操作　/　→ 前进　Esc 结束'
}
function saveTakeEvent(state,action,sourceId,at=performance.now()){
  const ms=Math.max(action==='end'?1:0,Math.round(at-state.beganAt))
  taking.events.push({slideId:project.slides[state.index].id,at:ms,action,...(sourceId?{sourceId}:{})})
  takeNote()
}
$('takeStart').onclick=async()=>{
  pauseTake()
  taking={events:[]}
  $('showPrev').disabled=true
  $('takeBadge').hidden=false
  takeBusy(true)
  await present(0)
}
async function finishTake(){
  const {events,error}=taking
  taking=null
  $('takeBadge').hidden=true
  $('showPrev').disabled=false
  takeBusy(false)
  if(!movieDialog.open)return
  if(error||!events.length){$('movieStatus').textContent=error||'没有记录新动作，保留上次预览。';return}
  $('takeEditor').open=true
  if(await applyTake({actions:events},0))takeMessage('录制了 '+events.length+' 次操作。可调整时间并保存到工程。')
}
function updateTakeCaption(reel,ms){
  const cue=$('takeShow').checked&&reel.subtitles.find(c=>c.start<=ms&&ms<c.end)
  $('movieCaption').hidden=!cue
  if($('movieCaption').textContent!==(cue?.text||''))$('movieCaption').textContent=cue?.text||''
}
$('takeShow').onchange=()=>updateTakeCaption(activeReel,+$('seekMovie').value)
function takeNumber(line,value,label){
  const input=node('input',line)
  input.type='number';input.min=0;input.step=1;input.value=value
  input.setAttribute('aria-label',label)
  return input
}
function removeTakeRow(line){
  action(line,'移除',()=>{markTakeEdit(line.parentElement===cueRows);line.remove()})
}
function addCueRow(start,end,text=''){
  const line=row(cueRows)
  takeNumber(line,start,'字幕开始')
  takeNumber(line,end,'字幕结束')
  const input=node('textarea',line)
  input.rows=1;input.value=text;input.setAttribute('aria-label','字幕文字')
  removeTakeRow(line)
  return input
}
function updateTakeView(reel,ms){
  updateTakeCaption(reel,ms)
  const index=chapterMovie.selectedIndex
  if(takeView===reel&&takeIndex===index)return
  takeView=reel;takeIndex=index
  const c=reel.chapters[index],offset=Math.round(c.start+c.transition)
  $('takePage').textContent='第 '+(index+1)+' 页 · '+(Math.round(c.end)-offset)+' 毫秒'
  takeRows.replaceChildren();cueRows.replaceChildren()
  const page=pageAt(project,index)
  for(const event of c.actions){
    const line=row(takeRows)
    line.event=event
    takeNumber(line,event.at,'动作时间')
    const source=event.sourceId&&byId(page.layers,event.sourceId)
    node('span',line,event.action==='end'?'结束本页':event.action==='next'?'下一步主动画':'单击 '+(source?layerTitle(source):event.sourceId))
    removeTakeRow(line)
  }
  for(const cue of reel.subtitles)if(cue.slideId===c.slideId)addCueRow(cue.start-offset,cue.end-offset,cue.text)
}
$('takeInsert').onclick=()=>{
  markTakeEdit(true)
  const c=activeReel.chapters[takeIndex],length=Math.round(c.end)-Math.round(c.start+c.transition)
  const last=cueRows.lastElementChild?.querySelectorAll('input')
  let start=last?last[1].valueAsNumber:0
  if(last&&start===length&&length-last[0].valueAsNumber>=2){
    start=Math.floor((last[0].valueAsNumber+length)/2)
    last[1].value=start
  }
  addCueRow(start,length).focus()
}
$('takeReset').onclick=()=>{
  const id=activeReel.chapters[takeIndex].slideId
  return applyTake({captions:movieDraft.captions.filter(e=>e.slideId!==id),useNotes:true})
}
$('takeApply').onclick=async()=>{
  const c=activeReel.chapters[takeIndex],slideId=c.slideId
  const actions=movieDraft.actions.filter(e=>e.slideId!==slideId)
  for(const line of takeRows.children)actions.push({...line.event,at:line.querySelector('input').valueAsNumber})
  const captions=movieDraft.captions.filter(e=>!editingCues||e.slideId!==slideId)
  if(editingCues)for(const line of cueRows.children){
    const [start,end]=Array.from(line.querySelectorAll('input'),el=>el.valueAsNumber)
    captions.push({slideId,start,end,text:line.querySelector('textarea').value})
  }
  const narration=movieDraft.narration?{...movieDraft.narration,offset:$('voiceDelay').valueAsNumber,volume:$('voiceGain').valueAsNumber/100}:null
  const positions=new Map(project.slides.map((s,i)=>[s.id,i]))
  const pageOrder=(a,b)=>positions.get(a.slideId)-positions.get(b.slideId)
  await applyTake({actions:actions.sort(pageOrder),captions:captions.sort(pageOrder),narration})
}
$('takeMissing').onchange=e=>applyTake({missing:e.target.value})
$('takeNotes').onchange=e=>applyTake({useNotes:e.target.checked})
$('takeClear').onclick=()=>applyTake({actions:[]})
$('takeVoice').onclick=()=>chooseFile('.wav,.mp3',async file=>{
  const type=/\.wav$/i.test(file.name)?'wav':/\.mp3$/i.test(file.name)?'mpeg':null
  if(!type)throw Error('请选择 WAV 或 MP3 旁白')
  const src=(await readURL(file)).replace(/^data:[^;]*/,'data:audio/'+type)
  await applyTake({narration:{src,volume:1,offset:0}})
},e=>takeMessage(e,true))
$('clearVoice').onclick=()=>applyTake({narration:null})
$('takeLoad').onclick=()=>chooseFile('.json',async file=>applyTake(takeDefaults(JSON.parse((await file.text()).replace(/^\ufeff/,''))),0),e=>takeMessage(e,true))
$('takeExport').onclick=()=>save(new Blob([JSON.stringify(movieOptions(),null,2)],{type:'application/json'}),project.name+'.take.json')
$('takeSave').onclick=()=>{
  remember()
  project.playback=copyTree(movieOptions())
  draw()
  takeMessage('已写入当前工程，可撤销。另存工程 JSON 可在下次打开时恢复。')
}
for(const format of ['srt','vtt']){
  const button=format==='srt'?$('takeSrt'):$('takeVtt')
  button.onclick=()=>save(new Blob([activeReel.captions(format)],{type:format==='srt'?'application/x-subrip':'text/vtt'}),project.name+'.'+format)
}
