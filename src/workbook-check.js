// Check the cache PowerPoint displays against the same cells that "Edit
// Data" will open. Read only embedded sheets and already cached values.
async function verifyChartWorkbook(chart,entry){
  let budget=32*1024*1024
  const tooBig=()=>Error('图表工作簿超出检查上限')
  const archive=await JSZip.loadAsync(await readZipBlob(entry,budget,tooBig))
  async function part(name){
    const file=archive.file(name)
    if(!file)throw Error('缺少工作表部件')
    const data=await readZipBlob(file,budget,tooBig)
    budget-=data.size
    const xml=await data.text()
    if(/<!DOCTYPE/i.test(xml))throw Error('不支持的 XML 声明')
    return xmlDoc(xml)
  }
  const book=await part('xl/workbook.xml'),links=await part('xl/_rels/workbook.xml.rels')
  const sheets=new Map(),loaded=new Map()
  for(const sheet of childrenNamed(desc(book,'sheets'),'sheet')){
    const rel=childrenNamed(links.documentElement,'Relationship').find(r=>attr(r,'Id')===relId(sheet))
    if(attr(rel,'TargetMode')==='External'||!attr(rel,'Type').endsWith('/worksheet'))continue
    sheets.set(attr(sheet,'name'),partName('xl/workbook.xml',attr(rel,'Target')))
  }
  const combine=el=>Array.from(el.getElementsByTagNameNS('*','t'),n=>n.textContent).join('')
  const shared=archive.file('xl/sharedStrings.xml')?childrenNamed((await part('xl/sharedStrings.xml')).documentElement,'si').map(combine):[]
  async function sheetFor(name){
    if(!sheets.has(name))throw Error('图表引用的工作表不存在')
    if(!loaded.has(name)){
      const cells=new Map(),doc=await part(sheets.get(name))
      for(const item of doc.getElementsByTagNameNS('*','c')){
        const id=attr(item,'r')
        if(!id||cells.has(id))throw Error('工作表单元格编号缺失或重复')
        const t=attr(item,'t','n'),value=child(item,'v')?.textContent
        if(t==='s'&&(!/^\d+$/.test(value)||shared[Number(value)]===undefined))throw Error('共享字符串索引无效')
        const text=t==='s'?shared[Number(value)]:t==='inlineStr'?combine(item):value
        cells.set(id,{text,t})
      }
      loaded.set(name,cells)
    }
    return loaded.get(name)
  }
  let ranges=0,points=0
  for(const series of chart.getElementsByTagNameNS('*','ser')){
    let axes=0
    for(const role of ['tx','cat','val','xVal','yVal']){
      const root=child(series,role)
      if(!root)continue
      const ref=child(root,'numRef')||child(root,'strRef')||child(root,'multiLvlStrRef')
      if(!ref&&role==='tx')continue
      const f=child(ref,'f')?.textContent||''
      const m=f.match(/^(?:'((?:[^']|'')+)'|([^'!\[\]]+))!\$?([A-Z]{1,3})\$?([1-9]\d{0,6})(?::\$?([A-Z]{1,3})\$?([1-9]\d{0,6}))?$/i)
      if(!m||m[5]&&m[5]!==m[3])throw Error('只检查内嵌工作表中的单列连续范围')
      const sheet=(m[1]||m[2]).replaceAll("''","'"),cells=await sheetFor(sheet)
      const start=Number(m[4]),end=Number(m[6]||m[4]),size=end-start+1
      if(size<1||size>100000||points+size>500000)throw tooBig()
      const numeric=ref.localName==='numRef',cache=child(ref,ref.localName.replace(/Ref$/,'Cache'))
      if(!cache||num(child(cache,'ptCount'),'val',-1)!==size)throw Error('缓存长度与工作表引用范围不一致')
      const byIndex=new Map()
      const levels=childrenNamed(cache,'lvl')
      if(levels.length>1)throw Error('未支持多层类别标签')
      for(const point of childrenNamed(levels[0]||cache,'pt')){
        const i=num(point,'idx',-1)
        if(!Number.isInteger(i)||i<0||i>=size||byIndex.has(i))throw Error('图表缓存索引异常')
        byIndex.set(i,child(point,'v')?.textContent)
      }
      for(let i=0;i<size;i++){
        const addr=m[3].toUpperCase()+(start+i),cell=cells.get(addr)
        const actual=cell?.text,expected=byIndex.get(i)
        let match
        if(numeric){
          const empty=v=>v==null||!v.trim()
          match=empty(actual)&&empty(expected)||!empty(actual)&&!empty(expected)&&cell.t==='n'&&
            Number.isFinite(Number(actual))&&Number(actual)===Number(expected)
        }else match=(actual??'')===(expected??'')
        if(!match)throw Error('缓存与工作表 '+addr+' 不一致')
      }
      if(role!=='tx')axes++
      ranges++;points+=size
    }
    if(axes!==2)throw Error('图表系列缺少横轴或数据列')
  }
  if(!ranges)throw Error('没有可核对的图表数据')
  return {ranges,points,sheets:loaded.size}
}
