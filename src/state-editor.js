function openStateDesk(){
  const s=slideNow(),dialog=$('stateDesk'),notice=$('stateNotice'),gallery=$('stateGallery')
  const apply=$('stateApply'),approve=$('stateApprove'),mode=$('stateMode'),reset=$('stateReset')
  const code=$('stateCode'),items=$('statePairs'),initial=$('stateInitial')
  const options=[],pairs=[]
  walk(s.layers,l=>{if(!l.hidden)options.push([l.id,layerTitle(l)+' ['+l.id+']'])})
  let version=0,preview,spec
  function invalidate(message='先选择按钮和对应的内容，预览不会修改原稿。'){
    version++;preview=null
    apply.disabled=true;approve.checked=false;approve.disabled=true
    $('stateCount').textContent='核对状态与页数后确认'
    notice.className='';notice.textContent=message
    gallery.replaceChildren()
  }
  function error(e){invalidate(e.message||String(e));notice.className='warning'}
  function fill(select,placeholder,index){
    select.replaceChildren(new Option(placeholder,''))
    for(const [id,label] of options)select.add(new Option(label,id))
    select.value=options[index]?.[0]||''
  }
  function addPair(button,content){
    if(pairs.length>=maxPageStates)return error('最多可创建 '+maxPageStates+' 个状态。')
    const bar=row(items)
    const source=field(bar,'按钮','select','',null,{values:{}})
    const show=field(bar,'显示内容','select','',null,{values:{}})
    fill(source,'选择按钮',button);fill(show,'选择内容',content)
    const pair={source,show}
    pairs.push(pair)
    action(bar,'移除',()=>{
      pairs.splice(pairs.indexOf(pair),1);bar.remove();invalidate()
    })
    invalidate()
  }
  function simpleSpec(){
    const empty=initial.value==='empty',states=empty?[{id:'start',label:'初始',show:[]}]:[],transitions=[]
    for(const [i,{source,show}] of pairs.entries()){
      const id='option'+(i+1),label=source.value?layerTitle(byId(s.layers,source.value))||id:id
      states.push({id,label,show:[show.value]})
      transitions.push({sourceId:source.value,to:id})
    }
    const first=states[0]?.id
    if(reset.value)transitions.push({sourceId:reset.value,to:first})
    return {slideId:s.id,initial:first,states,transitions}
  }
  function definition(){
    if(mode.value==='code'){
      const data=JSON.parse(code.value)
      if(data.slideId!==s.id)throw Error('当前页的 slideId 为 '+s.id)
      return data
    }
    const value=simpleSpec()
    if(value.states.length>maxPageStates||value.states.length<2)throw Error('初始画面计入总数，请保留 2 至 '+maxPageStates+' 个状态。')
    if(pairs.some(p=>!p.source.value||!p.show.value))throw Error('请为每项选择按钮和内容。')
    if(new Set(pairs.map(p=>p.show.value)).size!==pairs.length)throw Error('各选项应显示不同的内容。')
    return value
  }
  async function review(){
    invalidate('正在检查按钮、返回路径和页面内容…')
    const n=version
    try{
      const request=definition(),result=await prepareStates(project,request)
      const plan=result.plan
      const shots=await Promise.all(plan.states.map(item=>renderSlide(result.project,item.page-1,{width:440})))
      if(n!==version||!dialog.open)return
      spec=request;preview=plan
      notice.textContent=['原第 '+plan.firstPage+' 页变为 '+plan.states.length+' 页，后面 '+plan.shiftedPages+' 页的页码顺延 '+plan.addedPages+' 页。',...plan.messages].join('\n')
      for(const [i,state] of plan.states.entries()){
        const card=node('section',gallery),image=node('img',card)
        image.alt=state.label;image.src=shots[i]
        node('b',card,'第 '+state.page+' 页 · '+state.label)
        const path=state.resetVia
        node('p',card,!path?'无按钮返回路径':path.length?'返回入口 · '+path.join(' → '):'入口页 · 原来的跳转指向这里')
      }
      $('stateCount').textContent='确认新增 '+plan.addedPages+' 页，展开后整稿共 '+plan.totalPages+' 页'
      approve.disabled=false
    }catch(e){if(n===version)error(e)}
  }
  mode.value='form';items.replaceChildren();initial.value='empty'
  $('stateSimple').hidden=false;code.hidden=true;code.value=''
  fill(reset,'无重置按钮')
  addPair();addPair()
  $('stateMore').onclick=()=>addPair()
  $('stateSimple').oninput=code.oninput=()=>invalidate('方案已改变，请重新预览。')
  mode.onchange=()=>{
    const advanced=mode.value==='code'
    if(advanced)code.value=JSON.stringify(simpleSpec(),null,2)
    code.hidden=!advanced;$('stateSimple').hidden=advanced
    invalidate(advanced?'可设置 show、overrides、transitions。切回按钮与内容会恢复表单选项。':undefined)
  }
  $('stateClose').onclick=$('stateCancel').onclick=()=>dialog.close()
  dialog.onclose=()=>{version++;gallery.replaceChildren();preview=null}
  $('statePreview').onclick=review
  approve.onchange=()=>{apply.disabled=!preview||!approve.checked}
  apply.onclick=async()=>{
    if(!preview||!approve.checked)return
    const n=version,ref=project
    apply.disabled=true
    try{
      const next=await expandStates(project,spec,{planId:preview.planId,confirmPages:preview.totalPages})
      if(n!==version||!dialog.open||project!==ref||!approve.checked)return
      dialog.close();remember()
      chosen=[];project=next;refresh(true)
      notify('已新增 '+preview.addedPages+' 个跳转页，可一次撤销。')
    }catch(e){if(n===version)error(e)}
  }
  dialog.showModal()
}
