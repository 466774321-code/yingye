// Recordings use absolute times within a slide. Keep each page's original
// ordering and IDs for its objects, even when other slides have the same IDs.
function pageRecords(p){
  return [[p,'bindings','数据绑定'],[p.delivery,'requires','交付要求'],
    [p.playback,'actions','录制动作'],[p.playback,'captions','字幕']]
    .filter(([owner,key])=>Array.isArray(owner?.[key]))
}
function duplicatePageRecords(p,from,to){
  for(const [owner,key] of pageRecords(p)){
    const entries=owner[key].filter(r=>r?.slideId===from)
    for(const record of entries)owner[key].push({...copyTree(record),slideId:to})
  }
}
function removePageRecords(p,slideId){
  const summary=[]
  for(const [owner,key,label] of pageRecords(p)){
    const before=owner[key].length
    owner[key]=owner[key].filter(r=>r?.slideId!==slideId)
    const count=before-owner[key].length
    if(count)summary.push(label+' '+count+' 项')
  }
  return summary
}
function appendPageRecords(next,incoming,remap,warn){
  function merge(records,dest,key){
    if(records===undefined)return
    if(!Array.isArray(records)||dest[key]!==undefined&&!Array.isArray(dest[key]))throw Error(key+' 应为数组')
    dest[key]??=[]
    for(const record of records){
      if(!remap.has(record?.slideId))throw Error('追加的 '+key+' 引用了不存在的页面')
      dest[key].push({...record,slideId:remap.get(record.slideId)})
    }
  }
  if(incoming.delivery!=null){
    checkDelivery(incoming.delivery)
    if(next.delivery!=null)checkDelivery(next.delivery)
    const dest=next.delivery??={}
    const source=incoming.delivery
    merge(source.requires,dest,'requires')
    // Never relax either project's explicit delivery constraints.
    for(const [key,value] of [['offline',true],['requireInteractive',true],['allowExternalRuntime',false]]){
      if(source[key]===value)dest[key]=value
      else if(source[key]!==undefined)dest[key]??=source[key]
    }
  }
  const source=incoming.playback
  if(!source)return
  const dest=next.playback??={}
  merge(source.actions,dest,'actions')
  merge(source.captions,dest,'captions')
  // Do not expose private notes that either deck excluded from subtitles.
  if(source.useNotes===false)dest.useNotes=false
  if(source.narration)warn('追加稿的整稿旁白未合并，请在动效预览中重新核对旁白。')
  const defaults={mediaMode:'auto',missing:'initial',hold:1700,clickDelay:600}
  if(Object.entries(defaults).some(([k,v])=>(source[k]??v)!==(dest[k]??v)))
    warn('录制动作和字幕按页保留，媒体与停留时间沿用当前文稿设置，请检查时间轴。')
}
