// All geometry in this design study is generated locally.
const designStudy=(()=>{
  function text(id,text,x,y,w,size,color='#F5F6FF',bold=false,options={}){
    return {type:'text',id,text,x,y,w,h:Math.ceil(size*1.4),size,color,bold,...options}
  }
  const background={type:'rect',id:'light',name:'蓝紫环境光',x:0,y:0,w:1280,h:720,
    gradient:{type:'radial',cx:.82,cy:.52,colors:['#262563','#101335','#080A1A']}}
  function weaving(){
    const children=[]
    for(let i=0;i<78;i++){
      const u=i/77
      const color='#'+[102+120*u,231-120*u,255].map(v=>Math.round(v).toString(16).padStart(2,'0')).join('')
      const d=[
        'M',100*u,345+68*Math.cos(u*Math.PI),
        'C',145+87*u,351+359*u,345-98*u,85+590*u,425+95*u,119+428*u,
        'S',651+220*u,88+278*u,725+115*u,292+186*u,
        'C',762+44*u,475+151*u,515+110*u,746-13*u,430-154*u,525-365*u,
        'S',154-85*u,282-273*u,100*u,345+68*Math.cos(u*Math.PI),'Z'
      ].join(' ')
      children.push({type:'path',id:'filament-'+i,name:'光丝 '+(i+1),d,x:0,y:0,w:900,h:720,viewW:900,viewH:720,
        stroke:{color,width:1.5,opacity:.84},fillOpacity:0})
    }
    return {type:'group',name:'光丝曲面',id:'wave',morph:'spectrum',children,x:450,y:-8,w:870,h:696,viewW:900,viewH:720,bleed:true}
  }
  const w=weaving()
  const end={...w,x:58,y:65,w:730,h:584,rotate:-18}
  const sun={id:'sun',name:'光点',type:'ellipse',x:960,y:88,w:102,h:102,morph:'sun',
    gradient:{type:'radial',cx:.32,cy:.24,colors:['#F9FFFF','#7ACDFF','#7250E8']}}
  const label=(value,color='#B3B5CF')=>text('tag',value,76,66,550,17,color,true,{font:'Arial',spacing:3})
  return {name:'光的轨迹',theme:'blue',slides:[
    {type:'canvas',title:'光的轨迹',bg:'#090C20',notes:'从一条曲线开始。调整它的两个控制点，让每一次移动都留下一条轨迹。',layers:[
      background,w,sun,label('LIGHT STUDIES    /    01'),
      text('title','光的轨迹',69,233,500,92,'#FFFFFF',true,{spacing:2}),
      text('sub','线条、色彩与运动',78,372,500,32,'#C7CCEB',false,{spacing:4}),
      {type:'rect',id:'rule',x:78,y:598,w:64,h:3,gradient:{angle:90,colors:['#80EAFF','#C896FF']}},
      text('foot','生成艺术实验',78,620,370,19,'#B3B9DC')
    ]},
    {type:'canvas',title:'曲线叠加',bg:'#090C20',transition:'morph',duration:1100,notes:'让上一页的曲面移动到左侧。每根线条都可以独立改色、编辑顶点。',layers:[
      background,end,{...sun,x:192,y:90,w:65,h:65},
      text('title','78',810,132,360,148,'#B9A5FF',true,{font:'Arial'}),
      text('how','条曲线，织成一束光。',814,337,445,36,'#F9FAFF',true),
      {...text('detail','每次只挪动一点控制点，\n线条的疏密就有了明暗。',818,438,430,26,'#C8CDE6'),h:112,leading:43,animation:{type:'fade',trigger:'after',duration:550}}
    ]},
    {type:'html',title:'路径',transition:'fade',notes:'同样的起点和终点，控制点决定曲线的走向。',html:[
      '<article style="background:#f4f3ff;padding:65px 76px;color:#171739">',
      '<div style="font:bold 17px Arial;letter-spacing:3px;color:#6552d2">LIGHT STUDIES &nbsp; / &nbsp; 03</div>',
      '<h1 style="margin-top:46px;font-size:56px">一个控制点，<span style="color:#6957d3">两种走向。</span></h1>',
      '<svg width="1128" height="382" viewBox="0 0 1128 382" style="margin-top:46px">',
      '<g stroke="#bdb7e6" stroke-width="2" stroke-dasharray="6 8" fill="none"><path d="M42 326L400 22L1084 326"/><path d="M42 326L792 22L1084 326"/></g>',
      '<path d="M42 326 Q400 22 1084 326" fill="none" stroke="#6451dd" stroke-width="8"/>',
      '<path d="M42 326 Q792 22 1084 326" fill="none" stroke="#29ada1" stroke-width="8"/>',
      '<g fill="#18173a"><circle cx="42" cy="326" r="12"/><circle cx="1084" cy="326" r="12"/></g>',
      '<circle fill="#6451dd" cx="400" cy="22" r="10"/><circle fill="#29ada1" cx="792" cy="22" r="10"/></svg></article>'
    ].join('')},
    {type:'canvas',title:'明暗变化',bg:'#F4F3FF',transition:'fade',notes:'图中数据只用来说明曲线叠加的设计过程。可在 PowerPoint 编辑图表的数据。',layers:[
      label('LIGHT STUDIES    /    04','#6552D2'),
      text('title','线越密，光越亮。',72,132,960,60,'#171739',true),
      text('body','五个绘制阶段的线条数量',76,246,950,26,'#565771'),
      {id:'series',type:'chart',chartType:'bar',name:'线条数量',x:73,y:312,w:1120,h:335,data:[['第一层',6],['第二层',18],['第三层',36],['第四层',54],['第五层',78]],color:'#6351D8',ink:'#171739',size:21}
    ]}
  ]}
})()
