const launch=(()=>{
  const ink='#131419',paper='#FAFAFA',white='#FFFFFF'
  const source='资料与产品摄影：Apple Newsroom，2020 年 12 月 8 日。https://www.apple.com.cn/newsroom/2020/12/apple-introduces-airpods-max-the-magic-of-airpods-in-a-stunning-over-ear-design/'
  function text(value,x,y,w,size,color=ink,align='left',bold=true,family='Microsoft YaHei'){
    return {type:'text',text:value,x,y,w,h:Math.ceil(size*1.35*value.split('\n').length),size,color,align,bold,font:family}
  }
  const photo=(i,x,y,w,h)=>({type:'image',src:'max'+i,x,y,w,h})
  const model=(x,y,w,h)=>({type:'model3d',x,y,w,h})
  const gradient=(x,y,w,h,angle,...colors)=>({type:'rect',x,y,w,h,gradient:{angle,colors}})
  const page=(title,bg,layers,cue)=>({title,type:'canvas',bg,layers,notes:cue+'\n\n'+source})
  return {name:'AirPods Max 初代发布会',theme:'blue',slides:[
    page('AirPods Max',paper,[
      photo(0,514,38,750,636),
      text('AirPods',70,212,500,102,ink,'left',true,'Arial'),
      text('Max',70,314,420,102,ink,'left',true,'Arial'),
      text('无线包耳式耳机',78,476,430,30,'#61616A','left',false)
    ],'今天介绍的是 2020 年发布的第一代 AirPods Max。'),
    page('头带与耳罩','#101824',[
      gradient(0,0,1280,720,110,'#070B13','#172737','#38566F'),
      model(618,40,590,640),
      text('贴合，从头顶开始',70,192,558,54,white),
      text('网状头带分散重量，\n两侧耳罩能独立转动，\n让耳垫贴合脸部轮廓。',74,314,540,32,'#CAD7E3','left',false)
    ],'在 PowerPoint 编辑视图中选中耳机，拖动中央旋转控件，先展示头带，再转向耳罩内侧。此处为自行制作的外观示意模型。'),
    page('数码旋钮',paper,[
      photo(6,0,0,625,720),
      text('转一转，调音量',664,208,598,62),
      text('按下数码旋钮就能暂停音乐，\n再按一下，接着听。',668,348,570,32,'#56565C','left',false)
    ],'展示右侧耳罩顶部。旋钮还可以控制跳过曲目和接听电话。'),
    page('声学结构','#07080B',[
      photo(9,0,0,1280,720),
      {type:'rect',x:0,y:0,w:1280,h:720,color:'#010308',opacity:.28},
      text('40 毫米动圈式驱动单元',35,32,1210,55,white,'center')
    ],'从左到右看耳罩内部。驱动单元采用双环形钕磁体电机。'),
    page('通透模式','#030407',[
      photo(11,0,0,1280,720),
      {type:'rect',x:0,y:0,w:1280,h:720,color:'#010308',opacity:.25},
      text('听见身边的人',58,233,516,61,white),
      text('轻按噪声控制按钮，切换到通透模式。\n音乐继续，身边的声音也能听见。',62,361,525,26,'#F3F5FA','left',false)
    ],'需要专注时，再按一次按钮，就能切回主动降噪。'),
    page('电池续航',paper,[
      photo(13,530,78,750,564),
      text('最长播放时间',77,170,480,32,'#545964'),
      text('20',60,196,345,202,'#194668','left',true,'Arial'),
      text('小时',315,343,200,50,'#194668'),
      text('同时开启主动降噪和空间音频。\n实际续航因使用情况而异。',78,495,470,25,'#555C66','left',false)
    ],'续航数据来自 Apple 发布时的测试。将耳机放回智能耳机套，可以让耳机进入低功耗状态。'),
    page('五种颜色',paper,[
      text('五种颜色，选你喜欢的',20,70,1240,63,ink,'center'),
      ...[2,1,3,5,4].map((id,i)=>photo(id,20+i*248,201,248,347)),
      ...['深空灰色','银色','天蓝色','绿色','粉色'].map((label,i)=>text(label,20+i*248,580,248,25,'#44454A','center',false))
    ],'这里展示的是初代上市时的五种配色。每张产品照片都可以在 PowerPoint 中单独替换。')
  ]}
})()
