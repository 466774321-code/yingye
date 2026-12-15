// Renderers may supply an array of screenshots or a lazy reader so the
// bridge to a desktop application never needs to send a whole book at once.
function screenshotReader(images,count){
  if(Array.isArray(images)&&images.length===count)return i=>images[i]
  if(images?.count===count&&typeof images.read==='function')return i=>images.read(i)
  throw Error('截图数量与文稿不符，应为 '+count+' 页')
}
async function compareDeck(input,images,options={}){
  const read=screenshotReader(images,input.slides.length)
  await prepareFonts(input)
  ensureValid(input)
  const pages=[]
  let mae=0,changedRatio=0
  for(const [index,s] of input.slides.entries()){
    const item=await compareExport(input,index,await read(index),{...options,includeDiff:options.includeDiff===true})
    pages.push({...item,title:s.title||'第 '+(index+1)+' 页'})
    mae+=item.mae
    changedRatio+=item.changedRatio
  }
  return {pages,mae:mae/pages.length,changedRatio:changedRatio/pages.length}
}
// Only suggested art layers can be rasterized. A lower MAE alone cannot
// justify a larger area of changed pixels, or any loss on another slide.
async function refineExport(input,renderer,options={}){
  if(typeof renderer!=='function')throw Error('请提供输出每页完整截图的渲染函数')
  const p=copyTree(input)
  await prepareFonts(p)
  ensureValid(p)
  const {limit,maxChanges=p.slides.length,threshold=28,minGain=.02}=options
  if((limit!==undefined&&(!Number.isInteger(limit)||limit<1||limit>12))||!Number.isInteger(maxChanges)||maxChanges<0||
     !Number.isFinite(threshold)||threshold<0||threshold>255||!Number.isFinite(minGain)||minGain<0||minGain>255)
    throw Error('候选数应为 1 至 12，修改上限为非负整数，阈值及最小改善量应在 0 至 255 之间')
  let step=0
  async function capture(deck,phase,index){
    const blob=await exportDeck(deck)
    const pass=step++
    const images=await renderer(blob,{phase,index,pass,count:deck.slides.length})
    return {blob,images,pass}
  }
  const stats=getEditability(p)
  const original=await capture(p,'baseline')
  const before=await compareDeck(p,original.images,{threshold,limit:12})
  const trials=[],rejected=[],candidates=[]
  const initial={project:p,blob:original.blob,report:{
    before,after:before,pass:original.pass,trials,rejected,patches:[],
    textBefore:stats.text,textAfter:stats.text,threshold,minGain,maxChanges,limit:limit??null,mode:stats.mode
  }}
  if(maxChanges===0||stats.mode==='edit')return initial
  function better(a,b){
    return a.mae<b.mae&&b.mae-a.mae>=minGain&&a.changedRatio<=b.changedRatio
  }
  for(const page of before.pages){
    if(!page.suggestions.length||page.mae<minGain)continue
    const trial=trialsFromReport(p,page.index,page,{limit})
    const {images}=await capture(trial.project,'trial',page.index)
    const {results}=await compareTrials(trial,images,{threshold})
    const best=results.filter(r=>better(r,results[0])).sort((a,b)=>a.mae-b.mae)[0]
    trials.push({index:page.index,results,winner:best?.id??null})
    if(best)candidates.push(best)
  }
  const ranked=candidates.sort((a,b)=>a.delta-b.delta)
  let patches=ranked.slice(0,maxChanges).map(r=>r.patch)
  for(const v of ranked.slice(maxChanges))rejected.push({id:v.id,index:v.patch.index,reason:'超过修改上限'})
  // A static trial substitutes posters for interactive media. Verify the
  // complete deck again with live objects, including pages with no edits.
  // Retry once without failed candidates, then keep the exact initial blob.
  for(let attempt=0;patches.length&&attempt<2;attempt++){
    const next=applyPatches(p,patches)
    const proposed=getEditability(next)
    const {text}=proposed
    if(text.total!==stats.text.total||stats.text.editable-text.editable!==patches.length||
       proposed.raster-stats.raster!==patches.length){
      rejected.push({reason:'转图对象数量与候选不符，保留原稿'})
      break
    }
    const {blob,images,pass}=await capture(next,'verify')
    const after=await compareDeck(p,images,{threshold,limit:12})
    const changed=new Set(patches.map(c=>c.index))
    const regression=after.pages.find((a,i)=>!changed.has(i)&&
      (a.mae>before.pages[i].mae||a.changedRatio>before.pages[i].changedRatio))
    if(regression){
      rejected.push({index:regression.index,reason:'未修改的页面出现退化，保留原稿'})
      break
    }
    const keep=patches.filter(({index,id})=>{
      if(better(after.pages[index],before.pages[index]))return true
      rejected.push({index,id,reason:'整稿复测未达到改善条件'})
      return false
    })
    if(keep.length===patches.length){
      return {project:next,blob,report:{...initial.report,after,pass,patches,textAfter:text}}
    }
    patches=keep
    if(attempt===1&&patches.length)rejected.push({reason:'组合复测未通过，保留原稿'})
  }
  return initial
}
