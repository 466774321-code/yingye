// A dataset is a local snapshot. Column IDs and row keys are independent
// of display labels and sort order. A percentage is stored as a fraction.
const datasetTypes=Object.freeze({text:'文本',number:'数值',percent:'百分数',date:'日期'})
const numericColumn=c=>c.type==='number'||c.type==='percent'
function dataFields(obj,allowed,label){
  for(const k of Object.keys(designMap(obj,label)))if(!allowed.includes(k))throw Error(label+' 不支持 '+k)
}
function dataDate(v){
  if(typeof v!=='string'||!/^\d{4}-\d\d-\d\d$/.test(v))return false
  const d=new Date(v+'T00:00:00Z')
  return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===v
}
function dataDigits(v){
  if(v!==undefined&&(!Number.isInteger(v)||v<0||v>6))throw Error('小数位数须为 0 到 6 的整数')
}
function datasetIndex(table){
  dataFields(table,['key','columns','rows'],'数据集')
  const {key,columns,rows}=table
  if(!Array.isArray(columns)||!columns.length||columns.length>256||!Array.isArray(rows)||!rows.length||rows.length*columns.length>200000)throw Error('数据集需要 1 至 256 列，至少一行，最多 20 万个单元格')
  const fields=new Map(),records=new Map()
  for(const [i,c] of columns.entries()){
    dataFields(c,['id','type','label','decimals'],'数据列')
    if(!triggerKey(c.id)||c.id!==c.id.trim()||/[{}]/.test(c.id)||fields.has(c.id))throw Error('列 ID 为空、重复或含花括号 '+c.id)
    if(!Object.hasOwn(datasetTypes,c.type)||c.label!==undefined&&!triggerKey(c.label))throw Error('请检查列类型与表头 '+c.id)
    dataDigits(c.decimals)
    if(!numericColumn(c)&&c.decimals!==undefined)throw Error(c.id+' 需要数值列才能设小数位数')
    fields.set(c.id,{...c,index:i})
  }
  function field(name){
    if(!fields.has(name))throw Error('缺少列 '+name)
    return fields.get(name)
  }
  const primary=field(key)
  for(const [i,row] of rows.entries()){
    if(!Array.isArray(row)||row.length!==columns.length)throw Error('数据第 '+(i+1)+' 行列数不匹配')
    for(const c of fields.values()){
      const v=row[c.index]
      if(v!==null&&!(numericColumn(c)?Number.isFinite(v):c.type==='date'?dataDate(v):typeof v==='string'))
        throw Error('数据第 '+(i+1)+' 行「'+c.id+'」需要'+datasetTypes[c.type]+(c.type==='date'?' YYYY-MM-DD':''))
    }
    const name=row[primary.index]
    if(name===null||typeof name==='string'&&!name.trim())throw Error('数据第 '+(i+1)+' 行缺少行键 '+key)
    if(records.has(name))throw Error('重复行键 '+key+'，请检查第 '+(i+1)+' 行')
    records.set(name,row)
  }
  return {field,fields,rows,records,primary}
}
function parseDataset(text,options={}){
  if(typeof text!=='string'||text.length>16*1024*1024)throw Error('请提供 16 MiB 以内的带表头文本')
  const [headers,...source]=delimitedRows(text,options.delimiter)
  if(!source.length||source.length*headers.length>200000||headers.length>256)throw Error('需要表头和数据行，最多 256 列、20 万个单元格')
  const known=new Map((options.columns||[]).map(c=>[c.id,c]))
  const key=options.key??headers[0],percent=v=>/[%％]$/.test(v.trim())
  const missing=v=>v==='#N/A'||v==='\\N'
  const columns=headers.map((id,i)=>{
    if(known.has(id))return copyTree(known.get(id))
    // Preserve identifiers such as 001 even when they look like a number.
    const list=source.map(row=>row[i]).filter(v=>!missingNumber(v)&&!missing(v))
    let type='text'
    if(id!==key&&list.length){
      if(list.every(dataDate))type='date'
      else if(list.every(v=>Number.isFinite(readNumber(v)))){
        if(list.every(percent))type='percent'
        else if(!list.some(percent))type='number'
        else throw Error('「'+id+'」同时含百分数与普通数字，请统一单位')
      }
    }
    return {id,type}
  })
  const rows=source.map((row,i)=>row.map((v,j)=>{
    const c=columns[j]
    if(missing(v)||c.type!=='text'&&missingNumber(v))return null
    if(!numericColumn(c))return v
    const n=readNumber(v)
    if(!Number.isFinite(n)||c.type==='number'&&percent(v))throw Error('数据第 '+(i+1)+' 行「'+c.id+'」数值或单位有误')
    return n
  }))
  const table={key,columns,rows}
  datasetIndex(table)
  return table
}
function dataString(value,c,b={}){
  if(value===null)return b.missing??'—'
  if(!numericColumn(c))return value
  const percent=c.type==='percent',digits=b.decimals??c.decimals
  if(!percent&&digits===undefined)return value
  const n=percent?Number((value*100).toPrecision(14)):value
  if(!Number.isFinite(n))throw Error('百分数超出表示范围 '+c.id)
  return (digits===undefined?String(n):n.toFixed(digits))+(percent?'%':'')
}
function textFromRow(index,b){
  dataDigits(b.decimals)
  if(['prefix','suffix','missing'].some(k=>b[k]!==undefined&&typeof b[k]!=='string'))throw Error('前缀、后缀及缺失标记应为文字')
  if(!index.records.has(b.row))throw Error('找不到行键 '+b.row)
  const row=index.records.get(b.row)
  let text
  function render(name){
    const c=index.field(name)
    return dataString(row[c.index],c,b)
  }
  if(b.template!==undefined){
    if(typeof b.template!=='string'||b.column!==undefined||b.template.length>32768)throw Error('模板须为不超过 32768 字的字符串，不能同时指定 column')
    let n=0
    const parts=b.template.split(/(\{\{[^{}]*\}\})/g)
    text=parts.map((part,i)=>{
      if(i%2){n++;return render(part.slice(2,-2).trim())}
      if(part.includes('{{')||part.includes('}}'))throw Error('请检查模板的双花括号')
      return part
    }).join('')
    if(!n)throw Error('模板需要 {{列ID}} 占位符')
  }else text=render(b.column)
  return (b.prefix??'')+text+(b.suffix??'')
}
function dataRows(index,b){
  let rows=index.rows
  if(b.keys!==undefined){
    if(!Array.isArray(b.keys)||!b.keys.length||new Set(b.keys).size!==b.keys.length)throw Error('请提供不重复的行键列表')
    rows=b.keys.map(k=>{
      if(!index.records.has(k))throw Error('找不到行键 '+k)
      return index.records.get(k)
    })
  }
  if(b.sort!==undefined){
    dataFields(b.sort,['column','order'],'排序')
    const c=index.field(b.sort.column),order=b.sort.order??'asc'
    if(!['asc','desc'].includes(order))throw Error('排序使用 asc 或 desc')
    rows=[...rows].sort((a,b)=>{
      const x=a[c.index],y=b[c.index]
      if(x===y)return 0
      if(x===null||y===null)return x===null?1:-1
      return (x<y?-1:1)*(order==='asc'?1:-1)
    })
  }
  if(b.limit!==undefined){
    if(!Number.isSafeInteger(b.limit)||b.limit<1)throw Error('行数上限应为正整数')
    rows=rows.slice(0,b.limit)
  }
  return rows
}

