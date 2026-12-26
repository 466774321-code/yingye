function listBindingTargets(p){
  const targets=[]
  for(const [i,s] of p.slides.entries()){
    if(s.type!=='canvas')continue
    const direct=new Set()
    walk(s.layers,l=>direct.add(l.id))
    walk(resolveDesign(s.layers,p),l=>{
      if(!['text','chart','table'].includes(l.type)||l.runs||!l.id||!direct.has(l.id)&&l.type!=='text')return
      targets.push({index:i,slideId:s.id,objectId:l.id,kind:l.type,label:'第 '+(i+1)+' 页 · '+typeNames[l.type]+' · '+layerTitle(l)+'  ['+l.id+']'})
    })
  }
  return targets
}
function datasetText(table){
  const rows=table.rows.map(r=>r.map((v,j)=>{
    if(v===null)return '#N/A'
    if(table.columns[j].type==='percent')return Number((v*100).toPrecision(14))+'%'
    return v
  }))
  return [table.columns.map(c=>c.id),...rows].map(r=>r.map(cellText).join('\t')).join('\n')
}
function bindingFieldLabel(field){
  const labels={text:'文案',series:'系列',decimals:'小数位',percent:'百分比',rows:'表格',data:'图表'}
  const [,key,i,j]=field.match(/^(\w+)(?:\[(\d+)\])?(?:\[(\d+)\])?$/)||[]
  if(!key)return field
  if(key==='series')return '系列 '+(Number(i)+1)
  if(i!==undefined)return '第 '+(Number(i)+1)+' 行第 '+(Number(j)+1)+' 列'
  return labels[key]||field
}
function openDataDesk(id){
  const dialog=$('dataDesk'),source=$('sourceTable'),name=$('tableName'),input=$('dataPaste'),key=$('dataKey')
  const select=$('boundObject'),form=$('bindingForm'),apply=$('dataApply'),status=$('bindingStatus'),sheet=$('dataSheet')
  const targets=listBindingTargets(project),tables=project.datasets||{}
  let bindings=copyTree(project.bindings||[]),table,readForm,preview,file,change=0,fileVersion=0,initialText,dirty=false
  const selected=()=>targets[select.selectedIndex]
  const same=(a,b)=>b?.slideId===a?.slideId&&b?.objectId===a?.objectId
  function invalidate(message='先预览，再应用到工程。'){
    change++;preview=null;apply.disabled=true
    status.className='';status.textContent=message
    $('dataDelta').replaceChildren()
  }
  function fail(e){invalidate(e.message||String(e));status.className='warning'}
  function handle(fn){return async()=>{try{await fn()}catch(e){fail(e)}}}
  function buildForm(){
    form.replaceChildren();dirty=false;readForm=null
    const target=selected(),add=$('stageBinding')
    add.disabled=true
    if(!target)return node('p',form,'先在自由画布添加纯文字、图表或表格。')
    if(!table)return node('p',form,'读取数据并识别各列后，可在这里选择行和列。')
    const current=bindings.find(b=>same(b,target)),{slideId,objectId,kind}=target
    if(current?.kind==='cells'||current&&current.dataset!==name.value.trim()){
      node('p',form,'该对象已绑定 '+current.dataset+'。请先在同步列表中解除原有绑定。')
      return
    }
    add.textContent=current?'更新这项绑定':'加入同步列表'
    const old=current||{},base={dataset:name.value.trim(),slideId,objectId,kind}
    const option=(parent,label,id,list,value)=>{
      const box=field(parent,label,'select','',null,{values:{}})
      box.id=id
      for(const [v,title] of list)box.add(new Option(title,v))
      if(value!==undefined)box.value=value
      return box
    }
    const fields=table.columns.map(c=>[c.id,c.label??c.id])
    if(kind==='text'){
      const k=table.columns.findIndex(c=>c.id===table.key)
      const pick=row(form),sel=option(pick,'行键','bindRow',table.rows.map((r,i)=>[i,String(r[k])]),old.row===undefined?0:table.rows.findIndex(r=>r[k]===old.row))
      const col=option(pick,'取值列','bindColumn',fields,old.column??fields[1]?.[0]??table.key)
      const line=row(form),pre=field(line,'前缀','text',old.prefix,null),post=field(line,'后缀','text',old.suffix,null)
      const template=field(row(form),'可选文案模板，填写后替代取值列','text',old.template,null,{placeholder:'例如 {{名称}} · {{占比}}'})
      template.id='bindTemplate'
      readForm=()=>{
        if(sel.selectedIndex<0)throw Error('请重新选择行键')
        const b={...old,...base,row:table.rows[sel.selectedIndex][k],prefix:pre.value,suffix:post.value}
        delete b.column;delete b.template
        if(template.value)b.template=template.value
        else b.column=col.value
        return b
      }
    }else{
      const chart=kind==='chart',bar=row(form)
      const cat=chart?option(bar,'横轴或类别','bindCategory',fields,old.category??table.key):null
      const sort=option(bar,'排序列','bindSort',[['','按数据原序'],...fields],old.sort?.column)
      const order=option(bar,'顺序','bindOrder',[['asc','升序'],['desc','降序']],old.sort?.order)
      const cols=node('div',form)
      node('p',cols,chart?'选择相同单位的数值系列':'选择要显示的列')
      const boxes=[],active=chart?old.values:old.columns
      const options=table.columns.filter(c=>!chart||numericColumn(c))
      if(active)options.sort((a,b)=>(active.indexOf(a.id)+1||Infinity)-(active.indexOf(b.id)+1||Infinity))
      for(const c of options){
        const label=node('label',cols)
        label.className='fieldCheck'
        const check=node('input',label)
        check.type='checkbox';check.value=c.id
        check.checked=active?active.includes(c.id):!chart||boxes.length===0
        node('span',label,c.label??c.id)
        boxes.push(check)
      }
      readForm=()=>{
        const columns=boxes.filter(c=>c.checked).map(c=>c.value)
        if(!columns.length)throw Error('请选择要绑定的数据列')
        const b={...old,...base,...(chart?{category:cat.value,values:columns}:{columns})}
        if(sort.value)b.sort={column:sort.value,order:order.value}
        else delete b.sort
        return b
      }
    }
    add.disabled=false
  }
  function list(){
    const items=$('bindingList')
    items.replaceChildren()
    const entries=bindings.filter(b=>b.dataset===name.value.trim())
    if(!entries.length)node('p',items,'当前数据集还没有绑定。')
    for(const b of entries){
      const bar=row(items),target=targets.find(t=>same(b,t))
      const summary=b.kind==='text'?String(b.row)+' · '+(b.template??b.column):b.values?.join('、')??b.columns?.join('、')??'指定单元格'
      node('span',bar,(target?.label??b.objectId)+' ← '+summary)
      action(bar,'定位',()=>{select.value=String(targets.indexOf(target));buildForm()})
      action(bar,'解除',()=>{
        bindings=bindings.filter(v=>v!==b)
        invalidate('应用后将解除绑定，保留当前内容。')
        list();buildForm()
      })
    }
  }
  function read(){
    const previous=tables[source.value]
    if(!previous&&!key.options.length){
      const [columns]=delimitedRows(input.value)
      for(const id of columns)key.add(new Option(id,id))
      key.disabled=false
    }
    const data=previous&&initialText===input.value?copyTree(previous):parseDataset(input.value,{columns:previous?.columns,key:previous?.key||key.value||undefined})
    table=data
    key.replaceChildren()
    for(const c of table.columns)key.add(new Option(c.id,c.id))
    key.value=table.key;key.disabled=!!previous
    $('columnTypes').textContent=table.rows.length+' 行 · '+table.columns.map(c=>c.id+' ('+datasetTypes[c.type]+')').join(' · ')
    buildForm();list()
  }
  function clearSource(){
    table=null;key.replaceChildren();$('columnTypes').textContent=''
    invalidate('识别数据列或直接预览已有绑定的变化。');buildForm()
  }
  function loadSource(){
    file=null;fileVersion++;sheet.hidden=true
    source.disabled=false
    const initial=tables[source.value]
    let suggested='data',i=1
    while(Object.hasOwn(tables,suggested))suggested='data-'+(++i)
    name.value=source.value||suggested;name.disabled=!!source.value
    input.value=initialText=initial?datasetText(initial):''
    clearSource()
    if(initial)read()
    else list()
  }
  async function loadFile(f,index){
    const v=++fileVersion
    invalidate('正在读取本地文件…')
    const result=await readSpreadsheet(f,{sheet:index})
    if(v!==fileVersion||!dialog.open)return
    file=f;sheet.replaceChildren()
    for(const s of result.sheets)sheet.add(new Option(s,s))
    sheet.hidden=result.sheets.length<2
    if(result.sheet)sheet.value=result.sheet
    input.value=result.text;source.disabled=true;clearSource();read()
  }
  source.replaceChildren()
  for(const t of Object.keys(tables))source.add(new Option(t,t))
  source.add(new Option('＋ 新建数据集',''))
  select.replaceChildren()
  for(const [i,t] of targets.entries())select.add(new Option(t.label,i))
  const target=targets.findIndex(t=>t.index===current&&(!id||t.objectId===id))
  if(target>=0)select.selectedIndex=target
  const old=bindings.find(b=>same(b,selected()))
  if(old)source.value=old.dataset
  loadSource()
  $('dataClose').onclick=()=>dialog.close()
  dialog.onclose=()=>{change++;fileVersion++;preview=null;file=null}
  source.onchange=loadSource
  name.oninput=()=>{invalidate();list();buildForm()}
  input.oninput=()=>{fileVersion++;source.disabled=input.value!==initialText;clearSource()}
  $('loadDataset').onclick=()=>chooseFile('.csv,.tsv,.xlsx,.txt',f=>loadFile(f),fail)
  sheet.onchange=handle(()=>loadFile(file,sheet.value))
  $('parseTable').onclick=key.onchange=handle(()=>{invalidate();read()})
  select.onchange=()=>{invalidate();buildForm()}
  form.oninput=()=>{dirty=true;invalidate('请先把这项设置加入同步列表。')}
  $('stageBinding').onclick=handle(()=>{
    const b=readForm()
    if(!b.dataset||!source.value&&Object.hasOwn(tables,b.dataset))throw Error('请填写未使用的数据集名称')
    const index=datasetIndex(table),s=slideForBinding(b)
    boundResult(index,b,bindingTarget(project,s,b.objectId,new Map()).layer)
    bindings=bindings.filter(other=>!same(other,b)).concat(b)
    if(!source.value){name.disabled=true;source.disabled=true}
    invalidate('已加入同步列表。预览后再应用。');list();buildForm()
  })
  function slideForBinding(b){return project.slides.find(s=>s.id===b.slideId)}
  $('dataPreview').onclick=handle(async()=>{
    if(dirty)throw Error('请先把当前设置加入同步列表。')
    invalidate('正在核对数据…')
    const dataset=name.value.trim()
    if(!dataset||!source.value&&Object.hasOwn(tables,dataset))throw Error('请填写未使用的数据集名称')
    if(!table)read()
    const v=change,result=await previewData(project,{datasets:{[dataset]:table},bindings})
    if(change!==v||!dialog.open)return
    preview=result
    const changed=result.changes.filter(d=>d.count)
    const removed=(project.bindings||[]).filter(b=>!bindings.some(c=>same(b,c))).length
    status.textContent='已核对 '+result.changes.length+' 个绑定对象，'+changed.length+' 个对象内容变化，解除 '+removed+' 项。'+(result.warnings.length?' 工程有 '+result.warnings.length+' 条排版提示，请在检查面板复核。':'')
    for(const item of changed){
      node('b',$('dataDelta'),(targets.find(t=>same(t,item))?.label||item.objectId)+' · '+item.count+' 项变化')
      for(const entry of item.samples)node('small',$('dataDelta'),bindingFieldLabel(entry.field)+'　'+entry.before+' → '+entry.after)
    }
    apply.disabled=false
  })
  apply.onclick=handle(async()=>{
    if(!preview)return
    const v=change,ref=project
    apply.disabled=true
    const updated=await applyDataPreview(project,preview)
    if(v!==change||!dialog.open)return
    if(project!==ref)throw Error('工程已变化，请重新预览')
    dialog.close();mutate(()=>project=updated,true)
    notify('已更新数据和所有绑定对象，可整体撤销。')
  })
  dialog.showModal()
}
function showDataBinding(t){
  const links=bindingsFor(slideNow(),[t])
  if(!links.length)return
  const link=links[0]
  help('数据来自 '+[...new Set(links.map(b=>b.dataset))].join('、')+'。修改数据会同步更新 '+links.length+' 个对象。')
  action(ed,'查看数据绑定',()=>openDataDesk(link.objectId),'full ghost')
}
$('openBindings').onclick=safely(()=>openDataDesk(chosen[0]))
