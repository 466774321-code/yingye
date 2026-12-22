// Build real canvas layers so a report remains editable in both the studio
// and PowerPoint. Series with different units never share a value axis.
function statisticsProject(input,options={}){
  return statisticsPages(statistics.parse(input,options),options)
}
function statisticsPages(info,{output='both',chartType='auto'}={}){
  if(!['both','chart','table'].includes(output))throw Error('请选择图表、明细表或两者。')
  if(!['auto','line','horizontal','bar'].includes(chartType))throw Error('不支持此图表类型。')
  const {title,source,labels,series,time,notes}=info
  const ink='#102F40',mute='#475F6A',accent='#006D66',line='#CEDAD9',paper='#FAFAF6'
  const colors=[accent,'#BD471F','#425AA5']
  const groups=new Map()
  for(const s of series){
    if(!groups.has(s.unit))groups.set(s.unit,[])
    groups.get(s.unit).push(s)
  }
  const slides=[]
  const format=(s,i)=>{
    const v=s.values[i]
    if(v===null)return '—'
    return (s.percent?v*100:v).toLocaleString('en-US',{minimumFractionDigits:s.decimals,maximumFractionDigits:s.decimals})+(s.percent?'%':'')
  }
  const slice=(values,n)=>{
    const parts=[]
    const step=Math.ceil(values.length/Math.ceil(values.length/n))
    for(let i=0;i<values.length;i+=step)parts.push(values.slice(i,i+step))
    return parts
  }
  const indices=labels.map((_,i)=>i)
  const sections=info.sections.length?info.sections.map(s=>({name:s.name,ids:indices.slice(s.start,s.start+s.count)})):
    [{name:'',ids:indices}]
  // Do not put geographic breakdowns and income sources in the same
  // comparison. A leading total stays with the first breakdown.
  const comparisons=sections.flatMap(section=>{
    const first=section.ids[0],end=section.ids.at(-1)+1
    const divs=info.divisions.filter(d=>d.start>=first&&d.start<end)
    if(!divs.length)return [section]
    if(divs[0].start>first+1)divs.unshift({start:first})
    return divs.map((d,i)=>({name:section.name,division:d.name,
      ids:indices.slice(i===0?first:d.start,divs[i+1]?.start??end)})).filter(s=>s.ids.length)
  })
  function box(id,x,y,w,h,color){return {id,type:'rect',x,y,w,h,color}}
  function text(id,value,x,y,w,h,size,color=ink,bold=false,align='left'){
    useFont(ctx,{font,size,bold})
    const str=String(value).replace(/\s+/g,' ')
    const scale=Math.min(1,w*.96/Math.max(1,ctx.measureText(str).width))
    return {id,type:'text',x,y,w,h,text:str,size:Math.max(12,Math.floor(size*scale)),bold,align,valign:'middle',wrap:false,color}
  }
  function page(heading,sub,items,extra){
    if(slides.length>=100)throw Error('预计超过 100 页，请减少指标或缩短时间范围。')
    const n=slides.length+1
    const sourceLabel=source?'数据来源　'+source:''
    const links=notes.map(s=>s.match(/^(\d{4}) 年 (https:\/\/\S+)$/)).filter(m=>m&&sourceLink(m[2])).slice(0,5)
    const layers=[
      box('mark',64,38,9,21,accent),
      text('topic',title,87,29,920,38,19,ink,true),
      text('number',String(n).padStart(2,'0'),1070,30,145,36,18,mute,false,'right'),
      box('rule',64,82,1152,2,ink),
      text('heading',heading,62,102,1154,68,46,ink,true),
      text('subtitle',sub,65,179,1150,32,20,mute),
      ...items,
      box('footer',64,636,1152,1.5,line)
    ]
    if(sourceLabel){
      const sourceUrl=source.match(/https:\/\/[^\s，。]+/)?.[0]
      const foot=text('source',sourceLabel,65,651,1138-links.length*72,35,16,mute)
      if(sourceLink(sourceUrl))foot.href=sourceUrl
      layers.push(foot)
    }
    links.forEach((link,i)=>{
      const label=text('link-'+i,link[1]+' ↗',1216-(links.length-i)*72,651,68,35,15,accent,true,'right')
      label.href=link[2]
      layers.push(label)
    })
    slides.push({type:'canvas',title:heading,bg:paper,master:false,transition:'fade',
      notes:[heading,sub,extra,sourceLabel,...notes].filter(Boolean).join('\n'),layers})
  }
  const span=ids=>ids.length>1?labels[ids[0]]+' — '+labels[ids.at(-1)]:labels[ids[0]]
  const hasGap=(items,ids)=>items.some(s=>ids.some(i=>s.values[i]===null))
  const gapNote='— 表示缺失值，图中留空'
  if(output!=='table')for(const section of comparisons)for(const [unit,group] of groups){
    const valid=group.filter(s=>section.ids.some(i=>s.values[i]!==null))
    for(const items of slice(valid.length?valid:group,3)){
      const type=chartType==='auto'?(time&&labels.length>1?'line':'horizontal'):chartType
      const count=type==='horizontal'?Math.min(10,Math.floor(12/items.length)):time==='月'||time==='日'?9:12
      for(const ids of slice(section.ids,count)){
        const last=ids.at(-1),hasData=items.some(s=>ids.some(i=>s.values[i]!==null))
        const side=!!time&&hasData
        const names=items.map(s=>s.name)
        const heading=[section.name,names.join(items.length===2?'与':'、')].filter(Boolean).join(' · ')
        const sub=[section.division,time?span(ids):'共 '+ids.length+' 个类别',unit?'单位　'+unit:'',hasGap(items,ids)?gapNote:''].filter(Boolean).join(' · ')
        const layers=[]
        if(side){
          layers.push(text('as-of',labels[last],65,232,285,36,22,mute,true),box('divider',381,239,1,359,line))
          const height=312/items.length
          items.forEach((s,i)=>{
            const y=277+i*height,color=colors[i]
            layers.push(box('key-'+i,66,y+10,12,12,color),
              text('name-'+i,s.name,87,y,276,31,19,ink),
              text('value-'+i,format(s,last),63,y+31,299,Math.min(108,height-31),items.length>2?48:64,color,true))
          })
        }
        if(hasData){
          layers.push({id:'chart',type:'chart',name:heading,chartType:type,
            x:side?416:64,y:232,w:side?800:1152,h:368,axis:true,gridColor:line,ink,palette:colors,
            legend:!side&&items.length>1,labels:!side&&ids.length*items.length<=14,
            series:names,data:ids.map(i=>[labels[i],...items.map(s=>s.values[i])]),
            percent:unit==='%',decimals:Math.max(...items.map(s=>s.decimals)),
            size:type==='horizontal'?Math.min(19,Math.floor(182/(ids.length*items.length))):ids.length>8?16:19})
        }else layers.push(text('missing','此区间没有可用数据',64,300,1152,180,32,mute,false,'center'))
        page(heading,sub,layers,items.map(s=>s.name+'　'+ids.map(i=>labels[i]+' '+format(s,i)).join('，')).join('\n'))
      }
    }
  }
  if(output!=='chart')for(const section of sections)for(const items of slice(series,time?8:4)){
    for(const ids of slice(section.ids,time?6:8)){
      const label=s=>s.name+(s.unit?'（'+s.unit+'）':'')
      const rows=time?[['指标',...ids.map(i=>labels[i])],...items.map(s=>[label(s),...ids.map(i=>format(s,i))])]:
        [[info.category,...items.map(label)],...ids.map(i=>[labels[i],...items.map(s=>format(s,i))])]
      const widths=[Math.min(436,Math.max(318,Math.max(...rows.map(r=>r[0].length))*23+46))]
      const columns=rows[0].length-1
      widths.push(...Array(columns).fill((1152-widths[0])/columns))
      let size=22
      for(const [i,row] of rows.entries()){
        useFont(ctx,{font,size:22,bold:i===0})
        row.forEach((s,j)=>{size=Math.min(size,Math.floor((widths[j]-30)*22/Math.max(1,ctx.measureText(s).width)))})
      }
      const sub=[time?span(ids):'分类数据',items.length+' 项指标',hasGap(items,ids)?'— 表示缺失值':''].filter(Boolean).join('      ·      ')
      const h=Math.min(372,rows.length*72)
      page([section.name,'数据明细'].filter(Boolean).join(' · '),sub,[{type:'table',id:'table',name:'数据明细',x:64,y:238,w:1152,h,
        size:Math.max(12,size),rows,colWidths:widths,colAlign:['left',...Array(columns).fill('right')],padding:14,
        accent:ink,color:ink,stripe:'#E8F0EE',paper,headerColor:'#FFFFFF'}],rows.map(r=>r.join('　')).join('\n'))
    }
  }
  for(const slide of slides)slide.layers.find(l=>l.id==='number').text+='   /   '+String(slides.length).padStart(2,'0')
  return {name:title,slides}
}