const bindingTextKeys=['row','column','template','prefix','suffix','missing','decimals']
const bindingKinds={text:bindingTextKeys,chart:['category','values','decimals','keys','limit','sort'],table:['columns','missing','sort','keys','limit'],cells:['cells']}
function boundResult(index,b,layer){
  if(typeof b.kind!=='string'||!Object.hasOwn(bindingKinds,b.kind))throw Error('不支持的绑定类型 '+b.kind)
  dataFields(b,['dataset','slideId','objectId','kind',...bindingKinds[b.kind]],'绑定')
  if((b.kind==='cells'?'table':b.kind)!==layer.type)throw Error('目标类型不匹配 '+layer.type)
  if(b.kind==='text'){
    if(layer.runs)throw Error('请绑定纯文字对象，保留原有富文本')
    return {text:textFromRow(index,b)}
  }
  if(b.kind==='cells'){
    if(!Array.isArray(b.cells)||!b.cells.length||b.cells.length>200000||!checkTable(layer))throw Error('请选择已有表格的单元格')
    const rows=copyTree(layer.rows),seen=new Set()
    for(const dest of b.cells){
      dataFields(dest,['r','c',...bindingTextKeys],'单元格')
      const {r,c}=dest
      if(!Number.isInteger(r)||!Number.isInteger(c)||!rows[r]||c<0||c>=rows[r].length||seen.has(r+','+c))throw Error('单元格越界或重复')
      seen.add(r+','+c)
      rows[r][c]=textFromRow(index,dest)
    }
    return {rows}
  }
  const rows=dataRows(index,b)
  function columns(ids){
    if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)throw Error('请提供不重复的列名')
    return ids.map(index.field)
  }
  const label=c=>c.label??c.id
  if(b.kind==='table'){
    const cols=columns(b.columns)
    if(b.missing!==undefined&&typeof b.missing!=='string')throw Error('缺失标记应为文字')
    return {rows:[cols.map(label),...rows.map(row=>cols.map(c=>dataString(row[c.index],c,b)))]}
  }
  const category=index.field(b.category),values=columns(b.values)
  if(!values.every(c=>numericColumn(c)&&c.type===values[0].type))throw Error('系列必须同为数值列或同为百分数列')
  if(layer.chartType==='scatter'&&!numericColumn(category))throw Error('散点图横轴需要数值列')
  const series=values.map(label),percent=values[0].type==='percent'
  if(rows.length>1000)throw Error('单张图表最多显示 1000 行，请设置 limit 或选择行键')
  const data=rows.map(row=>{
    const v=row[category.index]
    if(v===null||typeof v==='string'&&!v.trim())throw Error('图表类别不能为空')
    return [layer.chartType==='scatter'?v:String(dataString(v,category)),...values.map(c=>row[c.index])]
  })
  dataDigits(b.decimals)
  const digits=new Set(values.map(c=>c.decimals))
  if(b.decimals===undefined&&digits.size>1)throw Error('请为不同精度的系列指定统一的图表 decimals')
  let decimals=b.decimals??values[0].decimals
  if(percent&&decimals===undefined){
    decimals=0
    for(const row of data)for(const value of row.slice(1))if(value!==null){
      const v=Number((value*100).toPrecision(14))
      if(!Number.isFinite(v))throw Error('百分数超出表示范围')
      while(decimals<6&&Number(v.toFixed(decimals))!==v)decimals++
    }
  }
  return {data,series,percent,decimals}
}
// Components expose only a plain text override. Never rewrite a definition
// shared by other slides. Non-text targets must be real canvas layers.
function bindingTarget(p,s,id,cache){
  if(s.type!=='canvas')throw Error('请先转为自由画布')
  if(!cache.has(s)){
    const layers=new Map(),instances=[]
    walk(s.layers,l=>{
      layers.set(l.id,l)
      if(l.type==='use')instances.push(l)
    })
    cache.set(s,{layers,instances})
  }
  const info=cache.get(s)
  const raw=info.layers.get(id)
  if(raw){
    const view=raw.style?{...designStyle(p,raw.style),...raw}:raw
    return {layer:view,write(values){
      for(const [k,v] of Object.entries(values))if(v===undefined)delete raw[k];else raw[k]=v
      if(values.rows){
        if(raw.colAlign?.length!==raw.rows[0].length)delete raw.colAlign
        if(raw.colWidths?.length!==raw.rows[0].length)delete raw.colWidths
        if(raw.rowHeights?.length!==raw.rows.length)delete raw.rowHeights
      }
    }}
  }
  if(!info.children){
    info.children=new Map()
    for(const instance of info.instances){
      const resolved=resolveDesign([instance],p)[0]
      walk(resolved.children,child=>{
        if(child.type==='text'&&child.id?.startsWith(instance.id+'/'))info.children.set(child.id,{instance,child})
      })
    }
  }
  const ref=info.children.get(id)
  if(!ref)throw Error('未找到画布对象或组件内的纯文字')
  return {layer:ref.child,write({text}){
    const key=id.slice(ref.instance.id.length+1)
    ref.instance.overrides=mergeDesignMap(ref.instance.overrides,{[key]:{text}})
  }}
}
function bindingDelta(layer,values){
  const changes=[]
  let count=0
  const show=v=>v===undefined?'未设置':v===null?'缺失':v===''?'空串':String(v).slice(0,90)
  function compare(k,a,b){
    if(Array.isArray(a)||Array.isArray(b)){
      for(let i=0;i<Math.max(a?.length??0,b?.length??0);i++)compare(k+'['+i+']',a?.[i],b?.[i])
    }else if(a!==b){
      count++
      if(changes.length<4)changes.push({field:k,before:show(a),after:show(b)})
    }
  }
  for(const [k,v] of Object.entries(values))compare(k,layer[k],v)
  return {count,samples:changes}
}
function resolveBindings(p,write=false){
  if(p.datasets===undefined&&p.bindings===undefined)return []
  const datasets=new Map()
  for(const [name,table] of Object.entries(designMap(p.datasets??{},'数据集'))){
    try{datasets.set(name,datasetIndex(table))}catch(e){throw Error('数据集 '+name+' · '+e.message)}
  }
  const bindings=p.bindings===undefined?[]:p.bindings
  if(!Array.isArray(bindings)||bindings.length>5000)throw Error('bindings 需要至多 5000 项绑定')
  const slides=new Map(p.slides.map(s=>[s.id,s])),seen=new Set(),dest=new Map(),result=[]
  for(const b of bindings){
    if(!triggerKey(b?.dataset)||!triggerKey(b?.slideId)||!triggerKey(b?.objectId))throw Error('绑定需要 dataset、slideId 和 objectId')
    const {dataset,slideId,objectId,kind}=b
    const token=JSON.stringify([slideId,objectId])
    try{
      if(seen.has(token))throw Error('同一对象只能绑定一次')
      seen.add(token)
      if(!datasets.has(dataset))throw Error('找不到数据集 '+dataset)
      if(!slides.has(slideId))throw Error('找不到页面')
      const target=bindingTarget(p,slides.get(slideId),objectId,dest)
      const values=boundResult(datasets.get(dataset),b,target.layer)
      const delta=bindingDelta(target.layer,values)
      if(!write&&delta.count)throw Error('对象与数据快照不一致，请刷新数据或解除绑定')
      if(write){
        target.write(values)
        result.push({dataset,slideId,objectId,kind,...delta})
      }
    }catch(e){throw Error(slideId+' / '+objectId+' · '+e.message)}
  }
  return result
}
function dataTransaction(input,patch={}){
  dataFields(patch,['datasets','bindings'],'数据更新')
  const next=copyTree(input)
  if(patch.datasets!==undefined)next.datasets=mergeDesignFields(next.datasets,patch.datasets)
  if(patch.bindings!==undefined)next.bindings=copyTree(patch.bindings)
  const changes=resolveBindings(next,true)
  for(const name of new Set(changes.map(v=>v.dataset))){
    const old=input.datasets?.[name]
    if(!old||!Object.hasOwn(patch.datasets||{},name))continue
    const fresh=next.datasets[name]
    if(old.key!==fresh.key)throw Error('不能直接改变已绑定数据集的行键 '+old.key)
    const types=new Map(old.columns.map(c=>[c.id,c.type]))
    for(const c of fresh.columns)if(types.has(c.id)&&c.type!==types.get(c.id))throw Error('已绑定数据列类型变化 '+c.id)
  }
  const project=prepareProject(next)
  return {changes,project}
}
function refreshData(input,patch){return dataTransaction(input,patch).project}
async function previewData(input,patch){
  const snapshot=copyTree(input),result=dataTransaction(snapshot,patch)
  const [baseRevision,revision]=await Promise.all([contentId(snapshot),contentId(result.project)])
  return {...result,baseRevision,revision,warnings:warningsFor(result.project)}
}
async function applyDataPreview(input,preview){
  const next=copyTree(preview?.project),base=copyTree(input)
  const [baseRevision,revision]=await Promise.all([contentId(base),contentId(next)])
  if(baseRevision!==preview?.baseRevision||revision!==preview?.revision)throw Error('STALE_REVISION 工程或预览已变化，请重新预览')
  // Replay the data-only update, so a caller cannot use a preview to modify
  // unrelated links, code, media, layer positions or any other slide fields.
  const safe=refreshData(base,{datasets:mergeDatasetChanges(base.datasets,next.datasets),bindings:next.bindings})
  if(await contentId(safe)!==revision)throw Error('数据预览包含非数据修改，请重新预览')
  return safe
}
function mergeDatasetChanges(before,after){
  if(before===undefined&&after===undefined)return
  const removed=Object.keys(before||{}).filter(k=>!Object.hasOwn(after||{},k))
  return {...Object.fromEntries(removed.map(k=>[k,null])),...after}
}

