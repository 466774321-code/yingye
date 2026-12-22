// Shared, local data model for the spreadsheet editor, HTML, Canvas and OOXML.
// Quoting preserves commas, tabs, double quotes and literal newlines in a cell.
function delimitedRows(value,delimiter,loose=false){
  const src=String(value).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')
  if(!delimiter){
    const head=src.split('\n',1)[0].replace(/"(?:[^"]|"")*"/g,'')
    delimiter=head.includes('\t')?'\t':head.includes(',')?',':head.includes('，')?'，':head.includes(';')?';':','
  }
  const rows=[]
  let field='',line=[],quoted=false,closed=false
  const finish=()=>{
    line.push(closed?field:field.trim())
    field='';closed=false
  }
  for(let i=0;i<=src.length;i++){
    const ch=src[i]
    if(quoted){
      if(ch===undefined)throw Error('引号尚未闭合')
      if(ch==='"'){
        if(src[i+1]==='"'){field+='"';i++}
        else{quoted=false;closed=true}
      }else field+=ch
    }else if(ch===delimiter)finish()
    else if(ch==='\n'||ch===undefined){
      if(field||closed||line.length){finish();rows.push(line)}
      line=[]
    }else if(ch==='"'&&!field.trim()&&!closed){field='';quoted=true}
    else if(closed){if(!/\s/.test(ch))throw Error('引号后请用分隔符或换行')}
    else field+=ch
  }
  if(!loose&&!checkTable({rows}))throw Error('请提供非空数据，每行列数须相同')
  return rows
}
function cellText(v){
  const s=v===null?'—':String(v)
  return /["\n\r\t,，;]|^\s|\s$/.test(s)?'"'+s.replaceAll('"','""')+'"':s
}
function dataText(rows){return rows.map(r=>r.map(cellText).join(', ')).join('\n')}
function readNumber(value,asPercent=false){
  const source=String(value).normalize('NFKC').trim().replace(/^−/,'-').replace(/\s+%$/,'%')
  if(!/^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?%?$/.test(source))return NaN
  const number=source.replaceAll(',','')
  if(!asPercent&&!number.endsWith('%'))return Number(number)
  const [mantissa,exponent]=number.replace(/%$/,'').split(/[Ee]/)
  return Number(mantissa+'e'+(Number(exponent||0)-2))
}
function missingNumber(v){return /^(?:|[-—–－]+|\.{2,3}|…+|N\/?A|#N\/A|暂无数据)$/i.test(String(v).trim())}
function parseData(text,options={}){
  const rows=delimitedRows(text,options.delimiter)
  if(!options.chart)return {rows}
  const read=v=>options.gaps&&missingNumber(v)?null:readNumber(v)
  const header=options.header??(rows.length>1&&rows[0].slice(1).every(v=>v&&Number.isNaN(read(v))))
  const result={}
  if(header)result.series=rows.shift().slice(1)
  result.data=rows.map(([name,...values],i)=>{
    const numbers=values.map(read)
    if(numbers.some(n=>n!==null&&!Number.isFinite(n)))throw Error('数据行 '+(i+1)+' 有空值或无效数字')
    return [name,...numbers]
  })
  if(!checkData(result))throw Error('请提供标签和至少一列数值')
  if(rows.every(r=>r.slice(1).every(v=>/[%％]$/.test(v)||options.gaps&&missingNumber(v))))result.percent=true
  return result
}
function tableGrid(l){
  const divide=(arr,total,n)=>{
    const weights=arr||Array(n).fill(1),sum=weights.reduce((a,b)=>a+b,0)
    return weights.map(w=>w/sum*total)
  }
  const widths=divide(l.colWidths,l.w,l.rows[0].length)
  const heights=divide(l.rowHeights,l.h,l.rows.length)
  const paper=l.paper||'#FFFFFF',plain=l.tableStyle==='threeLine'
  const accent=l.accent||(plain?l.color:'#5447CC')
  const header=l.headerColor||(plain?l.color:'#FFFFFF')
  const padding=Math.min(l.padding??12,Math.min(...widths)*.44)
  const edge=l.ruleWidth??Math.max(1.5,l.size*.095)
  let y=0
  const rows=l.rows.map((row,i)=>{
    let x=0
    const h=heights[i],bold=i===0
    const color=bold?header:l.color
    const bg=plain?paper:bold?accent:i%2?l.stripe||'#F3F4F8':paper
    const top=plain&&i===0?edge:0
    const bottom=!plain?0:i===l.rows.length-1?edge:!i?edge*.52:0
    const cells=row.map((value,j)=>{
      const w=widths[j],align=l.colAlign?.[j]||'left'
      const cell={x,y,w,h,color,bg,align,bold,text:String(value)}
      x+=w
      return cell
    })
    const result={y,h,cells,top,bottom}
    y+=h
    return result
  })
  return {widths,heights,padding,accent,rows}
}
function validateTable(l,warnings){
  if(!checkTable(l))throw Error('表格各行必须等长')
  const validWeights=(v,n)=>!v||Array.isArray(v)&&v.length===n&&v.every(positive)&&Number.isFinite(v.reduce((a,b)=>a+b,0))
  const count=l.rows[0].length
  if(!validWeights(l.colWidths,count)||!validWeights(l.rowHeights,l.rows.length))throw Error('表格列宽、行高须与数据一一对应，且为正数')
  if(l.colAlign&&(!Array.isArray(l.colAlign)||l.colAlign.length!==count||l.colAlign.some(v=>!['left','center','right'].includes(v))))throw Error('请为每一列选择对齐方式')
  if(![undefined,'banded','threeLine'].includes(l.tableStyle))throw Error('未知表格样式')
  if(['paper','stripe','headerColor'].some(k=>l[k]!=null&&!isColor(l[k])))throw Error('表格配色应为 #RRGGBB')
  if(!Number.isFinite(l.padding??0)||l.padding<0||!positive(l.ruleWidth??1))throw Error('请检查表格边距或线宽')
  const {rows,padding}=tableGrid(l)
  const overflow=[]
  for(const [i,row] of rows.entries()){
    useFont(ctx,{...l,bold:!i})
    for(const [j,c] of row.cells.entries()){
      const lines=c.text.split('\n')
      if(lines.length*l.size*1.16>row.h+1||lines.some(s=>ctx.measureText(s).width>c.w-padding*2+1)){
        overflow.push((i+1)+' 行 '+(j+1)+' 列')
        if(overflow.length>=3)break
      }
    }
    if(overflow.length>=3)break
  }
  if(overflow.length)warnings.push(layerTitle(l)+' 可能放不下内容，请检查第 '+overflow.join('、第 '))
}
const chartPalette=['#6054D8','#23A99A','#FF9A50','#3F80DA','#D9638B','#E4BF51','#96C77A']
function palette(l,index){return l.palette?.[index]||(index===0?l.accent||l.color:chartPalette[index%chartPalette.length])}
function chartSeries(l){
  return l.data[0].slice(1).map((_,i)=>l.series?.[i]||(l.data[0].length===2&&l.name)||'系列 '+(i+1))
}
function showAxis(l){return l.axis??(l.chartType==='scatter')}
function showValues(l){return l.labels??(l.chartType!=='scatter')}
function horizontalDomain(l){
  return chartDomain({min:l.xMin,max:l.xMax,step:l.xStep,data:l.data.map(r=>['',+r[0]])})
}
function showLegend(l){return l.legend??(l.data[0].length>2)}
function valueFormat(l){
  if(l.decimals==null&&!l.percent)return 'General'
  return '0'+(l.decimals?'.'+'0'.repeat(l.decimals):'')+(l.percent?'%':'')
}
function chartValue(l,value,axis=false){
  if(value===null)return ''
  let n=value*(l.percent?100:1)
  if(Math.abs(n)<1e-12)n=0
  if(axis)return String(+n.toPrecision(9))+(l.percent?'%':'')
  const decimals=l.decimals??(l.percent?0:null)
  return (decimals!=null?n.toFixed(decimals):String(+n.toPrecision(10)))+(l.percent?'%':'')
}
function chartDomain(l){
  let high=-Infinity,low=Infinity
  for(const r of l.data)for(let i=1;i<r.length;i++){
    if(r[i]===null)continue
    low=Math.min(low,r[i]);high=Math.max(high,r[i])
  }
  const bottom=l.min??Math.min(0,low),top=l.max??Math.max(0,high)
  const raw=((top-bottom)||1)/5,unit=10**Math.floor(Math.log10(raw))
  const step=l.step??([1,2,2.5,5,10].find(k=>k*unit>=raw-raw*1e-10)*unit)
  const round=v=>+v.toPrecision(12)
  const min=l.min??round(Math.floor(bottom/step+1e-10)*step)
  const max=l.max??round(Math.max(Math.ceil(top/step-1e-10)*step,min+step))
  return {min,max,step,low,high}
}
function validateChart(l){
  if(!checkData(l)||!['bar','horizontal','line','pie','scatter',undefined].includes(l.chartType))throw Error('图表需包含标签和等长数值序列')
  if(l.series&&(!Array.isArray(l.series)||l.series.length!==l.data[0].length-1||!l.series.every(s=>typeof s==='string')))throw Error('系列名称应与数值列一一对应')
  if(l.decimals!=null&&(!Number.isInteger(l.decimals)||l.decimals<0||l.decimals>6))throw Error('小数位数须为 0 至 6 的整数')
  if(['labels','legend','axis','percent'].some(k=>l[k]!=null&&typeof l[k]!=='boolean')||
    !['top','bottom',undefined].includes(l.legendPosition)||l.gridColor&&!isColor(l.gridColor))throw Error('图表标签、图例或刻度设置有误')
  if(l.chartType==='scatter'){
    if(l.data.some(r=>!String(r[0]).trim()||!Number.isFinite(+r[0])))throw Error('散点图的第一列应为横坐标数值')
    if(l.scatterLines&&(!Array.isArray(l.scatterLines)||l.scatterLines.some(i=>!Number.isInteger(i)||i<0||i>=l.data[0].length-1)))throw Error('请检查散点图的连线系列编号')
    if(!Number.isFinite(l.pointSize??8)||l.pointSize<3||l.pointSize>96)throw Error('散点直径应在 3 到 96 像素之间')
    if(!positive(l.xStep??1)||!Number.isFinite(l.xMin??0)||!Number.isFinite(l.xMax??0))throw Error('请检查横轴范围与刻度间距')
    const {min,max,step,low,high}=horizontalDomain(l)
    if(!positive(step)||!positive(max-min)||(max-min)/step>100||min>low||max<high)throw Error('横轴应覆盖全部数据，刻度数不超过 100')
  }
  if(l.chartType==='pie'){
    if(l.data.some(d=>d.length!==2||d[1]<0)||!l.data.some(d=>d[1]>0))throw Error('饼图需要一列非负数据且总和大于 0')
    return
  }
  if(!positive(l.step??1)||!Number.isFinite(l.min??0)||!Number.isFinite(l.max??0))throw Error('请检查数轴范围与刻度间距')
  const {min,max,low,high,step}=chartDomain(l)
  if(!(max>min)||![min,max,step,max-min].every(Number.isFinite)||!positive(step)||(max-min)/step>100)throw Error('请检查数轴范围并将刻度数控制在 100 以内')
  if(min>low||max<high)throw Error('数轴范围应覆盖全部数据')
  if(!['line','scatter'].includes(l.chartType)&&(min>0||max<0))throw Error('条形图与柱状图应包含零基线')
}
function paintChart(c,l,index){
  const data=l.data,n=data.length,names=chartSeries(l),k=names.length
  const horizontal=l.chartType==='horizontal',pie=l.chartType==='pie',line=l.chartType==='line'
  const ink=l.ink||'#242638',size=l.size,pad=size*.38
  useFont(c,l)
  c.textBaseline='middle'
  const width=s=>c.measureText(s).width
  function label(s,x,y,w,align='center',color=ink){
    if(index){
      const span=Math.min(width(s),Math.max(1,w))
      index(s,x-(align==='center'?span/2:align==='right'?span:0),y-size/2,span,size)
    }
    c.fillStyle=color;c.textAlign=align
    c.fillText(s,x,y,Math.max(1,w))
  }
  let t=pad,b=l.h-pad,left=pad,right=l.w-pad
  if(showLegend(l)){
    const labels=pie?data.map(d=>d[0]):names
    const item=labels.map(s=>width(s)+2.55*size)
    const total=item.reduce((a,b)=>a+b,0)
    const k=Math.min(1,l.w/total)
    let x=(l.w-total*k)/2
    const y=l.legendPosition==='top'?t+.6*size:b-.6*size
    labels.forEach((s,j)=>{
      const square=size*.68*k
      c.fillStyle=palette(l,j);c.fillRect(x+.55*size*k,y-square/2,square,square)
      label(s,x+1.68*size*k,y,item[j]*k-2.55*size*k,'left')
      x+=item[j]*k
    })
    if(l.legendPosition==='top')t+=size*1.93
    else b-=size*1.93
  }
  if(l.chartType==='scatter'){
    const xDomain=horizontalDomain(l),yDomain=chartDomain(l)
    const ticks=d=>Array.from({length:Math.floor((d.max-d.min)/d.step+1e-7)+1},(_,j)=>d.min+j*d.step)
    const xt=ticks(xDomain),yt=ticks(yDomain),axis=showAxis(l)
    const ylabel=v=>chartValue(l,v,true),xlabel=v=>chartValue({percent:false},v,true)
    const marker=l.pointSize??8
    if(axis){
      left+=Math.max(...yt.map(v=>width(ylabel(v))))+size*.66
      right-=width(xlabel(xDomain.max))*.6
      b-=size*1.68;t+=size*(showValues(l)?1.32:.6)
    }else{left+=marker/2;right-=marker/2;t+=marker/2;b-=marker/2}
    const x=v=>left+(v-xDomain.min)/(xDomain.max-xDomain.min)*(right-left)
    const y=v=>b-(v-yDomain.min)/(yDomain.max-yDomain.min)*(b-t)
    if(axis){
      c.lineWidth=1;c.strokeStyle=l.gridColor||'#DBE0E8'
      c.beginPath()
      for(const v of xt){
        c.moveTo(x(v),t);c.lineTo(x(v),b)
        label(xlabel(v),x(v),b+size,(right-left)/xt.length*.94)
      }
      for(const v of yt){
        c.moveTo(left,y(v));c.lineTo(right,y(v))
        label(ylabel(v),left-size*.6,y(v),left-size*.6,'right')
      }
      c.stroke()
    }
    names.forEach((name,j)=>{
      const color=palette(l,j),link=l.scatterLines?.includes(j)
      if(link){c.beginPath();c.lineWidth=2.35;c.strokeStyle=color}
      for(const r of data){
        const px=x(+r[0]),py=y(r[j+1])
        if(link)c.lineTo(px,py)
        else{
          c.fillStyle=color
          c.beginPath();c.arc(px,py,marker/2,0,Math.PI*2);c.fill()
        }
        if(showValues(l))label(chartValue(l,r[j+1]),px,py-size*.8,size*6)
      }
      if(link)c.stroke()
    })
    return
  }
  if(pie){
    const total=data.reduce((sum,d)=>sum+d[1],0)
    const x=l.w/2,y=(b+t)/2,r=Math.max(1,Math.min(l.w,b-t)*.48)
    let a=-Math.PI/2
    data.forEach(([name,value],j)=>{
      if(!value)return
      const angle=a+Math.PI*2*value/total
      c.fillStyle=palette(l,j);c.beginPath();c.moveTo(x,y);c.arc(x,y,r,a,angle);c.fill()
      if(l.labels!==false){
        const tx=x+Math.cos((a+angle)/2)*r*.63,ty=y+Math.sin((a+angle)/2)*r*.63
        if(!showLegend(l))label(name,tx,ty-size*.52,r*.82,'center','#FFFFFF')
        label(chartValue(l,l.percent?value/total:value),tx,ty+(showLegend(l)?0:size*.56),r*.8,'center','#FFFFFF')
      }
      a=angle
    })
    return
  }
  const {min,max,step,low,high}=chartDomain(l)
  const ticks=Array.from({length:Math.floor((max-min)/step+1e-7)+1},(_,i)=>min+i*step)
  const tickWidth=Math.max(...ticks.map(v=>width(chartValue(l,v,true))))
  const maxLabel=values=>values.reduce((w,v)=>Math.max(w,width(v)),0)
  const space=l.labels===false?0:horizontal?maxLabel(data.flatMap(d=>d.slice(1).map(v=>chartValue(l,v))))+size*.6:size*1.35
  if(horizontal){
    const categories=Math.min(l.w*.44,maxLabel(data.map(d=>d[0])))+size*.65
    left+=categories+(low<0?space:0)
    right-=high>=0?Math.max(space,l.axis?tickWidth/2:0):0
    if(l.axis)b-=size*1.64
  }else{
    if(l.axis)left+=tickWidth+size*.7
    b-=size*1.56+(low<0?space:0)
    if(high>=0)t+=space
  }
  const aw=Math.max(1,right-left),ah=Math.max(1,b-t)
  const distance=(horizontal?ah:aw)/n
  const val=v=>horizontal?left+(v-min)/(max-min)*aw:t+(max-v)/(max-min)*ah
  const cat=i=>(horizontal?t:left)+distance*(i+.5)
  const position=(i,j)=>cat(i)+(line?0:(j-(k-1)/2)*distance*.71/k)
  if(l.axis)for(const tick of ticks){
    c.lineWidth=1;c.strokeStyle=l.gridColor||'#DBE0E8'
    const p=val(tick)
    c.beginPath()
    c.moveTo(horizontal?p:left,horizontal?t:p);c.lineTo(horizontal?p:right,horizontal?b:p);c.stroke()
    if(horizontal)label(chartValue(l,tick,true),p,b+size,aw/ticks.length)
    else label(chartValue(l,tick,true),left-size*.6,p,left-size*.6,'right')
  }
  data.forEach(([name],i)=>{
    if(horizontal)label(name,left-pad-(low<0?space:0),cat(i),left-pad-(low<0?space:0),'right')
    else label(name,cat(i),b+size*.98+(low<0?space:0),distance*.96)
  })
  for(let j=0;j<k;j++){
    const color=palette(l,j)
    if(line){
      c.strokeStyle=color;c.lineWidth=2.8;c.lineJoin='round';c.beginPath()
      let start=true
      data.forEach((d,i)=>{
        if(d[j+1]===null){start=true;return}
        if(start)c.moveTo(cat(i),val(d[j+1]))
        else c.lineTo(cat(i),val(d[j+1]))
        start=false
      })
      c.stroke()
    }
    data.forEach((d,i)=>{
      if(d[j+1]===null)return
      const v=d[j+1],w=distance*.655/k,pos=position(i,j),p=val(v),zero=val(0)
      c.fillStyle=color
      if(line){c.beginPath();c.arc(pos,p,4.3,0,Math.PI*2);c.fill()}
      else if(horizontal)c.fillRect(zero,pos-w/2,p-zero,w)
      else c.fillRect(pos-w/2,p,w,zero-p)
      if(l.labels!==false){
        const str=chartValue(l,v),gap=v<0?-1:1
        if(horizontal)label(str,p+gap*pad,pos,space,v<0?'right':'left')
        else label(str,pos,p-gap*size*.81,line?distance*.92:distance*.86/k)
      }
    })
  }
}
function paintTable(c,l,index){
  const {rows,padding,accent}=tableGrid(l)
  c.textBaseline='middle'
  for(const row of rows)for(const cell of row.cells){
    const {x,y,w,h,align}=cell
    c.fillStyle=cell.bg;c.fillRect(x,y,w,h)
    useFont(c,{...l,bold:cell.bold})
    c.textAlign=align;c.fillStyle=cell.color
    const pos=align==='center'?x+w/2:align==='right'?x+w-padding:x+padding
    const lines=cell.text.split('\n')
    lines.forEach((s,i)=>{
      const center=y+h/2+(i-(lines.length-1)/2)*l.size*1.2,limit=Math.max(1,w-2*padding)
      if(index){
        const span=Math.min(c.measureText(s).width,limit)
        index(s,pos-(align==='center'?span/2:align==='right'?span:0),center-l.size/2,span,l.size)
      }
      c.fillText(s,pos,center,limit)
    })
  }
  c.fillStyle=accent
  for(const {y,h,top,bottom} of rows){
    if(top)c.fillRect(0,y,l.w,top)
    if(bottom)c.fillRect(0,y+h-bottom,l.w,bottom)
  }
}
