// Read a worksheet, never recalculate formulas, open external relationships
// or execute embedded code. Only cached scalar values enter the data editor.
async function readSpreadsheet(file,{sheet}={}){
  const limit=16*1024*1024
  const large=()=>Error('工作表过大，请导出所需范围的 CSV 或精简工作簿。')
  if(!(file instanceof Blob)||!file.size)throw Error('请选择非空的 CSV、TSV 或 XLSX 文件。')
  if(file.size>limit)throw large()
  const [a,b]=new Uint8Array(await file.slice(0,2).arrayBuffer())
  if(a===0xd0&&b===0xcf)throw Error('请先将旧版 XLS 或加密工作簿另存为未加密的 XLSX 或 CSV。')
  if(a!==80||b!==75){
    if(/\.xlsx$/i.test(file.name))throw Error('无法读取 XLSX，请检查文件格式。')
    const bytes=await file.arrayBuffer()
    const enc=a===255&&b===254?'utf-16le':a===254&&b===255?'utf-16be':'utf-8'
    let text
    try{text=new TextDecoder(enc,{fatal:true}).decode(bytes)}
    catch{text=new TextDecoder('gb18030').decode(bytes)}
    if(text.includes('\0'))throw Error('请使用 CSV、TSV 或 XLSX 格式的统计表。')
    return {text,sheets:[]}
  }
  const zip=await JSZip.loadAsync(file)
  let remaining=limit
  async function xml(path,required=false){
    const entry=zip.file(path)
    if(!entry){
      if(required)throw Error('工作簿缺少 '+path)
      return
    }
    const blob=await readZipBlob(entry,remaining,large)
    remaining-=blob.size
    const text=await blob.text()
    if(/<!DOCTYPE/i.test(text))throw Error('请移除工作簿中的外部 XML 声明。')
    return xmlDoc(text)
  }
  const workbook=await xml('xl/workbook.xml',true)
  const rels=await xml('xl/_rels/workbook.xml.rels',true)
  const paths=new Map()
  for(const rel of rels.documentElement.children){
    if(attr(rel,'TargetMode')==='External'||!attr(rel,'Type').endsWith('/worksheet'))continue
    paths.set(attr(rel,'Id'),partName('xl/workbook.xml',attr(rel,'Target')))
  }
  const all=childrenNamed(desc(workbook,'sheets'),'sheet').filter(s=>paths.has(relId(s))&&attr(s,'state','visible')==='visible')
  if(!all.length)throw Error('没有可读取的可见工作表。')
  const sheets=all.map(s=>attr(s,'name'))
  const index=sheet==null?0:sheets.indexOf(sheet)
  if(index===-1)throw Error('找不到工作表 '+sheet+'，可选：'+sheets.join('、'))
  const table=await xml(paths.get(relId(all[index])),true)
  const styles=await xml('xl/styles.xml')
  const strings=await xml('xl/sharedStrings.xml')
  const textOf=el=>Array.from(el?.getElementsByTagNameNS('*','t')||[]).filter(t=>t.parentNode.localName!=='rPh').map(t=>t.textContent).join('')
  const shared=childrenNamed(strings?.documentElement,'si').map(textOf)
  const formats=new Map([[9,'0%'],[10,'0.00%'],[14,'m/d/yy'],[15,'d-mmm-yy'],[16,'d-mmm'],[17,'mmm-yy'],[22,'m/d/yy h:mm']])
  for(const f of childrenNamed(desc(styles,'numFmts'),'numFmt'))formats.set(num(f,'numFmtId'),attr(f,'formatCode'))
  const fmt=childrenNamed(desc(styles,'cellXfs'),'xf').map(x=>formats.get(num(x,'numFmtId'))||'')
  const date1904=['1','true'].includes(attr(desc(workbook,'workbookPr'),'date1904'))
  function dateLabel(cached,code){
    const days=Math.floor(Number(cached))
    if(!Number.isFinite(days)||days<0||days>2958465)return cached
    // Excel's original calendar includes a fictitious 1900-02-29.
    const origin=date1904?Date.UTC(1904,0,1):Date.UTC(1899,11,days<60?31:30)
    const iso=!date1904&&days===60?'1900-02-29':new Date(origin+days*86400000).toISOString().slice(0,10)
    return /d/i.test(code)?iso:/m/i.test(code)?iso.slice(0,7):iso.slice(0,4)+'年'
  }
  function value(cell){
    const addr=attr(cell,'r'),type=attr(cell,'t'),cached=child(cell,'v')?.textContent
    if(type==='inlineStr')return textOf(child(cell,'is'))
    if(child(cell,'f')&&!cached&&type!=='str')throw Error('单元格 '+addr+' 的公式没有缓存值，请先在表格软件中计算并保存。')
    if(type==='s'){
      if(!/^\d+$/.test(cached)||shared[Number(cached)]===undefined)throw Error('单元格 '+addr+' 缺少共享文本。')
      return shared[Number(cached)]
    }
    if(type==='e'&&cached!=='#N/A')throw Error('工作表 '+addr+' 包含错误值 '+cached)
    if(!cached||type&&type!=='n')return cached||''
    const code=(fmt[num(cell,'s')]||'').split(';')[0].replace(/"[^"]*"|\[[^\]]*\]|\\./g,'')
    if(/y|d.*m|m.*d/i.test(code))return dateLabel(cached,code)
    if(code.includes('%')){
      const number=Number(cached)
      if(!Number.isFinite(number))throw Error('单元格 '+addr+' 的百分数无效。')
      const percent=Number((number*100).toPrecision(14))
      const digits=code.match(/\.([0#]+)/)?.[1].length||0
      if(digits<=6&&Number(percent.toFixed(digits))===percent)return percent.toFixed(digits)+'%'
      return percent+'%'
    }
    return cached
  }
  const rows=[]
  let widest=0
  for(const row of childrenNamed(desc(table,'sheetData'),'row')){
    const result=[]
    let next=0
    for(const cell of childrenNamed(row,'c')){
      const column=attr(cell,'r').match(/^[A-Z]+/i)?.[0]?.toUpperCase()
      let i=next
      if(column)i=Array.from(column).reduce((x,c)=>26*x+c.charCodeAt(0)-64,0)-1
      next=i+1
      const v=value(cell)
      if(v==='')continue
      if(i>1001)throw large()
      result[i]=v
    }
    if(!result.length)continue
    widest=Math.max(widest,result.length)
    rows.push(result)
    if(rows.length*widest>200000)throw large()
  }
  const text=rows.map(r=>Array.from({length:widest},(_,i)=>cellText(r[i]??'')).join('\t')).join('\n')
  return {text,sheets,sheet:sheets[index]}
}
