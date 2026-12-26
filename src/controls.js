function editPicture(t){
  action(ed,'替换图片',()=>uploadPhoto(t),'full ghost')
  field(ed,'适应方式','select',t.crop?'manual':t.fit||'cover',v=>{
    if(v==='manual'){
      const img=getImage(sourceOf(t.src,project)).img
      if(!img.naturalWidth)throw Error('图片载入后即可取景')
      t.crop=frameCrop(img.naturalWidth,img.naturalHeight,{w:t.w,h:t.h,x:t.focusX,y:t.focusY})
    }else{delete t.crop;t.fit=v}
  },{values:{cover:'裁剪填充',contain:'完整显示',fill:'拉伸',manual:'精确取景'},rebuild:true})
  const shape=typeof t.mask==='object'&&t.mask?'custom':t.mask||'rect'
  field(ed,'图片形状','select',shape,v=>{
    if(v!=='rect')delete t.radius
    t.mask=v==='custom'?framePath(shape==='ellipse'||shape==='rect'?'arch':shape):v
    if(v!=='rect'&&t.fit==='contain')t.fit='cover'
  },{values:maskNames,rebuild:true})
  if(shape==='custom'){
    field(ed,'蒙版路径 d','textarea',t.mask.d,v=>{
      pictureOutline({...t,mask:{...t.mask,d:v}});t.mask.d=v
    })
    const size=row()
    numeric(size,'路径宽',t.mask,'viewW',t.mask.viewW||t.w,.01)
    numeric(size,'路径高',t.mask,'viewH',t.mask.viewH||t.h,.01)
  }
  if(t.crop){
    const c=t.crop
    const wrap=row(ed,'numbers')
    wrap.onchange=edit
    for(const [k,k2,name] of [['left','right','左'],['right','left','右'],['top','bottom','上'],['bottom','top','下']]){
      field(wrap,'裁'+name+' %','number',+(c[k]*100).toFixed(4),v=>{
        if(v/100+c[k2]>=1)throw Error('请保留可见区域')
        c[k]=v/100
      },{min:0,max:99.9999,step:'any'})
    }
    const img=getImage(sourceOf(t.src,project)).img
    const reset=frameCrop(1,1)
    const a=img.naturalWidth&&frameCrop(img.naturalWidth,img.naturalHeight,{w:t.w,h:t.h})||reset
    const pose={x:c.left+c.right?c.left/(c.left+c.right):.5,y:c.top+c.bottom?c.top/(c.top+c.bottom):.5,
      zoom:clamp((1-a.left-a.right)/(1-c.left-c.right),1,100)}
    function position(key,v){
      pose[key]=v
      const crop=frameCrop(img.naturalWidth,img.naturalHeight,{...pose,w:t.w,h:t.h})
      Object.assign(c,crop)
      for(const [i,n] of ['left','right','top','bottom'].entries())wrap.querySelectorAll('input')[i].value=+(crop[n]*100).toFixed(4)
    }
    for(const [key,label] of [['x','水平取景'],['y','垂直取景'],['zoom','放大取景']]){
      const slider=field(ed,label,'range',pose[key],v=>position(key,v),{min:key==='zoom'?1:0,max:key==='zoom'?Math.max(6,pose.zoom):1,step:.001})
      slider.onchange=edit
    }
    action(ed,'恢复完整原图',()=>mutate(()=>{delete t.crop;t.fit='contain'}),'full ghost')
    help('上下左右分别按原图百分比裁剪。拖动取景滑块可等比平移和缩放。')
  }else if(!t.fit||t.fit==='cover') for(const [k,name] of [['focusX','水平焦点'],['focusY','垂直焦点']]){
    field(ed,name,'range',t[k]??.5,v=>t[k]=v,{min:0,max:1,step:.01})
  }
  const details=node('details',ed)
  node('summary',details,'全景分镜')
  const form=row(details)
  const total=field(form,'镜头数','number',4,null,{min:2,max:30,step:1})
  const direction=field(form,'推移方向','select','rtl',null,{values:{rtl:'从右向左',ltr:'从左向右',down:'自上而下',up:'自下而上',push:'逐渐放大'}})
  const duration=field(details,'切换时长（毫秒）','number',1600,null,{min:100,max:60000,step:50})
  action(details,'在本页后生成分镜',async()=>{
    const count=+total.value,dir=direction.value
    if(!Number.isInteger(count)||count<2||count>30||!duration.checkValidity()||!duration.value)throw Error('请检查镜头数与切换时长')
    const views=Array.from({length:count},(_,i)=>{
      const f=i/(count-1)
      return ({rtl:{x:1-f},ltr:{x:f},up:{y:1-f},down:{y:f},push:{zoom:1+f*1.5}})[dir]
    })
    const slides=await panorama(t,views,{project,duration:+duration.value})
    if(layerRef(t.id)?.l!==t)return
    if(slides[0].layers[0].crop.left===slides.at(-1).layers[0].crop.left&&slides[0].layers[0].crop.top===slides.at(-1).layers[0].crop.top)throw Error('该方向没有可平移的空间，请选择另一方向或逐渐放大')
    remember()
    if(t.src.startsWith('data:')){
      const name=uid()
      project.assets??={}
      project.assets[name]=t.src
      t.src=name
      for(const s of slides)s.layers[0].src=name
    }
    project.slides.splice(current+1,0,...slides)
    go(current+1,true)
  },'full accent')
  help('使用完整原图生成铺满画面的幻灯片，自动设置平滑切换。可一次撤销。',details)
}
const ed=$('editor')
let exporting=false,reviewTicket=0
function heading(title,parent=ed){return node('h3',parent,title)}
function help(message,parent=ed){return node('p',parent,message)}
function addStroke(t){
  node('hr',ed)
  const title=row()
  node('b',title,'描边')
  if(t.type!=='line') action(title,t.stroke?'移除':'添加',()=>mutate(()=>{
    if(t.stroke) delete t.stroke
    else t.stroke={width:2,color:'#6554DC'}
  }))
  if(!t.stroke) return
  const s=t.stroke,r=row()
  if(!s.gradient) field(r,'颜色','color',s.color||'#000000',v=>s.color=v)
  numeric(r,'不透明度',s,'opacity',s.opacity??1,0,1)
  numeric(r,'粗细',s,'width',s.width,0)
  field(ed,'描边填充','select',s.gradient?s.gradient.type||'linear':'solid',v=>{
    if(v==='solid'){s.color=gradientStops(s.gradient)[0].color;delete s.gradient}
    else{s.gradient??={angle:100,colors:[s.color||'#6855DF','#E82C77']};s.gradient.type=v}
  },{values:{solid:'纯色',linear:'线性渐变',radial:'径向渐变'},rebuild:true})
  if(s.gradient) editGradient(s.gradient,'描边')
  selectControl(ed,'线型',s,'dash',{solid:'实线',dash:'虚线',dot:'点线'},'solid')
  if(['rect','ellipse','image','path'].includes(t.type)){
    selectControl(ed,'描边位置',s,'align',{center:'居中',inside:'内侧'},'center')
  }
}
function fills(t){
  const g=t.gradient
  const options={solid:'纯色',linear:'线性渐变',radial:'径向渐变'}
  function setPicture(src){
    t.pictureFill=src;delete t.gradient
    if(t.fillOpacity===0)t.fillOpacity=1
  }
  if(t.pictureFill)options.picture='图片'
  field(ed,t.type==='text'?'文字填充':'填充','select',t.pictureFill?'picture':g?.type||(g?'linear':'solid'),v=>{
    if(v==='picture')return
    delete t.pictureFill
    if(v==='solid'){if(g)t.color=gradientStops(g)[0].color;delete t.gradient}
    else{t.gradient??={angle:115,colors:[t.color||'#675ADC','#4CE0E0']};t.gradient.type=v}
  },{values:options,rebuild:true})
  if(!g&&!t.pictureFill) colorControl(ed,'颜色',t,'color','#202128')
  if(g) editGradient(g)
  const assets=Object.keys(project.assets||{}).filter(key=>validPhoto(key,project))
  if(assets.length){
    field(ed,'项目图片填充','select',assets.includes(t.pictureFill)?t.pictureFill:'',v=>{
      if(v)setPicture(v)
    },{values:Object.fromEntries([['','选择图片…'],...assets.map(key=>[key,key])]),rebuild:true})
  }
  action(ed,t.pictureFill?'更换填充图片':'用本地图片填充',()=>chooseFile('image/png,image/jpeg,image/webp',async file=>{
    const src=await readURL(file)
    if(!validPhoto(src)||!await getImage(src).promise)throw Error('请选择有效的本地图片')
    if(layerRef(t.id)?.l!==t)return
    mutate(()=>{
      project.assets??={}
      let key=Object.keys(project.assets).find(k=>project.assets[k]===src)
      if(!key){
        key=file.name&&!(file.name in project.assets)?file.name:uid()
        project.assets[key]=src
      }
      setPicture(key)
    })
  }),'full ghost')
  if(t.pictureFill&&t.type==='text'){
    help('部分阅读器忽略普通文字的图片填充。可选「拉伸」艺术字，或用外观优先模式局部转图。')
    if(!t.warp&&!vertical(t)&&!t.textPath)action(ed,'转为拉伸艺术字',()=>mutate(()=>t.warp='textPlain'),'full ghost')
  }
}
function editGradient(g,prefix=''){
    if(g.type==='radial'){
      const pos=row()
      numeric(pos,'中心 X',g,'cx',g.cx??.5,0,1);numeric(pos,'中心 Y',g,'cy',g.cy??.5,0,1)
    }else numeric(ed,'渐变角度',g,'angle',g.angle??180)
    const stops=gradientStops(g)
    function storeStops(){g.stops=stops;delete g.colors}
    stops.forEach((stop,i)=>{
      const r=row()
      const color=field(r,'色标 '+(i+1),'color',stop.color,v=>{stop.color=v;storeStops()})
      color.setAttribute('aria-label',prefix+'渐变色 '+(i+1))
      field(r,'位置 %','number',Math.round(stop.at*100),v=>{stop.at=v/100;storeStops()},{min:0,max:100})
      field(r,'不透明 %','number',Math.round((stop.opacity??1)*100),v=>{stop.opacity=v/100;storeStops()},{min:0,max:100})
      if(stops.length>2) action(r,'−',()=>mutate(()=>{stops.splice(i,1);storeStops()})).style.flex='0 0 24px'
    })
    action(ed,'添加色标',()=>mutate(()=>{
      let j=1
      for(let i=1;i<stops.length;i++) if(stops[i].at-stops[i-1].at>stops[j].at-stops[j-1].at) j=i
      stops.splice(j,0,{at:(stops[j].at+stops[j-1].at)/2,color:'#FFFFFF'})
      storeStops()
    }),'full ghost')
}
function editWordArt(t){
  const r=row()
  field(r,'艺术字样式','select','',v=>applyWordArt(t,v==='reset'?'':v),{values:{'':'选择预设',reset:'清除效果',...wordArtNames},rebuild:true})
  field(r,'文字变形','select',t.textPath?'path':t.warp||'',v=>{
    delete t.warp;delete t.textPath
    if(v==='path'){
      const h=t.h,w=t.w
      t.textPath={d:'M '+w*.08+' '+h*.62+' Q '+w*.5+' '+(-h*.25)+' '+w*.92+' '+h*.62}
    }else if(v) t.warp=v
  },{values:{'':'无',...warpNames,path:'沿路径排字'},rebuild:true})
  if(t.textPath){
    const c=t.textPath
    field(ed,'文字路径 d','textarea',c.d,v=>c.d=v)
    const pos=row()
    numeric(pos,'起点比例',c,'start',c.start??0,0,1);numeric(pos,'终点比例',c,'end',c.end??1,0,1)
    selectControl(ed,'排布方式',c,'fit',{distribute:'沿全程分布',natural:'按字宽排布'},'distribute')
    action(ed,c.upright?'顺着曲线旋转':'保持文字直立',()=>mutate(()=>c.upright=!c.upright),'full ghost')
    help('在映页里可整句修改，导出为逐字可编辑的 PowerPoint 组合。')
  }else if(t.warp) help('拖动文字框调整字形。导出时使用 PowerPoint 原生变形，字形可能略有变化。')
  const tools=row(ed,'tools')
  for(const [key,label,value] of [['glow','发光',{color:'#13CAF7',radius:16,opacity:.9}],['reflection','倒影',{distance:2,length:.65,blur:1,opacity:.45}]]){
    action(tools,(t[key]?'移除':'添加')+label,()=>mutate(()=>{
      if(t[key]) delete t[key]
      else t[key]=value
    }),t[key]?'active':'ghost')
  }
  if(t.glow){
    const p=row(),g=t.glow
    field(p,'发光颜色','color',g.color,v=>g.color=v)
    numeric(p,'半径',g,'radius',g.radius,.01)
    numeric(p,'不透明度',g,'opacity',g.opacity??1,0,1)
  }
  if(t.reflection){
    const p=row(ed,'numbers'),r=t.reflection
    numeric(p,'倒影间距',r,'distance',r.distance??0,0)
    numeric(p,'覆盖比例',r,'length',r.length??.6,.01,1)
    numeric(p,'模糊',r,'blur',r.blur??0,0)
    numeric(p,'不透明度',r,'opacity',r.opacity??.5,0,1)
  }
}
function effectsPanel(t){
  node('hr',ed)
  const title=row()
  node('b',title,'外阴影')
  action(title,t.shadow?'移除':'添加',()=>mutate(()=>{
    if(t.shadow) delete t.shadow
    else t.shadow={x:0,y:8,blur:24,opacity:.24,color:'#18182C'}
  }))
  if(t.shadow){
    const r=row(ed,'numbers'),s=t.shadow
    numeric(r,'水平',s,'x',s.x);numeric(r,'垂直',s,'y',s.y)
    numeric(r,'柔化',s,'blur',s.blur,0);numeric(r,'不透明度',s,'opacity',s.opacity??1,0,1)
    colorControl(ed,'阴影颜色',s,'color','#18182C')
  }
  const filters=row(ed,'numbers')
  numeric(filters,'模糊',t,'blur',t.blur||0,0)
  numeric(filters,'背景模糊',t,'backdrop',t.backdrop||0,0)
  selectControl(ed,'混合模式',t,'blend',{normal:'正常',multiply:'正片叠底',screen:'滤色',overlay:'叠加',lighten:'变亮',darken:'变暗',difference:'差值'},'normal')
}
function stackEditor(t){
  const ids=new Set()
  if(t)walk([t],item=>ids.add(item.id))
  const stacks=stacksOnPage(activePage,current).filter(s=>!t||s.ids.some(id=>ids.has(id)))
  if(!stacks.length)return
  const details=node('details',ed)
  node('summary',details,'联动改字 · '+stacks.length+' 组')
  help('一起修改同组重叠的相同文字。每层的颜色和动画会保留。',details)
  for(const s of stacks){
    const at=stacks.some(g=>g!==s&&g.text===s.text)?' · 左上角 ('+Math.round(s.box.x)+', '+Math.round(s.box.y)+')':''
    const label=s.text.slice(0,28)+' · '+s.ids.length+' 层'+at
    if(!s.editable){help(label+' 含锁定、母版或混排文字，请逐层处理。',details);continue}
    const fieldBox=field(details,label,'text',s.text,null)
    fieldBox.setAttribute('aria-label','联动改字 '+s.text+at)
    const button=action(details,'替换这 '+s.ids.length+' 层',()=>{
      if(fieldBox.value===s.text)return
      const index=current
      const live=textStacks(project,index).find(g=>g.ids.includes(s.ids[0]))
      if(live?.text!==s.text||JSON.stringify(live.ids)!==JSON.stringify(s.ids))throw Error('图层已变化，请重新选择')
      const next=replaceStack(project,index,s.ids[0],fieldBox.value)
      loadProject(next,index)
      if(t&&layerRef(t.id))choose(t.id)
      notify('已同时修改 '+s.ids.length+' 层文字，可撤销。')
    },'full ghost')
    button.title=s.ids.join('、')
  }
}
function editText(t){
  stackEditor(t)
  if(dataBinding(slideNow(),t.id)){
    field(ed,'联动文字','textarea',t.text,null).readOnly=true
  }else if(t.runs){
    field(ed,'富文本片段','textarea',JSON.stringify(t.runs,null,2),v=>{
      try{
        const r=JSON.parse(v)
        if(Array.isArray(r)&&r.every(i=>typeof i?.text==='string')){t.runs=r;t.text=r.map(i=>i.text).join('')}
      }catch{}
    },{rows:6})
    action(ed,'转为统一样式',()=>mutate(()=>{t.text=t.runs.map(i=>i.text).join('');delete t.runs}),'full ghost')
  }else{
    const value=field(ed,'文字','textarea',t.text,v=>t.text=v)
    action(ed,'为选中文字设置强调色',()=>{
      const a=value.selectionStart,b=value.selectionEnd
      if(a===b) return notify('请先在文字框中选中一段文字')
      mutate(()=>{t.runs=[{text:t.text.slice(0,a)},{text:t.text.slice(a,b),color:'#7056E9',bold:true},{text:t.text.slice(b)}].filter(r=>r.text)})
    },'full ghost')
  }
  const r=row()
  const family=field(r,'字体','text',t.font||font,v=>t.font=v||font,{list:'families'})
  family.parentElement.style.flex='2'
  numeric(r,'字号',t,'size',t.size||32,1,2000)
  const tools=row(ed,'tools')
  for(const [key,name] of [['bold','粗体'],['italic','斜体'],['underline','下划线']]){
    action(tools,name,()=>mutate(()=>t[key]=!t[key]),t[key]?'active':'ghost')
  }
  const typ=row()
  numeric(typ,'行距',t,'leading',t.leading||(t.size||32)*1.32,1)
  numeric(typ,'字距',t,'spacing',t.spacing||0,-100)
  const al=row()
  selectControl(al,'水平',t,'align',{left:'左对齐',center:'居中',right:'右对齐'},t.writingMode==='vertical-rl'?'right':'left')
  selectControl(al,'垂直',t,'valign',{top:'顶部',middle:'居中',bottom:'底部'},'top')
  field(ed,'排版方向','select',t.writingMode||'horizontal-tb',v=>{
    t.writingMode=v
    if(vertical(t)){
      delete t.warp;delete t.textPath
      if(t.align!=='center')t.align=v==='vertical-rl'?'right':'left'
    }
  },{values:{'horizontal-tb':'横排','vertical-rl':'竖排 · 从右向左','vertical-lr':'竖排 · 从左向右'},rebuild:true})
  if(!vertical(t)) editWordArt(t)
  else help('换行可另起一列，行距控制列间距。导出使用原生东亚竖排，左起列会反序写入。')
  fills(t)
  field(ed,'填充不透明度 %','number',Math.round((t.fillOpacity??1)*100),v=>t.fillOpacity=v/100,{min:0,max:100})
}
function editData(t){
  const chart=t.type==='chart',view=byId(activePage.layers,t.id)||t
  const bound=dataBinding(slideNow(),t.id)
  if(chart&&!bound){
    field(ed,'图表类型','select',t.chartType||'bar',v=>{
      const data=t.data.map(([x,...y])=>[v==='scatter'&&String(x).trim()?Number(x):String(x),...y])
      if(v==='scatter'&&data.some(d=>!Number.isFinite(d[0])))throw Error('切换为散点图前，请将数据第一列改为数字')
      validateChart({...view,chartType:v,data})
      t.data=data;t.chartType=v
    },{values:{bar:'柱状图',horizontal:'横向条形图',line:'折线图',pie:'饼图',scatter:'散点图'},rebuild:true})
  }else if(!chart) selectControl(ed,'表格样式',t,'tableStyle',{banded:'隔行底色',threeLine:'学术三线表'},'banded',true)
  const dataset=chart&&t.series?[['类别',...t.series],...t.data]:chart?t.data:t.rows
  const input=field(ed,'数据 · 逗号或制表符分隔','textarea',dataText(dataset),null,{rows:5})
  const status=help(chart?'可粘贴电子表格。首列写类别，可选首行写系列名。折线图和条形图可用 — 表示缺数。':'首行为表头。粘贴包含逗号的单元格时请加双引号。')
  if(t.chartType==='scatter')status.textContent='第一列填写 X 坐标，后面每列填写一组 Y 值。首行可写系列名。'
  const normal=status.textContent,key=uid()
  let redraw=false
  function update(value){
    const parsed=parseData(value,{chart,gaps:chart&&!['scatter','pie'].includes(t.chartType)})
    if(chart){
      const next={...t,series:undefined,...parsed}
      if(t.scatterLines)next.scatterLines=t.scatterLines.filter(i=>i<parsed.data[0].length-1)
      validateChart(next)
      if(t.scatterLines)t.scatterLines=next.scatterLines
      if(t.data[0].length!==parsed.data[0].length||t.data.length!==parsed.data.length||JSON.stringify(t.series)!==JSON.stringify(parsed.series)||parsed.percent&&!t.percent)redraw=true
      if(!parsed.series)delete t.series
    }else{
      if(t.rows[0].length!==parsed.rows[0].length){
        delete t.colWidths;delete t.colAlign;redraw=true
      }
      if(t.rows.length!==parsed.rows.length){delete t.rowHeights;redraw=true}
    }
    Object.assign(t,parsed)
  }
  input.oninput=()=>{
    try{
      remember(key)
      update(input.value)
      status.className=''
      status.textContent=normal
      draw()
    }catch(e){status.className='warning';status.textContent=e.message+'，保留上一次有效数据。'}
  }
  input.onchange=()=>{if(redraw&&status.className!=='warning')edit()}
  if(bound){input.readOnly=true;status.textContent='数据和单位由绑定同步。'}
  else action(ed,'从 CSV 或 TSV 读取',()=>chooseFile('.csv,.tsv,.txt',async f=>{
    const source=await f.text()
    if(layerRef(t.id)?.l!==t)return
    remember();update(source);refresh(true)
  }),'full ghost')
  const style=row(ed,'numbers')
  numeric(style,'字号',t,'size',t.size||22,1)
  field(style,'字体','text',view.font||font,v=>{if(validFont(v))t.font=v})
  if(chart){
    function toggle(parent,name,k,initial,rebuild=false){
      field(parent,name,'select',String(initial),v=>t[k]=v==='true',{values:{true:'显示',false:'隐藏'},rebuild})
    }
    const labels=row(ed,'numbers')
    toggle(labels,'数值标签','labels',showValues(t))
    toggle(labels,'图例','legend',showLegend(t),true)
    if(showLegend(t))selectControl(ed,'图例位置',t,'legendPosition',{top:'上方',bottom:'下方'},'bottom')
    const format=row(ed,'numbers')
    field(format,'数字格式','select',t.percent?'percent':'value',v=>t.percent=v==='percent',{values:{value:'数值',percent:'百分比'}})
    const values={'':'自动',...Object.fromEntries(Array.from({length:7},(_,i)=>[i,i+' 位']))}
    field(format,'小数精度','select',t.decimals??'',v=>{if(v==='')delete t.decimals;else t.decimals=+v},{values})
    if(bound)for(const el of format.querySelectorAll('select'))el.disabled=true
    if(t.chartType!=='pie'){
      toggle(ed,'数轴与网格线','axis',showAxis(t),true)
      if(showAxis(t)||t.min!=null||t.max!=null||t.step!=null){
        const range=row(ed,'numbers')
        const axes=t.chartType==='scatter'?[['xMin','横轴下限'],['xMax','横轴上限'],['xStep','横轴间距'],['min','纵轴下限'],['max','纵轴上限'],['step','纵轴间距']]:
          [['min','下限'],['max','上限'],['step','刻度间距']]
        for(const [k,name] of axes){
          const input=field(range,name,'number',t[k],null,{step:'any',placeholder:'自动'})
          input.onchange=()=>{
            const copy={...t}
            if(input.value==='')delete copy[k]
            else copy[k]=input.valueAsNumber
            try{
              validateChart(copy)
              remember()
              if(copy[k]==null)delete t[k]
              else t[k]=copy[k]
              draw()
            }catch(e){input.value=t[k]??'';notify(e)}
          }
        }
        action(range,'自动范围',()=>mutate(()=>{for(const [k] of axes)delete t[k]}))
        colorControl(ed,'网格线',t,'gridColor','#DBE0E8')
      }
    }
    if(t.chartType==='scatter'){
      help('第一列是横坐标，各数值列共享横坐标。可分别显示散点或连线。')
      numeric(ed,'点直径',t,'pointSize',t.pointSize??8,3,96)
      for(const [i,name] of chartSeries(t).entries()){
        field(ed,name,'select',t.scatterLines?.includes(i)?'line':'points',v=>{
          const ids=new Set(t.scatterLines||[])
          if(v==='line')ids.add(i)
          else ids.delete(i)
          t.scatterLines=[...ids]
        },{values:{points:'散点',line:'连线'}}).setAttribute('aria-label','连线方式 '+name)
      }
    }
    colorControl(ed,'图表文字',t,'ink','#242638')
    const colors=t.chartType==='pie'?t.data.map(r=>r[0]):chartSeries(t)
    for(const [j,name] of colors.entries()){
      const value=palette(view,j)||'#6052DB'
      const box=row(ed,'mini')
      node('span',box,name)
      const c=field(box,'','color',value,v=>{
        t.palette=colors.map((_,i)=>i===j?v:palette(t,i))
      })
      c.setAttribute('aria-label','系列颜色 '+(j+1))
    }
  }else{
    const plain=t.tableStyle==='threeLine'
    colorControl(ed,plain?'表线颜色':'标题底色',t,'accent',plain?view.color:'#5447CC')
    colorControl(ed,'标题文字',t,'headerColor',plain?view.color:'#FFFFFF')
    colorControl(ed,'正文颜色',t,'color','#202128')
    colorControl(ed,'表格底色',t,'paper','#FFFFFF')
    if(!plain)colorControl(ed,'隔行底色',t,'stripe','#F3F4F8')
    if(plain)numeric(ed,'主线宽度',t,'ruleWidth',t.ruleWidth||Math.max(1.5,t.size*.095),.01)
    numeric(ed,'左右内边距',t,'padding',t.padding??12,0)
    const n=t.rows[0].length
    const weight=field(ed,'各列宽度比例','text',(t.colWidths||Array(n).fill(1)).map(v=>+v.toFixed(3)).join(', '),null)
    weight.onchange=()=>{
      const nums=weight.value.trim().split(/[\s,，]+/).map(Number)
      if(nums.length!==n||!nums.every(positive)){notify('需填写 '+n+' 个正数');return}
      remember();t.colWidths=nums;draw()
    }
    const columns=row(ed,'numbers')
    for(let j=0;j<n;j++)field(columns,'第 '+(j+1)+' 列','select',t.colAlign?.[j]||'left',v=>{
      t.colAlign??=Array(n).fill('left')
      t.colAlign[j]=v
    },{values:{left:'左对齐',center:'居中',right:'右对齐'}})
    if(t.rowHeights)action(ed,'均分行高',()=>mutate(()=>delete t.rowHeights),'full ghost')
  }
}
function editClip(t){
  const layer=byId(activePage.layers,t.id)||t
  const w=layer.viewW||layer.w,h=layer.viewH||layer.h,round=Math.min(24,w/4,h/4)
  const key=!t.clip?'none':t.clipRadii?t.clipRadii.every(([x,y])=>x===w/2&&y===h/2)?'ellipse':'custom':
    t.radius?'rounded':'rect'
  field(ed,'组合裁剪','select',key,v=>{
    t.clip=v!=='none'
    if(v==='custom'||v==='ellipse')t.clipRadii=Array.from({length:4},()=>v==='ellipse'?[w/2,h/2]:[round,round])
    else delete t.clipRadii
    if(v==='rounded')t.radius=round
    else delete t.radius
  },{values:{none:'不裁剪',rect:'矩形',rounded:'圆角矩形',ellipse:'椭圆',custom:'分别设置四角'},rebuild:true}).id='groupClip'
  if(key==='rounded')numeric(ed,'裁剪圆角',t,'radius',t.radius,0)
  if(key==='custom'){
    const grid=row(ed,'numbers')
    for(const [i,label] of ['左上','右上','右下','左下'].entries()){
      const pair=t.clipRadii[i]
      numeric(grid,label+' 横向',pair,0,pair[0],0)
      numeric(grid,label+' 纵向',pair,1,pair[1],0)
    }
  }
}
function editFlow(t){
  const layer=byId(activePage.layers,t.id),f=layer?.flow||t.flow
  function set(patch){
    const raw=typeof t.flow==='object'&&t.flow?t.flow:f
    t.flow={...raw,...patch}
  }
  field(ed,'组合排版','select',f?.direction??'none',v=>{
    if(v==='none')return freezeFlow(t,byId(activePage.layers,t.id))
    if(!f){
      if(t.viewW===t.w)delete t.viewW
      if(t.viewH===t.h)delete t.viewH
    }
    set({direction:v})
  },{values:{none:'自由定位',column:'纵向自动排列',row:'横向自动排列'},rebuild:true}).id='groupFlow'
  if(!f)return
  const grid=row(ed,'numbers')
  for(const [key,label] of [['gap','间距'],['padding','内边距']]){
    const max=key==='gap'?20000:Math.max(0,Math.min(layer?.viewW||t.w,layer?.viewH||t.h)/2-.01)
    field(grid,label,'number',f[key]??flowDefaults[key],v=>set({[key]:v}),{min:0,max,step:'any'}).id='flow-'+key
  }
  field(grid,'排列方式','select',f.justify??'start',v=>set({justify:v}),{values:flowJustify}).id='flow-justify'
  field(grid,'交叉对齐','select',f.align??'start',v=>set({align:v}),{values:flowAlign,rebuild:true}).id='flow-align'
  if(f.direction!=='row'||f.align!=='stretch')field(ed,'横排文字高度','select',f.autoHeight===false?'fixed':'auto',
    v=>set({autoHeight:v==='auto'}),{values:{auto:'按行数调整',fixed:'保留原高度'}}).id='flow-height'
  help('按图层顺序排列。切回自由定位会固定当前布局。'+(t.viewW||t.viewH?'显式内部尺寸会随组合一起缩放。':''))
  const status=node('div',ed)
  status.id='flowStatus'
  status.dataset.group=t.id
  updateFlowStatus()
}
function updateFlowStatus(){
  const status=$('flowStatus')
  if(status){
    const g=byId(activePage.layers,status.dataset.group)
    status.replaceChildren()
    if(g?.flowMetrics){
      const {minW,minH,extraW,extraH}=g.flowMetrics,issue=flowOverflow(g)
      help(issue?.message||'内容所需尺寸约 '+Math.ceil(minW)+' × '+Math.ceil(minH)+' px',status)
      const ref=layerRef(g.id)
      if(issue&&ref&&!ref.l.locked&&!flowOwner(ref))action(status,'扩展组合以容纳内容',()=>mutate(()=>{
        const t=ref.l
        for(const [side,view,extra] of [['w','viewW',extraW],['h','viewH',extraH]])if(extra>.01){
          const basis=g[view]||g[side],size=Math.ceil(basis+extra)
          t[side]=size*g[side]/basis
          if(g[view])t[view]=size
        }
      }),'full ghost').id='flowFit'
    }
  }
  const derived=ed.querySelectorAll('[data-flow-value]')
  if(derived.length){
    const l=byId(activePage.layers,chosen[0])
    if(l)for(const input of derived)input.value=Math.round(l[input.dataset.flowValue]*100)/100
  }
}
function layerDimension(pos,t,name,k,owner,layer){
  const derived=owner&&flowAxes(owner.flow,layer||t)[k]
  const size=k==='w'||k==='h'
  const input=numeric(pos,name,t,k,layer?.[k]??t[k]??0,size ? .01 : undefined)
  if(derived){
    input.disabled=true
    input.dataset.flowValue=k
    input.title='由组合自动排版控制'
  }else if(t.type==='group'&&size&&!layer?.flow){
    const initial=t[k],change=input.oninput
    input.oninput=event=>{t[k==='w'?'viewW':'viewH']??=initial;change(event)}
  }
}
function editLayer(t){
  const refs=selectedRefs()
  const multiple=refs.length>1,owner=flowOwner(refs[0])
  heading(multiple?'已选 '+refs.length+' 个对象':typeNames[t.type]||'对象')
  const tools=row(ed,'tools')
  if(owner)action(tools,'上层组合',()=>choose(owner.id))
  else if(multiple) action(tools,'组合',groupSelection)
  else if(t.type==='group') action(tools,'拆组',ungroupSelection)
  else action(tools,t.locked?'解锁':'锁定',()=>mutate(()=>t.locked=!t.locked))
  action(tools,'复制',duplicateLayers)
  action(tools,'删除',removeLayers)
  if(owner)help('位置由上层组合控制，可按排列方向的方向键调整顺序。')
  if(multiple){
    if(owner)return
    const align=row(ed,'tools')
    for(const [name,key] of [['左对齐','left'],['水平居中','center'],['右对齐','right'],['顶对齐','top'],['垂直居中','middle'],['底对齐','bottom']]) action(align,name,()=>alignSelection(key))
    if(refs.length>=3){
      const spread=row()
      action(spread,'横向等距',()=>alignSelection('spreadX'))
      action(spread,'纵向等距',()=>alignSelection('spreadY'))
    }
    if(refs.some(r=>r.l.locked))help('锁定对象保持原位。对齐以锁定对象为准，分布时按锁定对象分段。')
    return
  }
  showDataBinding(t)
  if(t.locked){
    help('已锁定。可在图层面板解锁对象。')
    return
  }
  const layer=byId(activePage.layers,t.id)
  if(t.type==='use'){
    help('组件 '+t.component+' · '+t.id)
    const pos=row(ed,'numbers')
    for(const [k,label] of [['x','X'],['y','Y'],['w','宽度'],['h','高度']]){
      layerDimension(pos,t,label,k,owner,layer)
    }
    editLocalDesign(t)
    action(ed,'编辑共享设计',editDesignDefaults,'full ghost')
    action(ed,'展开为独立组合',()=>mutate(()=>{
      const compiled=byId(activePage.layers,t.id)
      Object.assign(t,editable(compiled))
      walk([t],l=>{delete l.component;delete l.style;delete l.overrides})
    }),'full ghost')
    return
  }
  const pos=row(ed,'numbers')
  for(const [k,name] of [['x','X'],['y','Y'],['w','宽度'],['h','高度']]){
    layerDimension(pos,t,name,k,owner,layer)
  }
  numeric(pos,'旋转 °',t,'rotate',t.rotate||0)
  field(pos,'不透明度 %','number',Math.round((t.opacity??1)*100),v=>t.opacity=v/100,{min:0,max:100})
  const row2=row()
  action(row2,owner?'排到下一项':'向前一层',()=>shiftLayer(1))
  action(row2,owner?'排到上一项':'向后一层',()=>shiftLayer(-1))
  node('hr',ed)
  if(t.type==='text') editText(t)
  if(t.type==='image') editPicture(t)
  if(t.type==='webview'){
    action(ed,'编辑网页与封面',()=>editWebview(t),'full accent')
    action(ed,'从本页放映',()=>present(current),'full ghost')
    field(ed,'替代文字','textarea',t.alt||'',v=>t.alt=v)
    help((t.url?'双击修改网址。放映时点“载入网页”联网访问。':'双击编辑代码。放映时点“启动交互”。')+'普通 PPTX、PDF 和阅览版仅显示封面。')
  }
  if(t.type==='media'){
    field(ed,'媒体播放','select',t.autoplay?'auto':'click',v=>t.autoplay=v==='auto',{values:{click:'单击播放',auto:'切页后自动播放'},rebuild:true})
    numeric(ed,'媒体音量',t,'volume',t.volume??.8,0,1)
    if(t.autoplay) numeric(ed,'起播延迟（毫秒）',t,'mediaDelay',t.mediaDelay??0,0,3600000)
    if(t.src.startsWith('data:audio')){
      action(ed,'从声音生成波形',async()=>{
        const {layer,duration}=await waveform(t.src)
        addLayer(layer)
        notify('音频长 '+duration+' 毫秒，波形可在画布中单独编辑。')
      },'full ghost')
    }
    help('单击播放的媒体在时间轴中显示封面。自动播放的媒体可以随视频导出。')
  }
  if(t.type==='model3d'){
    action(ed,'调整 3D 姿态',()=>adjustPose(t),'full accent')
    const bake=t.model?.bake
    if(!bake||bake.original)action(ed,bake?'调整烘焙与恢复原材质':'自动烘焙光照',()=>editBake(t),'full ghost')
    if(bake){
      help(bakeLights[bake.lighting]+' · '+bake.size+' px · 已固定 '+Math.round(bake.strength*100)+'% 光照')
      if(!bake.original)help('此文件只有烘焙结果。要更换烘焙布光，请打开原映页工程或替换原始 GLB。')
      action(ed,'保存烘焙后的 GLB',()=>saveBakedModel(t.model,t.name),'full ghost')
    }
    selectControl(ed,'PowerPoint 首帧',t,'officePreview',{native:'由 PowerPoint 渲染',poster:'使用预览图'},officePreview(t))
    help('选原生渲染可减少第一次转动时的反光变化。两种方式都保留兼容预览图。')
    action(ed,'替换 GLB 模型',()=>uploadModel(t),'full ghost')
    if(!refs[0].parent)action(ed,'复制本页并旋转 90°',()=>nextPose(t),'full ghost')
    help('映页放映时可拖动模型。相邻页中同一模型使用相同平滑切换名称，可以在两种姿态之间转动。')
  }
  if(t.type==='group'){
    editFlow(t)
    editClip(t)
    stackEditor(t)
    help('组合内有 '+t.children.length+' 个对象，可在图层中选择子对象。')
    action(ed,'查看图层',()=>{panel='layers';edit()},'full ghost')
  }
  if(t.type==='chart'||t.type==='table')editData(t)
  if(t.type==='formula'){
    field(ed,'公式','textarea',t.formula,v=>t.formula=v)
    help('支持上下标、分式和根式，例如 x^2、\\frac{a}{b}、\\sqrt{x}。')
    numeric(ed,'字号',t,'size',t.size||42,1)
    colorControl(ed,'颜色',t,'color','#202128')
  }
  if(t.type==='path') field(ed,'SVG 路径 d','textarea',t.d,v=>t.d=v)
  if(['rect','ellipse','path'].includes(t.type)){
    fills(t)
    field(ed,'填充不透明度 %','number',Math.round((t.fillOpacity??1)*100),v=>t.fillOpacity=v/100,{min:0,max:100})
  }
  if(['rect','image'].includes(t.type)) numeric(ed,'圆角',t,'radius',t.radius||0,0)
  if(t.type==='line'){
    const list=Object.fromEntries([['','手动'],...refs[0].list.filter(l=>l!==t).map(l=>[l.id,layerTitle(l)])])
    selectControl(ed,'起点',t,'from',list,'')
    selectControl(ed,'终点',t,'to',list,'')
    action(ed,t.arrow===false?'添加箭头':'移除箭头',()=>mutate(()=>t.arrow=t.arrow===false))
  }
  if(['line','rect','ellipse','path','text','image'].includes(t.type)) addStroke(t)
  if(!['table','chart','model3d','media','webview'].includes(t.type)) effectsPanel(t)
  if(t.type!=='media'&&t.type!=='webview'){
    if(t.type!=='model3d'){
      const compiled=byId(activePage.layers,t.id)
      const values={'':'跟随全稿',native:'保留可编辑对象'}
      if(!compiled||!preserveChildren(compiled))values.image='只把该对象转为图片'
      field(ed,'此对象的 PPTX 导出方式','select',t.exportAs||'',v=>{
        if(v)t.exportAs=v
        else delete t.exportAs
      },{values,rebuild:true})
      if(t.exportAs==='image')help('工程内仍可编辑。PPTX 中将以单张图片显示，保留对象自身的跳转和动画。')
      if(t.exportAs==='native')help('优先保留原生对象，遇到透视、模糊背景等效果可能需要近似处理。')
    }
    const values=Object.fromEntries([['','无'],...project.slides.map((s,i)=>[s.id,(i+1)+' · '+(s.title||'幻灯片')])])
    field(ed,'放映时跳转到','select',t.jump||'',v=>{
      if(v){t.jump=v;delete t.href}
      else delete t.jump
    },{values,rebuild:true})
    const origin=node('details',ed)
    node('summary',origin,t.href?'资料链接 · '+new URL(t.href).hostname:'资料链接')
    const link=field(origin,'HTTPS 网址','url',t.href||'',null,{placeholder:'https://…'})
    const bar=row(origin,'tools')
    action(bar,'应用链接',()=>{
      const url=sourceLink(link.value.trim())
      if(!url)throw Error('请输入完整的 HTTPS 网址')
      mutate(()=>{delete t.jump;t.href=url})
    })
    if(t.href)action(bar,'移除链接',()=>mutate(()=>delete t.href))
    help('放映时点按对象才会打开外部网页。应用后替换已有的页内跳转。',origin)
  }
  field(ed,'对象名称','text',t.name||'',v=>t.name=v)
  if(!refs[0].parent&&!t.from&&!t.to&&t.type!=='use'&&!bindingsFor(slideNow(),[t]).length&&!usedInInteraction(slideNow(),[t])){
    action(ed,'移到共享母版',()=>mutate(()=>{
      const [shared]=newLayers([t])
      project.master??=[]
      project.master.push(shared)
      refs[0].list.splice(refs[0].list.indexOf(t),1)
      slideNow().master=true
      chosen=[]
    },true),'full ghost')
  }
  help('对象 ID  '+t.id)
}
function editPage(s){
  heading('页面设置')
  if(s.type==='canvas')stackEditor()
  if(project.master?.length){
    help('共享母版有 '+project.master.length+' 个对象，默认在每页底层显示。')
    const actions=row()
    action(actions,s.master===false?'显示母版':'隐藏母版',()=>mutate(()=>s.master=s.master===false))
    action(actions,'编辑母版',()=>editMaster())
    if(s.master!==false)editLocalDesign()
  }
  if(project.components||project.design?.styles||project.design?.tokens)action(ed,'编辑共享设计',editDesignDefaults,'full ghost')
  if(s.type==='canvas'){
    colorControl(ed,'画布背景',s,'bg','#FFFFFF')
    field(ed,'页面名称','text',s.title,v=>s.title=v,{placeholder:'未命名页面'})
    const layers=row()
    action(layers,'查看 '+s.layers.length+' 个图层',()=>{panel='layers';edit()})
    node('hr',ed)
    heading('页面对象')
    for(const t of s.layers.slice().reverse().slice(0,7)){
      const r=row(ed,'layer')
      const b=action(r,'',()=>choose(t.id),'')
      b.append(icon(iconFor(t)))
      node('span',b,layerTitle(t))
    }
    if(s.layers.length>7) action(ed,'全部图层',()=>{panel='layers';edit()},'full ghost')
    if(!s.layers.length) help('选择上方工具添加内容，或打开 AI 设计导入 HTML 和 JSON。')
    node('hr',ed)
    help('单击选择，双击修改文字。按住 Shift 多选，按住 Alt 选择组内对象。')
    return
  }
  if(s.type==='html'){
    field(ed,'网页源码','textarea',s.html,v=>s.html=v,{class:'code'})
    help('编辑源码会实时排版。转为自由画布后可逐层修改，撤销可恢复源码。')
  }else{
    field(ed,'全局主题','select',project.theme||'pine',v=>project.theme=v,{values:Object.fromEntries(Object.entries(styles).map(([key,r])=>[key,r[0]])),all:true})
    const values=Object.fromEntries(Object.entries(kinds).filter(([k])=>!['html','canvas'].includes(k)))
    field(ed,'版式','select',s.type||'auto',v=>{
      if(v==='chart'&&s.image||s.data&&!['chart','auto'].includes(v)){
        if(!confirm('更改版式会移除不兼容的配图或数据，继续吗？')) return
      }
      s.type=v
      if(v==='chart'){delete s.image;s.data??=[['类别一',10],['类别二',20]]}
      else if(v!=='auto') delete s.data
    },{values,rebuild:true})
    field(ed,'标题','text',s.title,v=>s.title=v)
    field(ed,'正文或副标题','textarea',s.body,v=>s.body=v,{rows:4})
    if(typeOf(s,current)==='chart'){
      field(ed,'数据 · 每行填写类别和数值','textarea',s.data?.map(d=>d.join(', ')).join('\n'),v=>{
        s.data=v.split('\n').map(d=>{const a=d.split(/[,，]/);return [a[0].trim(),a.length===2&&a[1].trim()?Number(a[1]):NaN]})
      },{rows:5})
    }else{
      const r=row()
      action(r,s.image?'替换图片':'上传图片',()=>chooseFile('image/png,image/jpeg,image/webp',async f=>{
        const data=await readURL(f)
        if(!validPhoto(data)||!await getImage(data).promise) throw Error('图片无效')
        mutate(()=>s.image=data)
      }))
      if(s.image) action(r,'移除图片',()=>mutate(()=>delete s.image))
    }
  }
  action(ed,'转为自由画布',()=>{const page=asCanvas(s);mutate(()=>project.slides[current]=page)},'full ghost')
}
function iconFor(t){return ({path:'vector',chart:'chart',group:'grid',media:'play',model3d:'cube',formula:'math',webview:'code'})[t.type]||t.type}
function layersPanel(s){
  heading('图层')
  if(s.type!=='canvas'){
    help('当前页面由源码或自动排版生成。切换为自由画布即可编辑单个对象。')
    action(ed,'转为自由画布',()=>{const page=asCanvas(s);mutate(()=>project.slides[current]=page)},'full ghost')
    return
  }
  const tools=row(ed,'tools')
  action(tools,'上移',()=>shiftLayer(1))
  action(tools,'下移',()=>shiftLayer(-1))
  action(tools,chosen.length>1?'组合':'属性',()=>{if(chosen.length>1) groupSelection();panel='design';edit()})
  let n=0
  function add(list,depth){
    for(const t of list.slice().reverse()){
      n++
      const r=row(ed,'layer'+(chosen.includes(t.id)?' active':''))
      r.style.paddingLeft=Math.min(depth*10,42)+'px'
      const b=action(r,'',evt=>choose(t.id,evt.shiftKey),'')
      b.append(icon(iconFor(t)))
      node('span',b,layerTitle(t))
      b.title=layerTitle(t)+' · '+t.id
      for(const [k,title,on,off] of [['hidden','显示图层','hide','eye'],['locked','锁定图层','lock','unlock']]){
        const btn=action(r,'',()=>mutate(()=>t[k]=!t[k]),'')
        btn.append(icon(t[k]?on:off))
        btn.setAttribute('aria-label',title);btn.title=title;btn.style.flex='none'
      }
      if(t.children) add(t.children,depth+1)
    }
  }
  add(s.layers,0)
  if(!n) help('此页还没有对象')
}
function motionTransformFields(parent,a,main=false){
  if(a.type==='scale') numeric(parent,'缩放倍数',a,'factor',a.factor??1.3,.01,100)
  if(a.type==='spin') numeric(parent,'旋转角度 °',a,'degrees',a.degrees??360,-3600,3600)
  if(a.type==='move'){
    const options={line:'直线',curve:'弧线',custom:'自定义 SVG 路径'}
    const route=a.path?(/^M0 0 Q/.test(a.path)?'curve':'custom'):'line'
    field(parent,'路径形状','select',route,v=>{
      if(v==='line') delete a.path
      if(v==='curve') a.path='M0 0 Q140 -200 300 0'
      if(v==='custom') a.path='M0 0 C110 -180 210 180 360 0'
    },{values:options,rebuild:true})
    if(a.path){
      field(parent,'相对路径（像素）','textarea',a.path,v=>a.path=v)
      help(main?'以图形中心为原点。绿色起点、橙色终点均可拖动。例 M-200 0 L0 0 从左侧移入原位。':'路径描述相对位移。用 M0 0 从当前中心出发。',parent)
    }else{
      const xy=row(parent,'numbers')
      numeric(xy,'水平位移',a,'dx',a.dx??120)
      numeric(xy,'垂直位移',a,'dy',a.dy??0)
      if(main)help('可拖动画布的绿色起点和橙色终点。',parent)
    }
  }
  if(a.type==='move')action(parent,'交换路径起点与终点',()=>mutate(()=>{
    const commands=trajectory(a).commands
    const parts=[['M',...commands.at(-1).slice(-2)]]
    for(let j=commands.length-1;j>0;j--){
      const c=commands[j]
      parts.push([c[0],...(c[0]==='C'?[c[3],c[4],c[1],c[2]]:[]),...commands[j-1].slice(-2)])
    }
    a.path=parts.map(c=>c.join(' ')).join(' ')
  }),'full ghost')
}
function motionLoopFields(parent,a){
  if(repeatable(a.type)){
    const loop=row(parent,'numbers')
    field(loop,'播放次数','number',a.repeat??1,v=>{if(Number.isInteger(v))a.repeat=v},{min:1,max:1000,step:1})
    field(loop,'行程','select',a.autoReverse?'reverse':'one',v=>a.autoReverse=v==='reverse',{values:{one:'单程',reverse:'往返'}})
    help('持续时间为单程耗时。往返一次需要两段时间，下一项会等所有循环结束。',parent)
  }
}
function interactionPanel(s){
  const wrap=node('details',ed)
  wrap.open=!!s.interactions?.length
  node('summary',wrap,'单击对象触发 · '+(s.interactions?.length||0)+' 组')
  if(s.type!=='canvas'){
    help('转为自由画布后可编辑对象触发器。',wrap)
    return
  }
  const labels=new Map()
  walk(s.layers,l=>{
    if(l.id&&!l.hidden&&!['media','model3d','webview'].includes(l.type)){
      const title=layerTitle(l).slice(0,22)
      labels.set(l.id,title+' · '+l.id.slice(-8))
    }
  })
  const name=id=>labels.get(id)||id
  for(const [i,act] of (s.interactions||[]).entries()){
    const block=node('div',wrap)
    node('strong',block,'点击 '+name(act.on.sourceId))
    for(const [j,effect] of act.effects.entries()){
      const item=row(block,'tools')
      const b=action(item,name(effect.targetId),()=>choose(effect.targetId))
      b.title='选中目标'
      action(item,'移除',()=>mutate(()=>{
        act.effects.splice(j,1)
        if(!act.effects.length)s.interactions.splice(i,1)
        if(!s.interactions.length)delete s.interactions
      }))
      field(block,'触发效果','select',effect.type,v=>{
        effect.type=v
        const keys=clickEffectKeys(v)
        for(const k of Object.keys(effect))if(!keys.includes(k))delete effect[k]
      },{values:objectEffectNames,rebuild:true})
      const times=row(block,'numbers')
      numeric(times,'延时（毫秒）',effect,'delay',effect.delay||0,0,3600000)
      if(!['appear','hide'].includes(effect.type))numeric(times,'时长（毫秒）',effect,'duration',effect.duration||500,1,3600000)
      if(['wipe','wipeOut'].includes(effect.type))selectControl(block,'方向',effect,'direction',directionNames,directionOf(effect))
      motionTransformFields(block,effect)
      if(!['appear','hide'].includes(effect.type))selectControl(block,'速度曲线',effect,'easing',easingLabels,'linear')
      motionLoopFields(block,effect)
    }
    node('hr',block)
  }
  if(labels.size<2){help('本页至少需要两个可见对象。',wrap);return}
  const values=Object.fromEntries(labels)
  const src=field(wrap,'点击哪个对象','select',labels.has(chosen[0])?chosen[0]:labels.keys().next().value,null,{values})
  const dest=field(wrap,'改变哪个对象','select',chosen[1]||[...labels.keys()].find(k=>k!==src.value),null,{values})
  src.onchange=()=>{if(src.value===dest.value)dest.value=[...labels.keys()].find(k=>k!==src.value)}
  const effect=field(wrap,'新增效果','select','appear',null,{values:objectEffectNames})
  action(wrap,'添加单击触发',()=>{
    const actions=copyTree(s.interactions||[])
    let owner=actions.find(a=>a.on.sourceId===src.value)
    if(!owner){
      owner={id:uid(),on:{event:'click',sourceId:src.value},mode:'once',effects:[]}
      actions.push(owner)
    }
    owner.effects.push({targetId:dest.value,type:effect.value})
    const errors=interactionErrors(activePage,actions,project.mode)
    if(errors.length)throw Error(errors[0])
    mutate(()=>{s.interactions=actions;s.advanceOnClick??=false})
  },'full accent')
  help('编辑时显示全部对象。放映时每组只触发一次。可给同一按钮添加多个目标。PPTX 触发器为实验功能，交付前请用桌面版 PowerPoint 试放。',wrap)
}
function motionPanel(s){
  heading('页面切换')
  selectControl(ed,'切换方式',s,'transition',{none:'无',fade:'淡化',morph:'平滑 Morph',push:'推进',wipe:'擦除'},'none',true)
  if(s.transition&&s.transition!=='none'){
    numeric(ed,'持续时间（毫秒）',s,'duration',s.duration||700,1,3600000)
    if(['wipe','push'].includes(s.transition))selectControl(ed,'切换方向',s,'direction',directionNames,directionOf(s))
  }
  field(ed,'换页方式','select',s.advance!=null?'auto':'manual',v=>{
    if(v==='auto') s.advance=1500
    else delete s.advance
  },{values:{manual:'手动',auto:'自动换页'},rebuild:true})
  field(ed,'单击页面空白处','select',s.advanceOnClick===false?'stay':'next',v=>{
    if(v==='stay')s.advanceOnClick=false
    else delete s.advanceOnClick
  },{values:{next:'换页',stay:'停留本页'}})
  if(s.advance!=null){
    numeric(ed,'动效结束后等待（毫秒）',s,'advance',s.advance,0,3600000)
    if(timeline(activePage).steps) help('本页含单击触发项。自动放映可选“与上一项同时”或“上一项之后”。')
  }
  action(ed,'应用到全部页面',()=>mutate(()=>project.slides.forEach(item=>{item.transition=s.transition;item.duration=s.duration;item.advance=s.advance;item.direction=s.direction;item.advanceOnClick=s.advanceOnClick})),'full ghost')
  node('hr',ed)
  interactionPanel(s)
  if(s.type==='canvas')action(ed,'交互分页 · 互斥与重置',openStateDesk,'full ghost').id='stateOpen'
  const t=selectedRefs()[0]?.l
  heading('对象动效')
  if(t){
    help(layerTitle(t))
    const effects=layerEffects(t),index=effectIndex(t),a=effects[index]
    if(effects.length>1){
      const box=node('label',ed,'当前效果')
      const select=node('select',box)
      effects.forEach((e,i)=>select.add(new Option((i+1)+'　'+motionLabels[e.type],i)))
      select.value=index
      select.onchange=()=>{motionFocus={id:t.id,index:Number(select.value)};edit();markSelection()}
    }
    field(ed,'动画效果','select',a?.type||'none',v=>{
      editMotionDraft(s,t.id,index,({layer,effects})=>{
        if(v==='none')effects.splice(index,1)
        else{
          const next={duration:a?.duration??500,trigger:a?.trigger||'click',type:v}
          for(const k of ['delay','order','key','relativeTo','at','easing'])if(a?.[k]!==undefined)next[k]=a[k]
          effects[index]=next
        }
        storeEffects(layer,effects)
      })
    },{values:{none:a?'移除此效果':'无',...motionLabels},rebuild:true})
    if(a){
      motionTransformFields(ed,a,true)
      if(['wipe','wipeOut'].includes(a.type))selectControl(ed,'擦除方向',a,'direction',directionNames,directionOf(a))
      motionClockControls(s,t,index,a)
      if(!['hide','appear'].includes(a.type)) selectControl(ed,'速度曲线',a,'easing',easingLabels,'linear')
      motionLoopFields(ed,a)
      action(ed,'追加动画',()=>mutate(()=>{
        const list=motionList(s.layers)
        list.forEach((obj,i)=>obj.effect.order=i)
        effects.push({type:'fadeOut',trigger:'after',duration:500,order:list.length})
        storeEffects(t,effects)
        motionFocus={id:t.id,index:effects.length-1}
      }),'full ghost')
    }
    field(ed,'平滑匹配名称','text',t.morph,v=>t.morph=v,{placeholder:'例如 product'})
    help('相邻两页的同类对象使用相同名称，后页选择平滑切换。每页内的名称须唯一。')
  }else help('选择画布对象设置动效和跨页匹配。')
  const plan=timeline(activePage)
  if(plan.ordered.length){
    node('hr',ed);heading('播放顺序')
    help('前移和后移只改变动画次序。时间以各次单击或页面开始为起点。')
    const list=s.layers?motionList(s.layers):[]
    plan.ordered.forEach(({layer:l,index,step,start,effect},i)=>{
      const r=row(ed,'motionStep')
      const item=list.find(v=>v.layer.id===l.id&&v.index===index)
      const selected=t?.id===l.id&&index===effectIndex(t)
      const b=action(r,(i+1)+'　'+layerTitle(l),()=>{
        if(!item) return notify('请转成自由画布后修改动效')
        motionFocus={id:l.id,index}
        choose(l.id)
      },selected?'active':'ghost')
      const label=(step?'单击 '+step:'自动')+' · '+motionLabels[effect.type]+' · '+start+'–'+(start+effectDuration(effect))+' ms'+(effect.relativeTo?' · 参照 '+effect.relativeTo:'')
      node('small',b,label)
      b.title=layerTitle(l)+' '+label
      if(!item) return
      const pos=list.indexOf(item)
      for(const v of [-1,1]){
        const title=(v===-1?'前移':'后移')+'动画 '+(i+1)
        const btn=action(r,'',()=>mutate(()=>{
          editMotionDraft(s,l.id,index,({list})=>{
            const other=list[pos+v]
            list[pos+v]=list[pos];list[pos]=other
            list.forEach((obj,i)=>obj.effect.order=i)
          })
          motionFocus={id:l.id,index}
        }))
        btn.append(icon(v===-1?'up':'down'));btn.disabled=!list[pos+v]
        btn.title=title;btn.setAttribute('aria-label',title)
      }
    })
  }
  node('hr',ed)
  action(ed,'从本页预览',()=>present(current),'full accent')
  action(ed,'查看动效时间轴',()=>startTakeEditor(current),'full ghost')
}
function trialPanel(parent,index,report,ticket){
  if(!report.suggestions.length)return
  const trial=trialsFromReport(project,index,report)
  const stale=()=>index!==current||ticket!==reviewTicket
  const chooseCandidate=pick=>{
    if(stale())return
    loadProject(applyPatches(project,[pick]),index)
    choose(pick.id)
  }
  if(report.suggestions.length>=trial.variants.length||report.tieCount>=trial.variants.length)help('本次仅对照排名靠前的 '+(trial.variants.length-1)+' 个候选。可下载定位数据查看前 12 个候选。',parent)
  if(report.tieCount>1)help('有 '+report.tieCount+' 个候选的差异得分相同，外框打分无法区分。建议先导出对照稿。',parent).className='warning'
  help('试用时只转一层，其余对象保持原样。转图后该层在 PowerPoint 中不能再改字，可在工程内撤销。',parent)
  for(const v of trial.variants.slice(1)){
    const button=action(parent,'试用 '+v.name,()=>chooseCandidate(v.patch),'full ghost')
    button.title=v.id
  }
  const n=trial.variants.length
  help('第 1 页保留原样，后续各页依次只转一个候选对象。备注标明对应的图层。',parent)
  action(parent,'导出 '+n+' 页候选对照稿',async e=>{
    const button=e.currentTarget
    button.disabled=true
    try{save(await exportDeck(trial.project),trial.project.name+'.pptx')}
    finally{button.disabled=false}
  },'full accent')
  const status=node('div',parent)
  action(parent,'导入对照稿的 '+n+' 张整页截图',()=>{
    const picker=document.createElement('input')
    picker.type='file';picker.multiple=true;picker.accept='image/png,image/jpeg'
    picker.onchange=safely(async()=>{
      if(!picker.files.length||stale())return
      if(picker.files.length!==n)throw Error('请一次选择全部 '+n+' 张截图，文件名中应包含页码')
      const files=[...picker.files].sort((a,b)=>a.name.localeCompare(b.name,'zh-CN',{numeric:true}))
      status.replaceChildren()
      const sortKey=files.map(f=>f.name).join('、')
      help('按文件名排序。请确认与对照稿页序一致。',status)
      help(sortKey,status)
      const result=await compareTrials(trial,await Promise.all(files.map(readURL)))
      if(stale())return
      for(const v of result.results)help('第 '+v.page+' 页　'+v.mae.toFixed(4)+'　'+v.name,status)
      if(result.best.patch){
        const v=result.best
        help('第 '+v.page+' 页平均误差最低，比原稿低 '+(-v.delta).toFixed(4)+'。请先核对实际观感。',status)
        action(status,'采用第 '+v.page+' 页设置',()=>chooseCandidate(v.patch),'full accent')
      }else help('原稿误差最低，建议保留原来的编辑方式。',status)
      action(status,'保存对照结果',()=>save(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}),trial.project.name+'.json'),'full ghost')
    })
    picker.click()
  },'full ghost')
}
function deliveryPanel(){
  const area=node('details',ed)
  node('summary',area,'按交付格式检查')
  const select=field(area,'目标格式','select','pptx',null,{values:deliveryNames})
  select.id='deliveryTarget'
  const state=field(area,'PDF 与静态阅览画面','select',project.staticState||'all',v=>{
    project.staticState=v
    render()
  },{values:{all:'全部图层',initial:'初始状态',final:'全部动效完成'}})
  const report=node('div',area)
  report.id='deliveryReport'
  const render=()=>{
    state.parentNode.hidden=!['pdf','viewer'].includes(select.value)
    report.replaceChildren()
    try{
      const data=planExport(project,{target:select.value})
      const {summary:s,diagnostics:list}=data
      const errors=list.filter(d=>d.severity==='error')
      const title=errors.length?'未满足 '+errors.length+' 项要求':'可导出'
      help(title+' · '+s.objects+' 个对象，'+s.editableText+' / '+s.text+' 段文字可整段编辑。',report)
      if(data.requirements.total)help('本格式检查 '+data.requirements.active+' / '+data.requirements.total+' 项对象要求。',report)
      if(s.webviews)help('网页 '+s.webviews+' 个，'+s.posters+' 个仅显示封面，'+s.online+' 个需联网。',report)
      if(s.clicks)help('单击触发源 '+s.clicks+' 个。PowerPoint 放映需要另行实测。',report)
      const rows=[...errors,...list.filter(d=>d.severity!=='error')]
      for(const d of rows.slice(0,6)){
        const label=(d.index!=null?'第 '+(d.index+1)+' 页 ':'')+(d.objectId?d.objectId+' · ':'')
        const note=help(label+d.message,report)
        if(d.severity!=='info')note.className='warning'
      }
      if(list.length>6)help('其余 '+(list.length-6)+' 条见 JSON 报告。',report)
      if(['pptx','officeBundle'].includes(select.value)&&data.canExport){
        const target=select.value
        const audit=action(report,'检查导出与二次回读',async()=>{
          const source=copyTree(project)
          audit.disabled=true;audit.textContent='正在检查…'
          try{
            const result=await auditRoundTrip(source,null,{target})
            if(!report.isConnected||select.value!==target)return
            const errors=result.issues.filter(v=>v.severity==='error')
            const total=result.cycles[0]?.summary
            const message=result.ok?'两轮回读完成，匹配 '+total.matched+' 个对象。':'发现 '+errors.length+' 项不一致。'
            const info=node('div',report)
            help(message+'此检查仅在映页内运行，需另行核对桌面放映。',info)
            for(const d of [...errors,...result.issues.filter(v=>v.severity!=='error')].slice(0,5)){
              help((d.index!=null?'第 '+(d.index+1)+' 页 ':'')+(d.objectId?d.objectId+' · ':'')+d.message,info).className='warning'
            }
            action(info,'保存往返报告 JSON',()=>save(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}),source.name+'.roundtrip.json'),'full ghost')
            audit.remove()
          }finally{audit.disabled=false;audit.textContent='检查导出与二次回读'}
        },'full ghost')
        audit.id='auditRoundTrip'
      }
      action(report,'保存交付检查 JSON',()=>{
        const plan=planExport(project,{target:select.value})
        save(new Blob([JSON.stringify(plan,null,2)],{type:'application/json'}),project.name+'.'+select.value+'.plan.json')
      },'full ghost')
    }catch(e){help(e.message,report).className='warning'}
  }
  select.onchange=render
  area.ontoggle=()=>{if(area.open)render()}
  area.open=!!project.delivery
}
async function reviewPanel(ticket){
  heading('导出检查')
  const scenes=new Map()
  const errors=inspect(project,(page,i)=>scenes.set(i,page))
  const result=getEditability(project,project.mode,scenes)
  const area=node('div',ed)
  node('div',area,Math.round(result.ratio*100)+'%').className='stat'
  help('全稿 '+result.total+' 个可见对象中，'+result.native+' 个原生导出，'+result.approx+' 个近似还原，'+result.raster+' 个局部转图。',area)
  if(result.text.total)help('文字层中可整段编辑 '+result.text.editable+' / '+result.text.total+'。',area)
  help('图片和模型按原生图片、模型计数。组合按内部对象计数。',area)
  field(ed,'导出方式','select',result.mode,v=>project.mode=v,{values:{balanced:'智能平衡',edit:'编辑优先',visual:'视觉优先'},rebuild:true})
  if(!errors.length)layoutPanel(ticket)
  deliveryPanel()
  if(project.fonts?.length){
    help('自定义字体保存在工程内。开启嵌入前请确认可随文件共享。未嵌入时，播放电脑需要安装该字体。')
    for(const f of project.fonts){
      const info=fontDetails(fontBytes(f.data))
      const eligible=info?.eligible&&info.family===f.name
      const label=eligible?(f.embed?'已嵌入 · 点击关闭':'嵌入 PPTX'):'仅引用字体名'
      const b=action(ed,f.name+' · '+label,()=>mutate(()=>f.embed=!f.embed),'full ghost')
      b.disabled=!eligible&&!f.embed
    }
  }
  const fontList=node('details',ed)
  const summary=node('summary',fontList,'检查所用字体…')
  fontReport(project,errors.length?undefined:scenes).then(report=>{
    if(ticket!==reviewTicket)return
    const missing=report.filter(f=>f.source==='unavailable')
    summary.textContent='所用字体 '+report.length+(missing.length?' · 本机未找到 '+missing.length+' 种':'')
    fontList.open=!!missing.length
    for(const f of report){
      const where=f.pages.map(n=>n+1).join('、')
      const source=f.fallback?'预览替代候选 '+f.fallback:f.source==='project'?'工程字体':'本机可用'
      help(f.name+' · '+source+'（第 '+where+' 页）',fontList)
    }
    if(missing.length)help('PPTX 仍保留指定字体名。请核对播放设备的字体，或载入允许使用的对应字体文件。',fontList)
  }).catch(()=>{summary.textContent='此浏览器无法检测本机字体'})
  action(ed,'复制全稿检查结果',copyReview,'full ghost')
  const differences=node('div',ed)
  action(ed,'与实际放映截图比较',()=>chooseFile('image/png,image/jpeg',async f=>{
    const index=current
    const {diff,...report}=await compareExport(project,index,await readURL(f))
    if(ticket!==reviewTicket||current!==index)return
    differences.replaceChildren()
    const file='第'+(index+1)+'页差异'
    const preview=node('img',differences)
    preview.src=diff;preview.alt='放映画面与映页渲染的差异';preview.style.width='100%'
    help('平均绝对误差 '+report.mae.toFixed(2)+' / 255，变化像素占 '+(report.changedRatio*100).toFixed(2)+'%。',differences)
    const tools=row(differences,'tools')
    action(tools,'保存差异图',async()=>save(await (await fetch(diff)).blob(),file+'.png'))
    action(tools,'保存定位数据',()=>save(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),file+'.json'))
    trialPanel(differences,index,report,ticket)
    if(!report.objects.length)return
    help('下列对象外框覆盖了较多差异。重叠时请结合画面判断原因，点击可定位。',differences)
    for(const t of report.objects.slice(0,6)){
      const button=action(differences,t.name+'　'+(t.changedRatio*100).toFixed(1)+'%',()=>{
        panel='design';choose(t.id);ed.scrollTop=0
      },'full ghost')
      button.disabled=t.locked||!layerRef(t.id)
      button.title=t.id
    }
  }),'full ghost')
  node('hr',ed);heading('本页诊断')
  const hints=node('div',ed)
  if(errors.length){
    for(const error of errors) help(error,hints).className='warning'
    return
  }
  const scene=scenes.get(current),nodes=nodesOf(scene)
  scenes.clear()
  const stacks=stacksOnPage(scene,current,nodes)
  if(stacks.length){
    help('检测到 '+stacks.length+' 组叠字。重复文字可能是刻意设计的轮廓或阴影，请结合完整画面检查。',hints)
    if(slideNow().type==='canvas')stackEditor()
  }
  const entries=result.pages[current].objects.filter(l=>l.reason)
  const issues=[...new Set([...scene.warnings,...overflowProblems(nodes).map(i=>i.message),...overlapProblems(nodes).map(i=>i.message)])]
  for(const t of entries) issues.push(t.name+' · '+t.reason+'，'+(t.kind==='approx'?'将近似还原':'将局部转图'))
  const images=await readyImages(scene.layers)
  if(ticket!==reviewTicket)return
  const contrasts=contrastProblems(scene,images)
  issues.push(...contrasts.map(i=>i.message))
  if(!issues.length) help('未发现溢出、明显文字重叠或低对比度。',hints)
  for(const warning of issues) help(warning,hints).className='warning'
  node('hr',ed);heading('导出对象')
  for(const obj of result.pages[current].objects){
    const name=({native:'原生',approx:'近似',raster:'转图'})[obj.kind]
    const b=action(ed,name+'　'+obj.name,()=>{panel='design';choose(obj.id)},'full ghost')
    b.disabled=slideNow().type!=='canvas'
  }
}
function edit(){
  reviewTicket++
  const s=slideNow()
  ed.replaceChildren()
  for(const tab of document.querySelectorAll('[data-tab]')){
    const active=tab.dataset.tab===panel
    tab.setAttribute('role','tab');tab.setAttribute('aria-selected',active)
    tab.classList.toggle('active',active)
  }
  if(panel==='motion') return motionPanel(s)
  if(panel==='layers') return layersPanel(s)
  if(panel==='review') return reviewPanel(reviewTicket).catch(notify)
  const first=selectedRefs()[0]
  if(first) editLayer(first.l)
  else editPage(s)
}
// The UI mutates the selected slide in place. Recheck it on every edit and
// invalidate all cached diagnostics on shared edits or a changed page order.
// Exports always validate their own snapshot independently.
let slideChecks=null
function checkForWebContent(){
  return project.slides.some((s,i)=>{
    const cached=slideChecks?.pages[i]
    if(slideChecks?.owner===project&&cached?.source===s)return cached.hasWeb
    return webItems(layout(s,i,project)).length>0
  })
}
function draw(all=false){
  const slides=project.slides
  const changed=all||slideChecks?.owner!==project||slideChecks.mode!==project.mode||slideChecks.theme!==project.theme||
    slideChecks.pages.length!==slides.length||slides.some((s,i)=>slideChecks.pages[i]?.id!==s.id)
  if(changed)slideChecks={owner:project,mode:project.mode,theme:project.theme,pages:[]}
  let firstIssue=''
  try{firstIssue=inspectHeader(project)[0]||''}catch(e){firstIssue=e.message}
  const checkedIds=new Set()
  $('count').textContent=slides.length
  $('page').textContent=(current+1)+' / '+slides.length
  $('prev').disabled=$('up').disabled=current===0
  $('next').disabled=$('down').disabled=current===slides.length-1
  $('delete').disabled=slides.length===1
  $('undo').disabled=!historyBack.length;$('redo').disabled=!historyNext.length
  const thumbs=$('thumbs')
  if(thumbs.children.length!==slides.length||all){
    thumbs.replaceChildren()
    slides.forEach((s,i)=>{
      const btn=action(thumbs,'',()=>go(i),'')
      node('span',btn,String(i+1).padStart(2,'0'))
      const frame=canvasOf(300,169)
      btn.append(frame)
    })
    all=true
  }
  slides.forEach((s,i)=>{
    const btn=thumbs.children[i]
    btn.classList.toggle('active',i===current)
    const title=s.title||'第 '+(i+1)+' 页'
    if(btn.title!==title){btn.title=title;btn.setAttribute('aria-label',title)}
    const cached=slideChecks.pages[i]
    if(i!==current&&!all&&cached?.source===s){
      if(s.id)checkedIds.add(s.id)
      firstIssue||=cached.issue
      return
    }
    let page,issue
    try{issue=inspectSlide(project,s,i,checkedIds,scene=>{page=scene})[0]||''}
    catch(e){issue=e.message}
    page??=layout(s,i,project)
    let hasWeb=false
    walk(page.layers,l=>{if(l.type==='webview')hasWeb=true})
    if(hasWeb)hasWeb=webItems(page).length>0
    slideChecks.pages[i]={source:s,id:s.id,issue,hasWeb}
    firstIssue||=issue
    drawOn(btn.lastElementChild,page)
    if(i!==current) return
    activePage=page
    drawOn($('surface'),page)
    $('kind').textContent=kinds[s.type||typeOf(s,i)]+'　/　16 ∶ 9'
    markSelection()
  })
  updateFlowStatus()
  const msg=firstIssue||activePage.warnings[0]||''
  $('msg').textContent=msg;$('msg').title=msg
  $('download').disabled=!!firstIssue||exporting
  for(const b of document.querySelectorAll('[data-export]')) b.classList.toggle('active',b.dataset.export===(project.mode||'balanced'))
}
function refresh(all=false){
  $('name').value=project.name
  $('notes').value=slideNow().notes||''
  const fonts=$('families')||node('datalist',document.body)
  fonts.id='families';fonts.replaceChildren()
  for(const f of [font,'Arial','Georgia','Aptos','Noto Sans CJK SC','PingFang SC',...project.fonts?.map(f=>f.name)||[]]) fonts.append(new Option(f,f))
  draw(all);edit()
}
function editMaster(){
  ed.replaceChildren()
  heading('共享母版')
  help('修改适用于使用母版的所有页面。含动画、媒体或图表时会复制到各页。')
  const input=node('textarea',ed)
  input.className='code'
  input.value=JSON.stringify(project.master,null,2)
  const actions=row()
  action(actions,'取消',edit)
  action(actions,'应用',()=>{
    const master=JSON.parse(input.value)
    if(!Array.isArray(master)) throw Error('请输入图层数组')
    ensureValid({...project,master})
    mutate(()=>project.master=master,true)
  },'accent')
}