function dataBinding(s,id,p=project){
  return p.bindings?.find(b=>b.slideId===s.id&&b.objectId===id)
}
function bindingsFor(s,layers,p=project){
  if(!p.bindings?.length)return []
  const ids=new Set()
  walk(layers,l=>{
    ids.add(l.id)
    if(l.type==='use')for(const b of p.bindings)if(b.slideId===s.id&&b.objectId.startsWith(l.id+'/'))ids.add(b.objectId)
  })
  return p.bindings.filter(b=>b.slideId===s.id&&ids.has(b.objectId))
}
function copyBindings(p,slideId,to,remap){
  if(!p.bindings?.length)return
  const entries=p.bindings.filter(b=>b.slideId===slideId&&(!remap||remap.has(b.objectId)))
  p.bindings.push(...entries.map(b=>({...copyTree(b),slideId:to,objectId:remap?.get(b.objectId)??b.objectId})))
}
function appendDatasets(p,incoming,slideIds){
  if(!incoming.datasets)return
  const names=scopedNames(p.datasets,incoming.datasets)
  p.datasets??={}
  for(const [k,name] of names)p.datasets[name]=incoming.datasets[k]
  if(!incoming.bindings?.length)return
  p.bindings??=[]
  for(const b of incoming.bindings)p.bindings.push({...b,dataset:names.get(b.dataset),slideId:slideIds.get(b.slideId)})
}
