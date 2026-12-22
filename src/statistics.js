// Import a statistical matrix locally. Metadata is retained separately from
// the numeric cells, which are never evaluated as markup or spreadsheet code.
const statistics=(()=>{
  const publications=[
    'sj/zxfb/202302/t20230203_1901342','sj/zxfb/202302/t20230203_1901715','sj/zxfb/202401/t20240116_1946622',
    'zwfwck/sjfb/202501/t20250117_1958325','sj/zxfb/202601/t20260119_1962321'
  ].map((path,i)=>'链接：'+(2021+i)+' 年 https://www.stats.gov.cn/'+path+'.html')
  const example=[
    '全国居民人均收支',
    '指标\t单位\t2025年\t2024年\t2023年\t2022年\t2021年',
    '人均可支配收入\t元\t43,377\t41,314\t39,218\t36,883\t35,128',
    '人均消费支出\t元\t29,476\t28,227\t26,796\t24,538\t24,100',
    '可支配收入名义增速\t%\t5.0\t5.3\t6.3\t5.0\t9.1',
    '消费支出名义增速\t%\t4.4\t5.3\t9.2\t1.8\t13.6',
    '数据来源：国家统计局，2021—2025 年《居民收入和消费支出情况》',
    '注：人均数为全国居民全年数据。名义增速为各年公布的同比增速，未扣除价格因素。',
    ...publications
  ].join('\n')
  function period(value){
    const s=value.normalize('NFKC').replace(/\s+/g,'')
    let m=s.match(/^((?:18|19|20|21)\d{2})年?$/)
    if(m)return {kind:'年',key:+m[1]}
    m=s.match(/^(\d{4})[-./年](0?[1-9]|1[0-2])[-./月](0?[1-9]|[12]\d|3[01])日?$/)
    if(m)return {kind:'日',key:m[1]*10000+m[2]*100+Number(m[3])}
    m=s.match(/^((?:18|19|20|21)\d{2})(?:年|[-./])?(0?[1-9]|1[0-2])月?份?$/)
    if(m)return {kind:'月',key:m[1]*12+Number(m[2])}
    m=s.match(/^(\d{4})(?:年?第?([一二三四1-4])季度|[-年]?Q([1-4]))$/i)
    if(m)return {kind:'季度',key:m[1]*4+(Number(m[2]||m[3])||' 一二三四'.indexOf(m[2]))}
  }
  function seriesLabel(label){
    const text=label.trim()
    const match=text.match(/^(.*)[（(]\s*([^()（）]+)\s*[）)]\s*$/)
    if(!match||!match[1].trim()||!/[%％元人户吨克米件台辆套个时天年日度瓦升次家里倍千百万亿顷亩点]|=100/.test(match[2]))return {name:text}
    return {name:match[1].trim(),unit:match[2].trim()}
  }
  function inferDelimiter(input){
    const head=input.slice(0,65536).replace(/"(?:[^"]|"")*"/g,'')
    if(head.includes('\t'))return '\t'
    const score=d=>head.split('\n',24).reduce((n,r)=>n+Number(r.includes(d)),0)
    return [',',';','，'].sort((a,b)=>score(b)-score(a))[0]
  }
  const realGrowth=/[（(]?\s*括号内为实际(?:增速|增长率|增长速度)\s*[）)]?$/
  // The outside and parenthesized values have different meanings. Only
  // expand them when the publisher explicitly identifies the second number.
  function growthColumns(raw,notes){
    if(!realGrowth.test(raw.name)||!/[％%]/.test(raw.name))return [raw]
    const nominal=[],actual=[]
    for(const cell of raw.values){
      const pair=cell.match(/^([^（(]+)[（(]([^（）()]+)[）)]$/)
      nominal.push(pair?pair[1].trim():cell)
      actual.push(pair?pair[2].trim():'')
    }
    notes.push('原表口径　'+raw.name)
    const cols=[{name:'名义增速',unit:'%',values:nominal}]
    if(actual.some(v=>!missingNumber(v)))cols.push({name:'实际增速',unit:'%',values:actual})
    return cols
  }
  function matrix(input){
    if(typeof input==='string'){
      if(input.length>4*1024*1024)throw Error('请截取 4 MiB 以内的统计表。')
      input=delimitedRows(input,inferDelimiter(input),true)
    }
    if(!Array.isArray(input)||input.some(row=>!Array.isArray(row)))throw Error('请粘贴表格，或传入二维数组。')
    const rows=[],notes=[],divisions=[]
    let title='',unit='',source=''
    for(const values of input){
      const row=values.map(v=>String(v??'').trim())
      const filled=row.filter(Boolean)
      if(!filled.length)continue
      const single=filled.join('，').replace(/^([^，]+[:：])，/,'$1')
      if(rows.length&&filled.length===1&&/^按.+分[：:]$/.test(single)){
        divisions.push({start:rows.length-1,name:single.slice(0,-1)})
        continue
      }
      if(rows.length===1&&filled.length===1&&realGrowth.test(single)){
        const i=rows[0].findLastIndex(Boolean)
        rows[0][i]+=' '+single
        continue
      }
      if(rows.length>1&&filled.length===1&&/^[①-⑳]/.test(single)){
        notes.push(single)
        continue
      }
      const meta=single.match(/^(数据来源|资料来源|来源|单位|注释|备注|说明|注|表名|标题|时间范围|时间跨度|数据库|链接)\s*[:：]\s*(.*)$/)
      if(meta){
        const [,name,value]=meta
        if(name.endsWith('来源'))source=value
        else if(name==='单位')unit=value
        else if(name==='表名'||name==='标题')title=value
        else notes.push(name==='链接'?value:single)
      }else if(!rows.length&&filled.length===1&&row[0]){
        if(!title)title=filled[0]
        else notes.push(single)
      }else rows.push(row)
    }
    if(rows.length<2)throw Error('至少需要一行表头和一行数据。')
    while(rows[0].length&&!rows[0].at(-1))rows[0].pop()
    const n=rows[0].length
    if(n<2)throw Error('请检查分隔符和表头。')
    if(n>1001||rows.length>1001)throw Error('一次最多读入 1000 个数据行和 1000 个数据列。')
    for(const [i,row] of rows.entries()){
      if(row.slice(n).some(Boolean))throw Error('表格第 '+(i+1)+' 行比表头多出数据，千分位数字在 CSV 中请加双引号。')
      if(row.length<n)throw Error('表格第 '+(i+1)+' 行比表头少列，缺数可填 —。')
      row.length=n
    }
    return {rows,title,unit,source,notes,divisions}
  }
  function readSeries(raw,fallbackUnit,labels){
    const {name,unit}=seriesLabel(raw.name)
    if(!name)throw Error('请为每个指标填写名称。')
    const clean=s=>s?.trim().normalize('NFKC')
    if(raw.unit&&unit&&clean(raw.unit)!==clean(unit))throw Error(name+' 的单位列与名称中的单位不一致。')
    let u=clean(raw.unit||unit||fallbackUnit)||''
    const valid=raw.values.filter(v=>!missingNumber(v))
    const suffix=valid.filter(v=>/[%％]$/.test(v)).length
    if(suffix&&u&&u!=='%')throw Error(name+' 的百分数与单位“'+u+'”不一致。')
    if(!u&&suffix){
      if(suffix!==valid.length)throw Error(name+' 混用了百分数与普通数字，请统一标记或指定单位 %。')
      u='%'
    }
    const percent=u==='%'
    let decimals=0
    const values=raw.values.map((v,i)=>{
      if(missingNumber(v))return null
      const value=readNumber(v,percent)
      if(!Number.isFinite(value))throw Error('请检查“'+name+'”在“'+labels[i]+'”的数值“'+v.slice(0,44)+'”。')
      const s=v.normalize('NFKC').replace(/%$/,'')
      const exponent=Number(s.match(/e([+-]?\d+)$/i)?.[1]||0)
      const places=(s.match(/\.(\d+)/)?.[1]?.length||0)-exponent
      decimals=Math.max(decimals,places)
      return value
    })
    if(!valid.length)throw Error('“'+name+'”没有可用数字，请检查表格方向或移除此指标。')
    return {name,unit:u,percent,values,decimals:Math.min(6,decimals)}
  }
  function parse(input,options={}){
    const {rows,title,unit,source,notes,divisions}=matrix(input)
    const [head,...body]=rows
    const unitCol=['单位','计量单位'].includes(head[1])
    const offset=unitCol?2:1
    const header=head.slice(offset)
    if(!header.length||header.some(s=>!s))throw Error('请检查空白列名。')
    const first=body.map(r=>r[0])
    const across=header.every(period),down=first.every(period)
    let orientation=options.orientation??'auto'
    if(orientation==='auto')orientation=unitCol||across&&!down?'rows':'columns'
    if(!['rows','columns'].includes(orientation))throw Error('表格方向应为 rows、columns 或 auto。')
    const byRow=orientation==='rows'
    if(unitCol&&!byRow)throw Error('第二列为单位时请选择“每行一个指标”。')
    const labels=byRow?header:first
    if(labels.some(v=>!v))throw Error('存在空白的时间或类别，请补齐后导入。')
    const raw=byRow?body.map(r=>({name:r[0],unit:unitCol?r[1]:'',values:r.slice(offset)})):
      header.map((name,i)=>({name,values:body.map(row=>row[i+offset])}))
    const series=raw.flatMap(s=>growthColumns(s,notes))
    if(series.length>60)throw Error('一次最多读入 60 个指标，请检查表格方向或缩小范围。')
    const parsed=series.map(s=>readSeries(s,options.unit||unit,labels))
    const keys=parsed.map(s=>s.name+'\n'+s.unit)
    if(new Set(keys).size!==keys.length)throw Error('存在同名同单位指标，请将地区或统计口径补入名称。')
    const dates=labels.map(period)
    const time=dates[0]?.kind&&dates.every(v=>v?.kind===dates[0].kind)?dates[0].kind:''
    // Published tables often repeat "城镇居民" under multiple numbered
    // indicators. Keep each section separate rather than renaming categories.
    const sections=[]
    const marker=/^[（(][一二三四五六七八九十百]+[）)]\s*(.+)/
    if(!byRow&&!time&&marker.test(first[0])&&first.filter(s=>marker.test(s)).length>1){
      labels.forEach((label,i)=>{
        const match=label.match(marker)
        if(match){
          sections.push({name:match[1],start:i,count:0})
          labels[i]=match[1].match(/^(?:全国|城镇|农村)居民/)?.[0]||match[1]
        }
        sections.at(-1).count++
      })
    }
    const names=sections.length?sections.flatMap(({name,start,count})=>labels.slice(start,start+count).map(s=>name+'\n'+s)):
      time?dates.map(v=>v.key):labels
    if(new Set(names).size!==labels.length)throw Error('时间或类别存在重复，请保留唯一名称。')
    const order=labels.map((_,i)=>i)
    if(time&&options.order!=='source')order.sort((a,b)=>dates[a].key-dates[b].key)
    const missing=parsed.reduce((n,s)=>n+s.values.filter(v=>v===null).length,0)
    if(!['auto','source',undefined].includes(options.order))throw Error('时间顺序应为 auto 或 source。')
    return {title:options.title?.trim()||title||'统计数据',source:options.source?.trim()||source,
      notes,time,orientation,sections,divisions:byRow||time?[]:divisions,category:byRow?'类别':head[0]||'类别',
      sorted:order.some((v,i)=>v!==i),missing,labels:order.map(i=>labels[i]),
      series:parsed.map(s=>({...s,values:order.map(i=>s.values[i])}))}
  }
  return {parse,example}
})()
