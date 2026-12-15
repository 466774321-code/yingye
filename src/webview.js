const webviewPrompt='请用映页 JSON 制作可操作的演示，只返回合法 JSON。每页使用 1280×720 自由画布，标题、图例等静态元素保留为独立 text 或 path。交互区单独用一个顶层 webview，勿组合、旋转、覆盖导航或链接。示例 '+JSON.stringify({name:'交互演示',slides:[{type:'canvas',advanceOnClick:false,layers:[
  {id:'title',type:'text',x:40,y:20,w:1200,h:70,size:38,text:'点击计数'},
  {id:'demo',type:'webview',name:'计数器',x:40,y:100,w:1200,h:520,html:'<button id="counter">0</button>',css:'button{font-size:48px}',javascript:'const b=document.querySelector("button"); b.onclick=()=>b.textContent=Number(b.textContent)+1'}
]}]})+'。本地网页的 html、css、javascript 是三个独立字符串。所有资源内嵌，不访问网络或父窗口。允许原生 DOM、Canvas、SVG、鼠标触控和键盘。控件必须能操作，结果随输入更新，数值写清单位，合理设置初值和复位操作。如果用户提供允许嵌入的公开 HTTPS 网址，也可用 url 字段替换这三个字段，保留网页名称。不要编造网址，不要把凭据写入文稿。'
function webSource(l){
  return webRuntime.readSource(l)
}
function webItem(l){
  return {...webSource(l),id:l.id,name:layerTitle(l),w:l.w,h:l.h}
}
function webItems(page){
  const opacity=new Map(),items=[]
  for(const {layer:l,parentId,matrix} of nodesOf(page)){
    const alpha=(opacity.get(parentId)??1)*l.opacity
    opacity.set(l.id,alpha)
    if(l.type!=='webview'||!alpha)continue
    const item={...webItem(l),matrix:Array.from(matrix.toFloat64Array()),opacity:alpha,radius:l.radius}
    if(l.reveal!=null&&l.reveal<1){
      const [x,y,w,h]=wipeBounds(l.w,l.h,l.reveal,l.revealFrom)
      item.clip='inset('+[y,l.w-x-w,l.h-y-h,x].map(n=>n+'px').join(' ')+')'
    }
    items.push(item)
  }
  return items
}
const webCovers=new Map()
function webCover(l){
  const k=Math.min(2,1920/Math.max(l.w,l.h))
  const domain=l.url?new URL(l.url).host:''
  const key=JSON.stringify([layerTitle(l),l.w,l.h,domain])
  if(!webCovers.has(key)){
    const c=canvasOf(l.w*k,l.h*k),p=c.getContext('2d')
    const w=c.width,h=c.height,s=Math.min(w/13,h/6)
    p.fillStyle='#122233';p.fillRect(0,0,w,h)
    p.textAlign='center';p.textBaseline='middle'
    p.font='bold '+s+'px sans-serif';p.fillStyle='#F6FAFF'
    p.fillText(layerTitle(l),w/2,h/2-.55*s,.9*w)
    p.font=s*.42+'px sans-serif';p.fillStyle='#91D8DD'
    p.fillText(domain?'在线网页  ·  '+domain:'交互内容请在映页放映或交互 HTML 中查看',w/2,h/2+.9*s,.9*w)
    webCovers.set(key,c.toDataURL())
    if(webCovers.size>16)webCovers.delete(webCovers.keys().next().value)
  }
  return webCovers.get(key)
}
