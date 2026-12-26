const webPrompt='以网页设计师的方式创作中文演示。只返回 HTML 片段，每页一个 1280×720 的 article，可用内联 style 或共用 style 标签、类名、CSS 变量、flex、grid 和 absolute，默认 border-box、零边距。支持标题、段落、span 富文本、混合字重和颜色、行距、字距、圆角、边框、阴影、多色标 linear-gradient 和 radial-gradient、旋转缩放、透明度、z-index、内联 SVG（path、g、rect、circle、polygon、text、同一 SVG 内的 symbol 和 use 等）。原生表格可用 table、tr、th、td，data-table-style="threeLine" 为三线表。table 设置 data-chart="bar|line|horizontal|pie|scatter" 可直接生成图表，首行系列名、首列类别，data-axis、data-percent、data-decimals 可设置数轴、百分比和小数位。为重要元素写 data-id 和 data-name，data-group 可保留组合。需要转成自由画布后随文字重排的单行或单列 flex 容器加 data-flow，留出足够高度，用 gap 设置间距，子项各自保留为一个对象。可用 data-export-as="native" 保留可编辑对象，只有明确需要局部转图时才用 data-export-as="image"。用 data-enter="fade|rise|left|zoom|appear|wipe|move|spin" 设置动效，data-path="M0 0 C50 0 80 -50 120 -50" 为相对位移，data-degrees 为旋转角度，data-duration 和 data-delay 用毫秒。文字可用 -webkit-text-stroke、background-clip:text、data-picture-fill="项目图片名" 配合 background-clip:text、data-word-art="chrome|neon|spectrum|mirror"、data-warp="textWave1" 或 data-text-path，article 的 data-advance 为自动翻页前停留毫秒数，data-trigger="click|after|with"，article 可设置 data-transition="fade|morph|push|wipe"，推进、擦除转场和擦除动效支持 data-direction="up|down|left|right"，相邻页同一对象用相同且页内唯一的 data-morph，data-notes 写讲稿。article 用 data-slide 指定唯一页 ID，可点击的图文用 data-jump 跳转至目标页 ID，或用 data-href 关联 HTTPS 资料页。img 指定宽高，src 可选项目图片名、内嵌 PNG/JPEG。支持本机字体、writing-mode:vertical-rl，支持四角独立圆角和各边单独描边。图片与纯图形支持 clip-path 的 polygon、path、inset、circle、ellipse。只用内嵌资源，不使用脚本、外部样式表、远程素材、伪元素。模糊与透视效果可能局部转图，核心信息保留为文字。每页围绕一个要点，注意全套演示的节奏。'
let webCache=new WeakMap()
const safeCSS=/^(?:display|position|top|left|bottom|right|inset|box-sizing|overflow(?:-[xy])?|(?:min-|max-)?(?:width|height)|(?:margin|padding|grid|flex|justify|align|place|gap|row-gap|column-gap|background|border|font|text|object|transform|perspective)(?:-[a-z-]+)?|color|fill(?:-opacity)?|stroke(?:-width|-opacity|-linecap|-linejoin|-dasharray)?|stop-color|stop-opacity|clip-path|writing-mode|line-height|word-break|overflow-wrap|white-space(?:-collapse)?|letter-spacing|vertical-align|opacity|z-index|-webkit-text-(?:stroke(?:-color|-width)?|fill-color)|box-shadow|filter|backdrop-filter|mix-blend-mode|aspect-ratio|table-layout|order)$/
function parseArticles(source){
  const template=document.createElement('template')
  template.innerHTML=source
  const sheets=Array.from(template.content.children).filter(el=>el.tagName==='STYLE').map(el=>el.outerHTML).join('')
  const articles=Array.from(template.content.children).filter(el=>el.tagName!=='STYLE')
  if(!articles.length||articles.some(a=>a.tagName!=='ARTICLE')) throw Error('请用独立的 <article> 包裹每页，样式写在 style 属性内')
  return articles.map(a=>{
    let interactions
    if(a.hasAttribute('data-interactions')){
      try{interactions=JSON.parse(a.dataset.interactions)}catch{throw Error('data-interactions 应为交互 JSON 数组')}
    }
    return {type:'html',...(interactions!==undefined?{interactions}:{}),
    advanceOnClick:a.dataset.advanceOnClick==='false'?false:undefined,id:a.dataset.slide,html:sheets+a.outerHTML,title:a.dataset.title,notes:a.dataset.notes||'',transition:a.dataset.transition,direction:a.dataset.direction,
    advance:a.hasAttribute('data-advance')?Number(a.dataset.advance):undefined,duration:a.hasAttribute('data-duration')?Number(a.dataset.duration):undefined}})
}
function safeDeclarations(style,target,warn){
  const pending=['background','padding','margin','border','border-radius','font','flex','grid','gap','inset']
    .filter(k=>style.getPropertyValue(k).includes('var('))
  for(const key of [...pending,...style]){
    const value=style.getPropertyValue(key)
    if(!value) continue
    if((!safeCSS.test(key)&&!/^--[\w-]+$/.test(key))||/url\s*\(|image-set|fixed|sticky|[0-9]v[wh]|\\|paint\(|element\(|cross-fade\(/i.test(value)){
      warn('已忽略 '+key)
      continue
    }
    if(key==='background-image'&&value&&!['none','initial','unset','inherit'].includes(value)&&!/^(var\(|(?:linear|radial)-gradient\()/.test(value)){
      warn('不支持的背景图像已忽略')
      continue
    }
    target.setProperty(key,value,style.getPropertyPriority(key))
  }
}
function addStyleRules(source,shadow,warn){
  const rules=new CSSStyleSheet()
  const safe=new CSSStyleSheet()
  for(const sheet of source.querySelectorAll('style')){
    if(/@import|@font-face/i.test(sheet.textContent)) throw Error('样式表请仅使用本地选择器，字体通过编辑器载入')
    rules.replaceSync(sheet.textContent)
    for(const rule of rules.cssRules){
      if(!(rule instanceof CSSStyleRule)||/:(?:host|visited|before|after)|::/i.test(rule.selectorText)){
        warn('仅支持普通 CSS 选择器')
        continue
      }
      const selector=rule.selectorText.replace(/:root\b/g,'article')
      const index=safe.insertRule(selector+'{}',safe.cssRules.length)
      safeDeclarations(rule.style,safe.cssRules[index].style,warn)
    }
    sheet.remove()
  }
  shadow.adoptedStyleSheets=[safe]
}
function cssParts(input){
  let depth=0,start=0
  const parts=[]
  for(let i=0;i<input.length;i++){
    if(input[i]==='(') depth++
    if(input[i]===')') depth--
    if(input[i]===','&&!depth){parts.push(input.slice(start,i).trim());start=i+1}
  }
  parts.push(input.slice(start).trim())
  return parts
}
function cssGradient(input,w,h){
  const match=/^(linear|radial)-gradient\((.*)\)$/.exec(input)
  if(!match) throw Error('背景请使用纯色、线性渐变或径向渐变')
  const parts=cssParts(match[2])
  const g={type:match[1],angle:180}
  if(/^[-.\d]+deg/.test(parts[0])) g.angle=parseFloat(parts.shift())
  else if(parts[0].startsWith('to ')){
    const direction=parts.shift()
    const dx=direction.includes('left')?-1:direction.includes('right')?1:0
    const dy=direction.includes('top')?-1:direction.includes('bottom')?1:0
    g.angle=Math.atan2(dx*h,-dy*w)*180/Math.PI
  }else if(g.type==='radial'&&!CSS.supports('color',parts[0].replace(/\s+[-.\d]+(px|%)$/,''))){
    const opt=parts.shift(),center=opt.match(/at ([-.\d]+)(%|px) ([-.\d]+)(%|px)/)
    if(center){g.cx=clamp(+center[1]/(center[2]==='%'?100:w));g.cy=clamp(+center[3]/(center[4]==='%'?100:h))}
    if(opt.includes('circle')) g.circle=true
  }
  const rad=g.angle*Math.PI/180
  const length=Math.abs(Math.sin(rad))*w+Math.abs(Math.cos(rad))*h
  g.stops=parts.flatMap(p=>{
    const color=p.match(/^(.+?)(?:\s+([-\d.]+(?:%|px))(?:\s+([-\d.]+(?:%|px)))?)?$/)
    if(!CSS.supports('color',color[1])) throw Error('渐变色标格式有误')
    return [color[2],...(color[3]?[color[3]]:[])].map(q=>({...parseColor(color[1]),at:q?clamp(parseFloat(q)/(q.endsWith('%')?100:length)):undefined}))
  })
  if(g.stops.length<2) throw Error('渐变需要至少两个色标')
  g.stops[0].at??=0
  g.stops.at(-1).at??=1
  let prev=0
  for(let i=1;i<g.stops.length;i++) if(g.stops[i].at!=null){
    const a=g.stops[prev].at,b=Math.max(a,g.stops[i].at)
    for(let j=prev+1;j<=i;j++) g.stops[j].at=a+(b-a)*(j-prev)/(i-prev)
    prev=i
  }
  // CSS blends transparent colors with premultiplied alpha. DrawingML
  // and Canvas interpolate RGB separately. Borrow the neighboring hue at
  // zero alpha, using two coincident stops if the two directions differ.
  g.stops=g.stops.flatMap((s,i,all)=>{
    if(s.opacity)return s
    const colors=new Set([all[i-1],all[i+1]].filter(t=>t?.opacity).map(t=>t.color))
    return colors.size?[...colors].map(color=>({...s,color})):s
  })
  return g
}
function cssShadow(value,warn){
  if(!value||value==='none') return
  const list=cssParts(value)
  if(list.length>1||value.includes('inset')) warn('阴影保留第一层外阴影')
  const s=list.find(v=>!v.includes('inset'))
  if(!s) return
  const color=parseColor(s.match(/(?:rgba?|color|oklch)\([^)]+\)/)?.[0]||'#000')
  const [x=0,y=0,blur=0,spread=0]=(s.match(/-?[\d.]+px/g)||[]).map(parseFloat)
  if(spread) warn('阴影扩展距离已忽略')
  return {...color,x,y,blur}
}
function cssType(style){
  const [family,...fallbacks]=cssFamilies(style)
  return {size:parseFloat(style.fontSize),font:family||font,...(fallbacks.length?{fallbacks}:{}),
    bold:Number(style.fontWeight)>=600,italic:style.fontStyle!=='normal',underline:style.textDecorationLine.includes('underline'),
    spacing:parseFloat(style.letterSpacing)||0,...parseColor(style.webkitTextFillColor||style.color)}
}
function applyMatrix(layer,spec){
  if(!spec) return layer
  const {m,ox,oy}=spec
  const x=ox-layer.w/2,y=oy-layer.h/2
  const matrix=new DOMMatrix().translate(x,y).multiply(m).translate(-x,-y)
  // CSSOM rounds matrix entries to a few decimals. Ignore a spurious
  // sub-ppm scale on a pure rotation, including for pens and shadow offsets.
  const snap=n=>Math.abs(n-1)<1e-6?1:n
  const sx=snap(Math.hypot(m.a,m.b)),sy=snap(Math.hypot(m.c,m.d))
  if(!m.is2D||Math.abs(m.a*m.c+m.b*m.d)>.00001||sx<.00001||sy<.00001){
    layer.matrix=matrix.is2D?[matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f]:Array.from(matrix.toFloat64Array())
    return layer
  }
  const w=layer.w,h=layer.h
  if(layer.type==='group'||layer.type==='path'){layer.viewW??=w;layer.viewH??=h}
  layer=scaleDetails(layer,sy)
  layer.x+=matrix.e+(w-w*sx)/2
  layer.y+=matrix.f+(h-h*sy)/2
  layer.w=w*sx;layer.h=h*sy
  layer.rotate=Math.atan2(m.b,m.a)*180/Math.PI
  layer.flipV=m.a*m.d-m.b*m.c<0
  if(layer.webWrap&&Math.abs(sx-sy)<1e-6)layer.webWrap={...layer.webWrap,key:wrapKey(layer)}
  return layer
}
// Convert a semantic HTML table directly. With data-chart the first row
// names series and the first column names categories. Only values are read.
function webTable(el,warn){
  const d=el.dataset,visible=n=>getComputedStyle(n).display!=='none'
  const rows=Array.from(el.rows).filter(visible)
  const cells=rows.map(row=>Array.from(row.cells).filter(visible))
  const values=cells.map(row=>row.map(cell=>{
    if(cell.querySelector('table,img,svg'))throw Error('表格单元格仅支持文字')
    const text=cell.cloneNode(true)
    for(const br of text.querySelectorAll('br'))br.replaceWith('\n')
    return text.textContent.trim()
  }))
  if(!checkTable({rows:values}))throw Error('请提供等长、不合并单元格的 HTML 表格')
  const style=el=>getComputedStyle(el)
  const head=cells[0][0],body=cells[1]||cells[0]
  const {font:family,size,color}=cssType(style(body[0]))
  if(d.chart){
    const parsed=parseData(dataText(values),{chart:true,header:true})
    const result={type:'chart',chartType:d.chart,font:family,size,ink:color,...parsed}
    for(const k of ['legend','axis','labels','percent'])if(d[k]!=null)result[k]=d[k]!=='false'
    for(const k of ['min','max','step','decimals','xMin','xMax','xStep','pointSize'])if(d[k]!=null)result[k]=Number(d[k])
    if(d.palette)result.palette=d.palette.split(/[\s,，]+/).filter(Boolean)
    if(d.legendPosition)result.legendPosition=d.legendPosition
    return result
  }
  const background=(...elements)=>{
    for(const n of elements){
      if(!n)continue
      const value=parseColor(style(n).backgroundColor)
      if(value.opacity)return value.color
    }
  }
  const headStyle=style(head),plain=d.tableStyle==='threeLine'||(!d.tableStyle&&parseFloat(style(el).borderTopWidth)>0)
  const result={type:'table',rows:values,color,size,font:family,tableStyle:d.tableStyle||(plain?'threeLine':'banded'),
    rowHeights:rows.map(n=>n.getBoundingClientRect().height),colWidths:body.map(n=>n.getBoundingClientRect().width),
    colAlign:body.map(n=>['right','center'].includes(style(n).textAlign)?style(n).textAlign:'left'),
    paper:background(cells[2]?.[0],rows[2],el),stripe:background(body[0],rows[1],el),
    accent:plain?parseColor(style(el).borderTopColor).color:background(head,rows[0],el),
    headerColor:parseColor(headStyle.color).color,padding:parseFloat(style(body[0]).paddingLeft)||0}
  if(plain&&parseFloat(style(el).borderTopWidth))result.ruleWidth=parseFloat(style(el).borderTopWidth)
  if(!plain&&!result.accent){
    result.accent=result.paper||'#FFFFFF'
    result.stripe??=result.accent
  }
  if(el.querySelector('[data-href],[data-enter],[data-jump]'))warn('原生表格保留整表交互，不支持单元格独立交互')
  return result
}
function webLayout(s,p={}){
  const hit=webCache.get(s)
  if(hit?.source===s.html&&hit.assets===p.assets) return hit
  const out={type:'html',bg:'#FFFFFF',source:s.html,assets:p.assets,layers:[],issues:[],warnings:[],sources:[]}
  const host=document.createElement('div')
  host.style.cssText='position:fixed;left:-20000px;top:0;width:1280px;height:720px;visibility:hidden;contain:strict'
  let currentSource
  const warn=msg=>{
    if(!out.warnings.includes(msg))out.warnings.push(msg)
    if(currentSource&&!currentSource.warnings.includes(msg))currentSource.warnings.push(msg)
  }
  try{
    if(typeof s.html!=='string'||parseArticles(s.html).length!==1) throw Error('每页需要一个 article')
    const template=document.createElement('template')
    template.innerHTML=s.html
    const shadow=host.attachShadow({mode:'closed'})
    node('style',shadow).textContent='*{box-sizing:border-box;margin:0;padding:0}article{position:relative;width:1280px;height:720px;color:#111;font:32px/1.32 "Microsoft YaHei","Noto Sans CJK SC",sans-serif}img,svg{display:block;object-fit:cover}table{border-collapse:collapse}'
    addStyleRules(template.content,shadow,warn)
    const elements=[],transforms=new Map(),sourceMap=new Map(),visited=new Set()
    const flowContainers=new Set()
    let hasFlowWrapper=false
    function copy(src,parent,path='html'){
      const outer=currentSource
      const info={id:src.dataset.id||path,path,tag:src.localName,outputs:[],warnings:[]}
      out.sources.push(info)
      currentSource=info
      const vector=src.localName==='svg'
      if(!vector&&!/^(ARTICLE|DIV|SECTION|HEADER|FOOTER|MAIN|ASIDE|FIGURE|FIGCAPTION|H[1-6]|SPAN|P|B|STRONG|SMALL|EM|I|U|IMG|BR|LABEL|TABLE|THEAD|TBODY|TFOOT|COLGROUP|COL|TR|TH|TD)$/.test(src.tagName)) throw Error('不支持标签 '+src.tagName)
      if((src.colSpan||1)!==1||(src.hasAttribute('rowspan')&&src.rowSpan!==1))throw Error('HTML 表格暂不支持跨行或跨列合并')
      const el=vector?copyVector(src,warn,out.sources,info):node(src.localName,parent)
      if(vector) parent.append(el)
      elements.push(el)
      sourceMap.set(el,info)
      if(src.id) el.id=src.id
      if(src.hasAttribute('class')) el.setAttribute('class',src.getAttribute('class'))
      safeDeclarations(src.style,el.style,warn)
      for(const key of ['name','id','model','group','flow','morph','jump','href','enter','trigger','duration','delay','motionKey','relativeTo','startAt','dx','dy','degrees','direction','bleed','path','wordArt','textPath','warp','exportAs','pictureFill','effects','easing','factor','repeat','reverse','chart','legend','legendPosition','labels','percent','axis','palette','min','max','step','decimals','xMin','xMax','xStep','pointSize','tableStyle'])
        if(Object.hasOwn(src.dataset,key)) el.dataset[key]=src.dataset[key]
      if(src.tagName==='IMG'){
        const key=src.getAttribute('src')
        if(!validPhoto(key,p)) throw Error('请检查图片 '+String(key).slice(0,40))
        el.dataset.source=key
        el.src=sourceOf(key,p)
      }
      if(!vector) for(const child of src.childNodes){
        if(child.nodeType===1) copy(child,el,path+'/'+(el.childElementCount+1))
        else if(child.nodeType===3) el.append(child.data)
      }
      currentSource=outer
      return el
    }
    const root=copy(template.content.firstElementChild,shadow)
    document.body.append(host)
    // Read untransformed layout boxes. getBoundingClientRect on rotated children
    // returns the enclosing rectangle, which would scale geometry a second time.
    for(const el of elements){
      const style=getComputedStyle(el)
      if(style.transform!=='none'){
        const [ox,oy]=style.transformOrigin.split(' ').map(parseFloat)
        const m=new DOMMatrix(style.transform)
        if(el.parentElement&&getComputedStyle(el.parentElement).perspective!=='none'&&!m.is2D){
          const pr=new DOMMatrix()
          pr.m34=-1/parseFloat(getComputedStyle(el.parentElement).perspective)
          m.preMultiplySelf(pr)
        }
        transforms.set(el,{m,ox,oy})
      }
    }
    for(const el of transforms.keys()) el.style.setProperty('transform','none','important')
    const origin=host.getBoundingClientRect()
    webSourceBoxes(sourceMap,origin,transforms)
    // Keep the many-to-many mapping through flattened containers, SVG
    // groups, separate borders and text. Never include source markup here.
    function visit(el,parentRect,path){
      const outer=currentSource
      const info=sourceMap.get(el)
      visited.add(el)
      currentSource=info
      try{
        const built=emit(el,parentRect,path)
        for(const l of built)(l.sourceRefs??=[]).push(info)
        return built
      }finally{currentSource=outer}
    }
    function emit(el,parentRect,path){
      const style=getComputedStyle(el)
      if(style.display==='none') return []
      const r=el.getBoundingClientRect(),d=el.dataset
      if(style.textAlign==='justify')warn('两端对齐按左对齐近似')
      if(style.textIndent&&parseFloat(style.textIndent))warn('文字首行缩进未保留')
      if(style.textDecorationLine.includes('line-through'))warn('删除线未保留')
      if(style.textOverflow==='ellipsis')warn('省略号效果未保留，输出完整文字')
      const box={x:r.left-parentRect.left,y:r.top-parentRect.top,w:r.width,h:r.height}
      const id=d.id||path
      const meta={id,name:d.name||d.group||undefined,morph:d.morph,jump:d.jump,href:d.href,bleed:d.bleed!=null}
      if(d.exportAs)meta.exportAs=d.exportAs
      if(d.enter) meta.animation={type:d.enter,trigger:d.trigger,key:d.motionKey,relativeTo:d.relativeTo,at:d.startAt==null?undefined:Number(d.startAt),duration:+d.duration||500,delay:+d.delay||0,
        dx:d.dx==null?undefined:Number(d.dx),dy:d.dy==null?undefined:Number(d.dy),degrees:d.degrees==null?undefined:Number(d.degrees),path:d.path}
      if(d.effects){
        try{meta.animations=JSON.parse(d.effects)}
        catch{throw Error('data-effects 应为动效 JSON 数组')}
      }
      if(meta.animation){
        meta.animation.easing=d.easing
        if(d.direction)meta.animation.direction=d.direction
        meta.animation.factor=d.factor?Number(d.factor):undefined
        if(d.repeat!=null)meta.animation.repeat=Number(d.repeat)
        if(d.reverse!=null)meta.animation.autoReverse=d.reverse!=='false'
      }
      const {w,h}=box
      const local={x:0,y:0,w,h}
      const children=[]
      const flowItems=d.flow!=null?[]:null
      const angle=transforms.get(el)
      const fx={opacity:+style.opacity,blend:style.mixBlendMode}
      for(const [value,key] of [[style.filter,'blur'],[style.backdropFilter,'backdrop']]){
        if(!value||value==='none') continue
        const match=/^blur\(([\d.]+)px\)$/.exec(value)
        if(match) fx[key]=+match[1]
        else warn('滤镜只支持 blur')
      }
      const corners=cssRadii(style,w,h,warn)
      const outline=boxOutline(w,h,corners),radius=outline.radius||0
      const {stroke,edges}=cssBorders(style,w,h,corners,id,warn)
      const shadow=cssShadow(style.boxShadow,warn)
      const clipping=(style.overflow==='hidden'||style.overflow==='clip')&&el.tagName!=='ARTICLE'&&el.children.length>0
      if(flowItems&&(el.tagName==='TABLE'||el.localName==='svg'))warn(id+' 的 data-flow 仅适用于 Flex 容器')
      if(el.tagName==='TABLE'){
        if(!w||!h)throw Error('请指定非零的表格宽高')
        return [applyMatrix({...box,...meta,...fx,...webTable(el,warn)},angle)]
      }
      const image=d.source||d.model
      const vector=el.localName==='svg'
      if(vector){
        const tree=vectorTree(el,box,warn,id,{x:r.left-origin.left,y:r.top-origin.top})
        return [applyMatrix({...tree,...meta,...fx,name:meta.name||tree.name},angle)]
      }
      const fill=parseColor(style.backgroundColor)
      const layers=style.backgroundImage==='none'?[]:cssParts(style.backgroundImage).reverse()
      const pictureFill=d.pictureFill
      if(pictureFill&&(!validPhoto(pictureFill,p)||image))throw Error('请将本地图片填充设在文字或图形上')
      const textFill=style.backgroundClip==='text'&&(layers.length>0||pictureFill)
      const cut=cssMask(style,w,h,warn)
      const shape={...local,...(cut?{type:'path',...cut}:outline)}
      if(cut&&el.children.length&&!image)warn('clip-path 用于形状背景，子对象未裁剪')
      if(w&&h&&!image&&!textFill){
        const gradients=pictureFill?[]:layers.map(bg=>cssGradient(bg,w,h))
        // CSS paints color, then images from back to front, then the border.
        // An opaque gradient can replace its underpaint. Attach the pen to
        // the top fill so a gradient card stays a single editable shape.
        const opaque=gradients.findLastIndex(g=>g.stops.every(s=>s.opacity===1))
        if(opaque<0&&(fill.opacity||pictureFill||!gradients.length&&(stroke||shadow||fx.backdrop))){
          children.push({...shape,id:id+'-bg',color:fill.color,pictureFill,fillOpacity:pictureFill?1:fill.opacity})
        }
        for(let i=Math.max(0,opaque);i<gradients.length;i++){
          children.push({...shape,id:id+'-fill'+i,gradient:gradients[i]})
        }
        if(children.length){
          if(shadow)children[0].shadow=shadow
          if(stroke)children.at(-1).stroke=stroke
          if(fx.backdrop){children[0].backdrop=fx.backdrop;delete fx.backdrop}
        }
      }
      const firstItem=children.length
      if(image){
        if(!w||!h) throw Error('请为图片或模型提供宽高')
        const position=style.objectPosition.split(' ').map(n=>n.endsWith('%')?clamp(parseFloat(n)/100):.5)
        children.push({...local,type:d.model?'model3d':'image',src:d.source,fit:['contain','fill'].includes(style.objectFit)?style.objectFit:'cover',
          focusX:position[0],focusY:position[1],stroke,radius,mask:cut||(outline.type==='ellipse'?'ellipse':
            outline.type==='path'?{d:outline.d,viewW:w,viewH:h}:undefined),shadow,id:id+'-image'})
      }else{
        const nested=Array.from(el.children).filter(c=>c.tagName!=='BR'&&getComputedStyle(c).display!=='none')
        const inline=nested.every(child=>getComputedStyle(child).display==='inline'&&!child.dataset.id&&!child.dataset.jump&&!child.dataset.href&&child.localName!=='svg'&&!child.dataset.source)
        if(nested.length&&!inline){
          if([...el.childNodes].some(c=>c.nodeType===3&&c.data.trim())) throw Error('块级元素旁的文字请放入独立 span 或 div')
          const z=c=>parseInt(getComputedStyle(c).zIndex)||0
          nested.map((c,i)=>({c,i})).sort((a,b)=>z(a.c)-z(b.c)||Number(getComputedStyle(a.c).order)-Number(getComputedStyle(b.c).order))
            .forEach(({c,i})=>{
              const layers=visit(c,r,id+'-'+(i+1))
              flowItems?.push({element:c,layers})
              children.push(...layers)
            })
        }else if(el.textContent.trim()){
          const {runs,text,breaks,keepSpaces}=measuredText(el,origin,currentSource,warn)
          const pad=k=>parseFloat(style['padding'+k])+parseFloat(style['border'+k+'Width'])
          const info=cssType(style)
          const x=pad('Left'),y=pad('Top')
          const leading=parseFloat(style.lineHeight)||info.size*1.32
          const t={...info,type:'text',id:id+'-type',x,y,w:Math.max(.01,w-x-pad('Right')),h:Math.max(leading,h-y-pad('Bottom')),
            text,leading,wrap:!['pre','nowrap'].includes(style.whiteSpace),shadow:cssShadow(style.textShadow,warn),
            align:['right','center'].includes(style.textAlign)?style.textAlign:'left'}
          if(nested.length||el.querySelector('br')){t.runs=runs;t.opacity=1}
          if(style.writingMode.startsWith('vertical')){
            t.writingMode=style.writingMode
            t.valign=({right:'bottom',center:'middle'})[t.align]||'top'
            t.align=style.writingMode==='vertical-rl'?'right':'left'
            t.h=Math.max(.01,h-y-pad('Bottom'))
          }
          if(d.wordArt) applyWordArt(t,d.wordArt)
          if(d.warp) t.warp=d.warp
          if(d.textPath) t.textPath={d:d.textPath}
          if(parseFloat(style.webkitTextStrokeWidth)>0){
            t.stroke={...parseColor(style.webkitTextStrokeColor),width:parseFloat(style.webkitTextStrokeWidth)}
            if(!t.runs){t.fillOpacity=t.opacity;t.opacity=1}
            else if(t.runs.every(r=>!r.text.trim()||r.opacity===0)){for(const r of t.runs) r.opacity=1;t.fillOpacity=0}
          }
          if(textFill){
            t.fillOpacity=1
            if(pictureFill){delete t.gradient;t.pictureFill=pictureFill}
            else t.gradient=cssGradient(layers.at(-1),w,h)
            t.opacity=1
            for(const run of t.runs||[]) run.opacity=1
          }
          if(style.display==='flex'||style.display==='grid'){
            if(style.justifyContent==='center') t.align='center'
            if(style.alignItems==='center') t.valign='middle'
          }
          if(style.wordBreak!=='normal')t.wordBreak=style.wordBreak
          if(style.overflowWrap!=='normal')t.overflowWrap=style.overflowWrap
          if(text){
            if(breaks&&!t.textPath&&!t.warp)t.webWrap={at:breaks.filter(v=>v<text.length),keep:keepSpaces,key:wrapKey(t)}
            children.push(t)
          }
        }
      }
      if(w&&h)children.push(...edges)
      let arranged
      if(flowItems){
        const rule=matchWebFlow(d.flow,style,r,flowItems)
        if(typeof rule==='string')warn(id+' 的 data-flow 保留原位置，'+rule)
        else arranged=rule
      }
      if(!children.length)return []
      const clipRadii=clipping&&outline.type!=='rect'?corners:undefined
      const clipped=clipping&&children.some(c=>{
        if(c.id===id+'-bg'||c.id.startsWith(id+'-fill')||edges.includes(c))return false
        const b=bounds(boxCorners(c))
        return b.x<-.1||b.y<-.1||b.x+b.w>w+.1||b.y+b.h>h+.1||
          corners.some(([rx,ry],i)=>(i===0||i===3?b.x:w-b.x-b.w)<rx&&(i<2?b.y:h-b.y-b.h)<ry)
      })
      if(arranged){
        flowContainers.add(id)
        // Backgrounds and border strokes belong to the card, never to the
        // flow. Preserve the card ID for links, motion and source lookup.
        const {frame,flow,children:items,uniform}=arranged
        if(uniform&&!firstItem&&!edges.length)meta.flow=flow
        else{
          hasFlowWrapper=true
          children.splice(firstItem,items.length,{...frame,type:'group',name:(meta.name||id)+' · 内容',
            flow,children:items,sourceRefs:[currentSource]})
        }
      }
      const mustGroup=arranged||d.group!=null||angle||d.enter||d.effects||d.morph||d.exportAs||d.jump||d.href||d.id||fx.opacity!==1||fx.blur||fx.backdrop||fx.blend!=='normal'||clipped
      if(children.length===1&&d.group==null&&!clipped&&!arranged&&!(mustGroup&&flowContainers.has(children[0].id))){
        const t=children[0]
        if(!angle||(t.x===0&&t.y===0&&Math.abs(t.w-w)<.1&&Math.abs(t.h-h)<.1)){
          if(!mustGroup&&![id+'-type',id+'-bg',id+'-image',id+'-fill0'].includes(t.id)) return [{...t,x:t.x+box.x,y:t.y+box.y}]
          return [applyMatrix({...t,...meta,...fx,opacity:(t.opacity??1)*fx.opacity,x:t.x+box.x,y:t.y+box.y},angle)]
        }
      }
      if(!mustGroup||!w||!h) return children.map(c=>({...c,x:c.x+box.x,y:c.y+box.y}))
      return [applyMatrix({...box,...meta,...fx,type:'group',children,radius,clip:clipped,...(clipped&&clipRadii?{clipRadii}:{})},angle)]
    }
    const emitted=visit(root,origin,'html')
    const raw=hasFlowWrapper?nameLayers(emitted):emitted
    if(!raw.length) throw Error('网页内容为空')
    walk(raw,l=>{
      for(const source of l.sourceRefs||[]){
        source.outputs.push(l.id)
        if(l.flow)source.flowGroupId=l.id
      }
      delete l.sourceRefs
    })
    // Inline formatting and table cells share their enclosing text or
    // table object. Collapsed containers keep all original references.
    for(const [el,info] of sourceMap){
      if(!visited.has(el)&&getComputedStyle(el).display!=='none'){
        const owner=sourceMap.get(el.parentElement)
        if(owner?.outputs.length){
          info.outputs=[...owner.outputs]
          info.sharedWith=owner.path
        }
      }
      if(!info.outputs.length)info.omitted=getComputedStyle(el).display==='none'?'display:none':'无可见输出'
    }
    for(const info of out.sources)if(!info.outputs.length&&!info.omitted)info.omitted=info.warnings[0]||'定义或无可见输出'
    out.layers=compileLayers(raw,p,out)
  }catch(e){out.issues.push(e.message)}
  finally{host.remove()}
  webCache.set(s,out)
  return out
}
