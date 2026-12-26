// Project coordinates are 96 dpi pixels. Children live in their group's own
// coordinate space, independent of the displayed size of that group.
const W=1280,H=720
const $=id=>document.getElementById(id)
const font='Microsoft YaHei'
const ctx=document.createElement('canvas').getContext('2d')
const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v))
const isColor=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)
const unit=v=>Number.isFinite(v)&&v>=0&&v<=1
const positive=v=>Number.isFinite(v)&&v>0
const validFont=f=>typeof f==='string'&&!!f.trim()&&f.length<=120&&!/["'\\;\n\r]/.test(f)
const typeNames={text:'文字',rect:'矩形',ellipse:'椭圆',path:'路径',image:'图片',group:'组合',line:'连接线',model3d:'3D 模型',chart:'图表',table:'表格',formula:'公式',media:'音视频',webview:'交互网页'}
const transitions=['none','fade','push','wipe','morph']
// Source links never participate in loading/layout. Only an explicit click
// in presentation mode opens the destination. Keep the same rule on import.
function sourceLink(value){
  if(typeof value!=='string'||!/^https:\/\/[^\/]/i.test(value)||value.length>4096||/[\s\\\u0000-\u001f\u007f]/.test(value))return
  try{
    const url=new URL(value)
    if(url.protocol==='https:'&&url.hostname&&!url.username&&!url.password)return url.href
  }catch{}
}
function uid(){return 'y'+crypto.getRandomValues(new Uint32Array(2)).join('-')}
function walk(layers,fn,parent=null){
  for(const l of layers||[]){
    fn(l,parent)
    if(l.type==='group') walk(l.children,fn,l)
  }
}
function byId(layers,id){
  let result
  walk(layers,l=>{if(l.id===id) result=l})
  return result
}
// Reserve explicit keys across the whole scope before assigning positional
// ones. Master and component children acquire their own prefixes at expansion.
// A repeated explicit ID is left alone for the validator to report.
function nameLayers(layers){
  if(!Array.isArray(layers))return layers
  const reserved=new Set()
  let missing=false
  function scan(list,depth){
    if(depth>32||!Array.isArray(list))return
    for(const l of list){
      if(l?.id==null)missing=true
      else if(typeof l.id==='string'){
        reserved.add(l.id)
        if(l.id.includes('/'))reserved.add(l.id.split('/')[0])
      }
      if(l?.type==='group')scan(l.children,depth+1)
    }
  }
  scan(layers,0)
  if(!missing)return layers
  function fill(list,prefix,depth){
    if(depth>32||!Array.isArray(list))return list
    return list.map((item,index)=>{
      if(!item||typeof item!=='object'||Array.isArray(item))return item
      const label=prefix+(index+1)
      let l=item
      if(l.id==null){
        let id=label
        while(reserved.has(id))id+='-'
        reserved.add(id)
        l={...l,id}
      }
      return l.type==='group'?{...l,children:fill(l.children,label+'.',depth+1)}:l
    })
  }
  return fill(layers,'layer-',0)
}
function withProjectIds(input){
  if(!Array.isArray(input?.slides))return input
  const slideIds=new Set(input.slides.map(s=>s?.id))
  const p={...input,slides:input.slides.map((s,i)=>{
    if(!s||typeof s!=='object'||Array.isArray(s))return s
    if(s.id==null){
      let id='slide-'+(i+1)
      while(slideIds.has(id))id+='-'
      s={...s,id};slideIds.add(id)
    }
    if(s.type!=='canvas')return s
    const layers=nameLayers(s.layers)
    return layers===s.layers?s:{...s,layers}
  })}
  if(p.master)p.master=nameLayers(p.master)
  if(p.components&&typeof p.components==='object'&&!Array.isArray(p.components)){
    p.components=Object.fromEntries(Object.entries(p.components).map(([k,c])=>
      [k,Array.isArray(c?.layers)?{...c,layers:nameLayers(c.layers)}:c]))
  }
  return p
}
function assignIds(p){
  for(const s of p.slides){
    s.id??=uid()
    if(s.type==='canvas') walk(s.layers,l=>{
      if(!l||typeof l!=='object'||Array.isArray(l))throw Error('请检查图层格式')
      if(l.type==='group'&&!Array.isArray(l.children))throw Error('请检查组合图层格式')
      if(l.wordArt&&l.type==='text'){Object.assign(l,expandArt(l));delete l.wordArt}
      l.id??=uid()
    })
  }
  return p
}
function layerTitle(l){return l.name||l.text?.trim().split('\n')[0].slice(0,22)||l.component||typeNames[l.type]}
function sourceOf(src,p){return Object.hasOwn(p?.assets||{},src)?p.assets[src]:Object.hasOwn(photos,src)?photos[src]:src}
function validPhoto(src,p){
  return typeof src==='string'&&/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(sourceOf(src,p))
}
function node(tag,parent,content){
  const el=document.createElement(tag)
  if(content!=null) el.textContent=content
  parent.append(el)
  return el
}
function canvasOf(w,h){
  const c=document.createElement('canvas')
  c.width=Math.max(1,Math.round(w))
  c.height=Math.max(1,Math.round(h))
  return c
}
// These names refer to locally available fonts only. Keep the requested
// face in PPTX even when Canvas must fall back on a different machine.
function fallbackFamilies(name){
  const cjkSans=['Noto Sans CJK SC','sans-serif']
  const serif=['Noto Serif CJK SC','serif']
  if(/^(宋体|SimSun|NSimSun|方正小标宋简体|Songti SC|FangSong|仿宋)$/i.test(name))return serif
  if(/^(楷体|KaiTi|Kaiti SC)$/i.test(name))return ['AR PL KaitiM GB',...serif]
  if(/^(Times( New Roman)?|Georgia|Palatino( Linotype)?|Garamond|Baskerville|Book Antiqua|Cambria|Constantia|Bodoni MT|Didot)$/i.test(name))
    return ['Liberation Serif','FreeSerif','DejaVu Serif',...serif]
  if(/^(Courier( New)?|Consolas|Menlo|Monaco|Lucida Console)$/i.test(name))
    return ['Liberation Mono','DejaVu Sans Mono','Noto Sans Mono CJK SC','monospace']
  if(/^(Arial|Helvetica( Neue)?)$/i.test(name))return ['Liberation Sans',...cjkSans]
  if(/^Calibri$/i.test(name))return ['Carlito',...cjkSans]
  return cjkSans
}
const genericFamily=name=>/^(sans-serif|serif|monospace|system-ui|cursive|fantasy)$/i.test(name)
function familyList(name,requested=[]){
  return [...new Set([name,...requested,...fallbackFamilies(name)])].map(f=>genericFamily(f)?f:'"'+f+'"').join(',')
}
function fontOf(t){
  return (t.italic?'italic ':'')+(t.bold?'bold ':'')+t.size+'px '+familyList(t.font,t.fallbacks)
}
function useFont(c,t){
  c.font=fontOf(t)
  c.letterSpacing=(t.spacing||0)+'px'
}
const splitGraphemes=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh',{granularity:'grapheme'}):null
function letters(t){
  return splitGraphemes?Array.from(splitGraphemes.segment(t),p=>p.segment):Array.from(t)
}
function vertical(l){return l.writingMode==='vertical-rl'||l.writingMode==='vertical-lr'}
function textStyle(t,r){
  return {size:r.size??t.size,font:r.font||t.font,fallbacks:r.fallbacks||(r.font&&r.font!==t.font?undefined:t.fallbacks),bold:r.bold??t.bold,italic:r.italic??t.italic,
    color:r.color||t.color,spacing:r.spacing??t.spacing,underline:r.underline??t.underline,opacity:r.opacity??1}
}
const verticalPunctuation=Object.fromEntries(Array.from('，。、：；？！…—（）《》「」『』【】').map((ch,i)=>[ch,Array.from('︐︒︑︓︔︖︕︙︱︵︶︽︾﹁﹂﹃﹄︻︼')[i]]))
function verticalRows(t){
  const rows=[]
  let parts=[],width=0,max=0
  function flush(){
    const size=max||t.size
    rows.push({parts,width,size,height:Math.max(size,t.leading||size*1.32)})
    parts=[];width=0;max=0
  }
  for(const r of t.runs||[{text:t.text}]){
    const f=textStyle(t,r)
    useFont(ctx,f)
    const tokens=r.text.replaceAll('\r','').match(/[!-~]+|\n|[^\x21-\x7E\n]+/gu)||[]
    function push(value,rotate){
      const w=rotate?ctx.measureText(value).width:(f.size+(f.spacing||0))*(value===' '?.49:1)
      if(t.wrap!==false&&width>0&&width+w>t.h+.01&&!/^[，。、？！；：]/u.test(value)) flush()
      if(t.wrap!==false&&rotate&&w>t.h&&value.length>1){
        for(const g of value) push(g,true)
        return
      }
      if(!width&&value===' '&&t.wrap!==false)return
      parts.push({style:f,text:value,w,rotate})
      width+=w
      max=Math.max(max,f.size)
    }
    for(const token of tokens){
      if(token==='\n') flush()
      else if(/^[!-~]/u.test(token)) push(token,true)
      else for(const glyph of letters(token)) push(glyph,false)
    }
  }
  flush()
  return rows
}
function textSize(l){
  const longest=Math.max(0,...l.textRows.map(r=>r.width))
  return vertical(l)?{width:l.textHeight,height:longest}:{width:longest,height:l.textHeight}
}
function columnPositions(l){
  let start=l.align==='right'?l.w-l.textHeight:l.align==='center'?(l.w-l.textHeight)/2:0
  const rtl=l.writingMode==='vertical-rl'
  if(rtl)start+=l.textHeight
  return l.textRows.map(row=>{
    const x=start+(rtl?-1:1)*row.height/2
    const y=l.valign==='middle'?(l.h-row.width)/2:l.valign==='bottom'?l.h-row.width:0
    start+=(rtl?-1:1)*row.height
    return {x,y,row}
  })
}
// Work on graphemes so a family emoji, accent or variation selector cannot
// get split at a soft wrap. Join opening/closing punctuation with its word.
function wrapUnits(text,mode){
  const glyphs=letters(text.replace(/\r\n?/g,'\n')),units=[]
  const word=c=>!!c&&/^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Nd}]/u.test(c)
  const space=c=>/^[\t ]$/.test(c)
  const open=c=>/^[（《「『【〈〔“‘([{]$/u.test(c)
  const close=c=>/^[，。！？、；：）】》〉〕」』”’：%‰℃!,.:;?)\]}]$/u.test(c)
  const joint=c=>/^['’_.-]$/u.test(c)
  const glue=c=>c==='\u00A0'||c==='\u202F'||c==='\u2060'
  for(let i=0;i<glyphs.length;i++){
    const c=glyphs[i],prev=glyphs[i-1]
    const adjacent=prev&&prev!=='\n'&&c!=='\n'&&!space(prev)&&!space(c)
    const keep=adjacent&&(mode==='keep-all'||glue(c)||glue(prev)||open(prev)||close(c)||
      mode!=='break-all'&&(word(prev)&&(word(c)||joint(c)&&word(glyphs[i+1]))||
        word(c)&&word(glyphs[i-2])&&(joint(prev)||prev===','&&/^\d$/.test(c)&&/^\d$/.test(glyphs[i-2]))))
    if(keep)units[units.length-1]+=c
    else units.push(c)
  }
  return units
}
function textRows(t){
  if(vertical(t)) return verticalRows(t)
  const measured=measuredRows(t)
  if(measured)return measured
  // Preserve explicit line breaks and style boundaries. Words can break only
  // when a single word is wider than the available box.
  const rows=[]
  let parts=[],width=0,max=0
  function flush(){
    const size=max||t.size
    rows.push({parts,width,size,height:Math.max(size,t.leading||size*1.32)})
    parts=[];width=0;max=0
  }
  for(const r of t.runs||[{text:t.text}]){
    const f=textStyle(t,r)
    useFont(ctx,f)
    function add(token){
      const last=parts.at(-1),same=last?.style===f
      const newText=(same?last.text:'')+token
      const nw=ctx.measureText(newText).width
      const advance=nw-(same?last.w:0)
      if(t.wrap!==false&&width>0&&width+advance>t.w+.05&&!/^[。，！？、；：）】》”’]/u.test(token)){
        flush()
        if(!token.trim()) return
        return add(token)
      }
      if(t.wrap!==false&&advance>t.w&&token.length>1&&(t.wordBreak!=='keep-all'||['anywhere','break-word'].includes(t.overflowWrap))){
        const chars=letters(token)
        if(chars.length>1){chars.forEach(add);return}
      }
      if(same){last.text=newText;last.w=nw}
      else parts.push({style:f,text:token,w:advance})
      width+=advance
      max=Math.max(max,f.size)
    }
    // Measure a complete run first. Only segment a line when it needs
    // wrapping. This also avoids repeatedly shaping long, unwrapped labels.
    const lines=r.text.split(/\r\n?|\n/)
    for(const [i,line] of lines.entries()){
      if(i)flush()
      if(!line)continue
      const w=ctx.measureText(line).width
      if(t.wrap===false||f.spacing>=0&&width+w<=t.w){
        parts.push({style:f,text:line,w})
        width+=w;max=Math.max(max,f.size)
      }else for(const token of wrapUnits(line,t.wordBreak))add(token)
    }
  }
  flush()
  return rows
}
function wrap(text,w,size,bold,family=font){
  return textRows({text,w:w*.97,size,bold,font:family}).map(row=>row.parts.map(r=>r.text).join(''))
}
function gradientStops(g){
  return g.stops||g.colors.map((color,i)=>({color,at:i/(g.colors.length-1),opacity:1}))
}
function checkGradient(g){
  if(!g||!['linear','radial',undefined].includes(g.type)||!Number.isFinite(g.angle??0)) return false
  if(!g.stops&&(!Array.isArray(g.colors)||!g.colors.every(isColor))) return false
  const s=gradientStops(g)
  return Array.isArray(s)&&s.length>=2&&s.every((q,i)=>q&&isColor(q.color)&&unit(q.opacity??1)&&unit(q.at)&&(!i||q.at>=s[i-1].at))&&unit(g.cx??.5)&&unit(g.cy??.5)
}
function checkStroke(s){
  return s&&(isColor(s.color)||s.gradient)&&(!s.gradient||checkGradient(s.gradient))&&Number.isFinite(s.width)&&s.width>=0&&unit(s.opacity??1)&&[undefined,'solid','dot','dash'].includes(s.dash)&&[undefined,'center','inside'].includes(s.align)
}
function checkText(t){
  const stack=r=>r.fallbacks===undefined||Array.isArray(r.fallbacks)&&r.fallbacks.length<=16&&r.fallbacks.every(validFont)
  return stack(t)&&[undefined,'normal','break-all','keep-all','break-word','auto-phrase'].includes(t.wordBreak)&&
    [undefined,'normal','anywhere','break-word'].includes(t.overflowWrap)&&[undefined,'horizontal-tb','vertical-rl','vertical-lr'].includes(t.writingMode)&&(typeof t.text==='string'||Array.isArray(t.runs))&&positive(t.size)&&validFont(t.font)&&
    [undefined,'left','center','right'].includes(t.align)&&[undefined,'top','middle','bottom'].includes(t.valign)&&
    (t.leading==null||positive(t.leading))&&Number.isFinite(t.spacing??0)&&typeof t.bold==='boolean'&&
    (!t.runs||(Array.isArray(t.runs)&&t.runs.every(r=>r&&stack(r)&&typeof r.text==='string'&&(!r.font||validFont(r.font))&&(!r.color||isColor(r.color))&&positive(r.size??t.size)&&unit(r.opacity??1)&&Number.isFinite(r.spacing??0))))
}
function checkData(l){
  const gaps=['line','bar','horizontal',undefined].includes(l.chartType)
  return Array.isArray(l.data)&&l.data.length>=1&&l.data.length<=1000&&l.data.every(d=>
    Array.isArray(d)&&d.length===l.data[0].length&&d.length>=2&&
    (typeof d[0]==='string'||l.chartType==='scatter'&&Number.isFinite(d[0]))&&
    d.slice(1).every(n=>Number.isFinite(n)||gaps&&n===null))&&
    l.data.some(d=>d.slice(1).some(Number.isFinite))
}
function checkTable(l){
  return Array.isArray(l.rows)&&l.rows.length>0&&l.rows.every(row=>Array.isArray(row)&&row.length===l.rows[0].length&&row.length&&row.every(v=>typeof v==='string'||Number.isFinite(v)))
}
function checkMotion(l){
  if(l.animations!=null&&(!Array.isArray(l.animations)||l.animation!=null||l.animations.length>256)) return false
  for(const a of layerEffects(l)){
    if(!a||!Object.hasOwn(motionLabels,a.type)||!['click','with','after',undefined].includes(a.trigger)||!positive(a.duration??500)||
       !Number.isFinite(a.delay??0)||(a.delay??0)<0||(a.delay??0)>3600000||!Number.isFinite(a.order??0)||
       ![a.dx??0,a.dy??0,a.degrees??0].every(Number.isFinite)||Math.abs(a.degrees||0)>3600||
       !positive(a.factor??1)||(a.factor??1)>100||!Object.hasOwn(easingLabels,a.easing??'linear')) return false
    if(a.direction!=null&&(!['wipe','wipeOut'].includes(a.type)||!Object.hasOwn(directionNames,a.direction)))return false
    if(!Number.isInteger(a.repeat??1)||(a.repeat??1)<1||a.repeat>1000||typeof (a.autoReverse??false)!=='boolean')return false
    if((a.autoReverse||a.repeat>1)&&!repeatable(a.type))return false
    if(a.type==='move'&&a.path) trajectory(a)
  }
  return !l.morph||typeof l.morph==='string'
}
function localMatrix(l){
  const m=new DOMMatrix().translate(l.x+l.w/2,l.y+l.h/2)
  if(l.matrix) m.multiplySelf(new DOMMatrix(l.matrix))
  m.rotateSelf(l.rotate||0).scaleSelf(l.flipH?-1:1,l.flipV?-1:1).translateSelf(-l.w/2,-l.h/2)
  return m
}
function transformPoint(matrix,x,y){
  const p=matrix.transformPoint({x,y})
  const d=Math.max(.01,p.w)
  return {x:p.x/d,y:p.y/d}
}
function boxCorners(l,parent=new DOMMatrix()){
  const m=parent.multiply(localMatrix(l))
  return [[0,0],[l.w,0],[l.w,l.h],[0,l.h]].map(p=>transformPoint(m,...p))
}
function bounds(points){
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y)
  const x=Math.min(...xs),y=Math.min(...ys)
  return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y}
}
// Keep physical style units with their geometry when changing coordinate
// systems. The input can be a project layer, or a layer with compiled text.
function scaleDetails(layer,k,motion=false){
  if(k===1)return layer
  const result={...layer}
  const lengths=(v,keys)=>{
    if(!v)return
    for(const key of keys) if(v[key]!=null)v[key]*=k
  }
  lengths(result,['radius','blur','backdrop'])
  if(['text','table','chart','formula'].includes(layer.type)){
    result.size=(layer.size||32)*k
    if(layer.type==='table'){
      result.padding=(layer.padding??12)*k
      if(layer.ruleWidth!=null)result.ruleWidth=layer.ruleWidth*k
    }
    lengths(result,['leading','spacing'])
    if(layer.runs)result.runs=layer.runs.map(run=>{
      const r={...run};lengths(r,['size','spacing']);return r
    })
  }
  for(const [key,props] of [['stroke',['width']],['shadow',['x','y','blur']],['glow',['radius']],['reflection',['blur','distance']]]){
    if(layer[key]){
      result[key]={...layer[key]}
      lengths(result[key],props)
    }
  }
  if(layer.textPath)result.textPath={...layer.textPath,d:SvgPath(layer.textPath.d).scale(k).toString()}
  if(layer.textRows){
    const styles=new Map()
    result.textHeight=layer.textHeight*k
    result.textRows=layer.textRows.map(row=>({...row,width:row.width*k,height:row.height*k,size:row.size*k,
      parts:row.parts.map(part=>{
        const s=part.style
        if(!styles.has(s))styles.set(s,{...s,size:s.size*k,spacing:(s.spacing||0)*k})
        return {...part,style:styles.get(s),w:part.w*k}
      })}))
  }
  if(motion&&layerEffects(layer).length)storeEffects(result,layerEffects(layer).map(a=>a.type!=='move'?a:
    a.path?{...a,path:SvgPath(a.path).scale(k).toString()}:{...a,dx:(a.dx??120)*k,dy:(a.dy||0)*k}))
  return result
}
function childrenMatrix(l,parent=new DOMMatrix()){
  return parent.multiply(localMatrix(l)).scale(l.w/(l.viewW||l.w),l.h/(l.viewH||l.h))
}
function compileLayers(input,projectData={},dest={}){
  const warnings=dest.warnings??=[],issues=dest.issues??=[]
  const ids=new Set(),morph=new Map(),paths=new Map()
  function compile(raw,label,depth,autoHeight=false){
    if(depth>32) throw Error('组合嵌套超过 32 层')
    if(!raw||!Object.hasOwn(typeNames,raw.type)) throw Error('不支持此图层类型')
    if(raw.wordArt&&raw.type==='text') raw=expandArt(raw)
    const l={id:label,rotate:0,opacity:1,color:'#202128',size:32,font,align:raw.writingMode==='vertical-rl'?'right':'left',bold:false,...raw}
    if(typeof l.id!=='string'||!l.id||ids.has(l.id)) throw Error('对象 ID 为空或重复')
    ids.add(l.id)
    if(l.name!=null&&typeof l.name!=='string') throw Error('名称应为文字')
    if(l.exportAs!=null&&!['native','image'].includes(l.exportAs))throw Error('对象导出方式应为 native 或 image')
    if(l.href!=null){
      if(l.jump!=null||l.type==='media')throw Error('资料链接与页内跳转或媒体播放不能同时使用')
      l.href=sourceLink(l.href)
      if(!l.href)throw Error('资料链接应为不带账号的完整 HTTPS 网址')
    }
    if(l.morph){
      if(morph.has(l.morph)) throw Error('同一页的平滑切换名称不能重复 '+l.morph+' · '+morph.get(l.morph)+' 和 '+l.id)
      morph.set(l.morph,l.id)
    }
    if(![l.x,l.y,l.w,l.h,l.rotate].every(Number.isFinite)||l.w<=0||l.h<=0) throw Error('请检查位置、尺寸及旋转角度')
    if(l.matrix&&(!Array.isArray(l.matrix)||![6,16].includes(l.matrix.length)||!l.matrix.every(Number.isFinite))) throw Error('变换矩阵有误')
    if(!isColor(l.color)||!unit(l.opacity)||!unit(l.fillOpacity??1)||!isColor(l.accent??'#000000')||!isColor(l.ink??'#000000')) throw Error('请检查颜色或透明度')
    if(l.palette&&(!Array.isArray(l.palette)||!l.palette.every(isColor))) throw Error('图表颜色数组有误')
    if(['chart','table'].includes(l.type)&&(!positive(l.size)||!validFont(l.font))) throw Error('请检查字号或字体')
    if(!checkMotion(l)) throw Error('动效格式有误')
    for(const a of layerEffects(l)){
      if(a.duration>3600000||a.duration<1||effectDuration(a)>2147483647) throw Error('单次动效应为 1 到 3600000 毫秒，含重复的总时长须在计时范围内')
      if(a.duration>60000)warnings.push(layerTitle(l)+' 的单次动效长达 '+(a.duration/1000)+' 秒，请确认时间单位为毫秒')
    }
    if(l.gradient&&!checkGradient(l.gradient)) throw Error('渐变格式有误')
    if(l.stroke&&!checkStroke(l.stroke)) throw Error('描边格式有误')
    if(![l.radius??0,l.blur??0,l.backdrop??0].every(v=>Number.isFinite(v)&&v>=0)) throw Error('圆角或模糊格式有误')
    const g=l.glow,r=l.reflection
    if(g&&(!isColor(g.color)||!positive(g.radius)||!unit(g.opacity??1)||l.type!=='text')) throw Error('文字发光格式有误')
    if(r&&(!unit(r.opacity??1)||!unit(r.length??.6)||r.length===0||![r.distance??0,r.blur??0].every(v=>Number.isFinite(v)&&v>=0)||l.type!=='text')) throw Error('文字倒影格式有误')
    if(l.warp&&(!Object.hasOwn(warpNames,l.warp)||l.type!=='text')) throw Error('文字变形格式有误')
    if(l.textPath&&l.type!=='text') throw Error('路径排版只适用于文字')
    const sh=l.shadow
    if(sh&&(!isColor(sh.color)||![sh.x,sh.y,sh.blur].every(Number.isFinite)||sh.blur<0||!unit(sh.opacity??1))) throw Error('阴影格式有误')
    if(!['normal','screen','overlay','multiply','lighten','darken','difference',undefined].includes(l.blend)) throw Error('不支持此混合模式')
    if(l.flow!=null&&l.type!=='group')throw Error('自动排版 flow 仅适用于组合')
    if(l.type==='group'){
      if(!Array.isArray(l.children)||!positive(l.viewW??l.w)||!positive(l.viewH??l.h)) throw Error('请检查组合与内部尺寸')
      if(l.clipRadii!=null){
        if(!Array.isArray(l.clipRadii)||l.clipRadii.length!==4||!l.clipRadii.every(r=>Array.isArray(r)&&r.length===2&&r.every(v=>Number.isFinite(v)&&v>=0)))
          throw Error('组合的四个裁剪圆角各需要两个非负半径')
        const viewW=l.viewW||l.w,viewH=l.viewH||l.h
        l.clipRadii=boxRadii(viewW,viewH,l.clipRadii)
        l.cut={d:boxContour(viewW,viewH,l.clipRadii).d,viewW,viewH}
      }
      const child=(c,i,auto)=>compile(c,label+'.'+(i+1),depth+1,auto)
      l.children=l.flow!=null?compileFlow(l,projectData,child,warnings):l.children.map((c,i)=>child(c,i)).filter(c=>!c.hidden)
    }
    if(l.exportAs==='image'&&(preserveChildren(l)||l.type==='media'||l.type==='model3d'))throw Error('请保留独立动效、交互、模型、媒体和指定原生导出的子对象，改为逐项转图')
    if(l.pictureFill!=null){
      if(!['text','rect','ellipse','path'].includes(l.type)||!validPhoto(l.pictureFill,projectData)) throw Error('图片填充需要有效的项目图片或内嵌 JPEG、PNG、WebP')
      if(l.gradient) throw Error('请在图片填充与渐变之间选择一种')
      l.resolved=sourceOf(l.pictureFill,projectData)
    }
    if(l.type==='image'){
      if(!validPhoto(l.src,projectData)) throw Error('图片无效，请使用项目图片或内嵌 JPEG、PNG、WebP')
      if(!['cover','contain','fill',undefined].includes(l.fit)||!unit(l.focusX??.5)||!unit(l.focusY??.5)) throw Error('图片填充或裁剪参数有误')
      if(l.crop&&(!['left','top','right','bottom'].every(k=>unit(l.crop[k]))||l.crop.left+l.crop.right>=1||l.crop.top+l.crop.bottom>=1)) throw Error('图片裁剪区域无效')
      l.cut=pictureOutline(l)
      l.resolved=sourceOf(l.src,projectData)
    }
    if(l.type==='webview'){
      webSource(l)
      if(l.jump!=null||l.href!=null)throw Error('网页区域用于交互，请把跳转或链接放在区域外的对象上')
      if(l.poster!=null&&!validPhoto(l.poster,projectData))throw Error('网页封面需要项目图片或内嵌 PNG、JPEG、WebP')
      if(l.w>8192||l.h>8192)throw Error('交互网页的宽高最多为 8192 像素')
      if(!l.poster)warnings.push(layerTitle(l)+' 暂用默认封面，可在网页编辑器中'+(l.url?'选择本地图片':'截取预览'))
      l.resolved=l.poster?sourceOf(l.poster,projectData):webCover(l)
      l.fit='fill'
    }
    if(l.type==='model3d'&&!l.model&&!headphones) throw Error('请嵌入本地 GLB 模型')
    if(l.type==='model3d'&&!['native','poster'].includes(officePreview(l)))throw Error('PowerPoint 三维首帧设置无效')
    if(l.type==='model3d'&&l.model){
      modelAngles(l.model.rotation)
      modelTools.checkLighting(l.model.lighting)
      if(l.model.bake!==undefined)checkModelBake(l.model.bake)
      if(l.model.sourceView!==undefined&&!validModelView(l.model.sourceView))throw Error('三维模型相机或视口无效')
      const renderer=l.model.sourceRenderer
      if(renderer!==undefined&&!validModelRenderer(renderer))throw Error('三维预览的渲染器信息无效')
      const {poster,data,unit,offset}=l.model
      if(!validPhoto(poster)||!/^Z2xURg[A-Za-z0-9+/=]+$/.test(data)||!positive(unit)||!Array.isArray(offset)||offset.length!==3||!offset.every(Number.isSafeInteger)) throw Error('请载入有效 GLB')
    }
    if(l.type==='media'){
      if(!unit(l.volume??.8)||!Number.isFinite(l.mediaDelay??0)||(l.mediaDelay??0)<0||(l.mediaDelay??0)>3600000||
        l.autoplay!=null&&typeof l.autoplay!=='boolean') throw Error('音视频播放参数有误')
      if(!/^data:(audio\/(mpeg|mp3|wav)|video\/mp4);base64,[a-zA-Z0-9+/=]+$/.test(l.src)||!validPhoto(l.poster)) throw Error('请提供内嵌音视频和预览图')
    }
    if(l.type==='path'){
      if(!paths.has(l.d))paths.set(l.d,pathCommands(l.d))
      l.commands=paths.get(l.d)
      if(!positive(l.viewW??l.w)||!positive(l.viewH??l.h)) throw Error('路径画布尺寸无效')
    }
    if(l.type==='line'&&!l.stroke) l.stroke={width:2,color:l.color}
    if(l.type==='line'&&l.from&&l.from===l.to) throw Error('连接线起点和终点应不同')
    if(l.type==='chart')validateChart(l)
    if(l.type==='table')validateTable(l,warnings)
    if(l.type==='formula'){
      if(typeof l.formula!=='string'||!l.formula||!positive(l.size)) throw Error('请输入公式')
      l.math=mathLayout(l.formula,l.size)
    }
    if(l.type==='text'){
      if(!checkText(l)) throw Error('文字格式有误')
      if(vertical(l)&&(l.warp||l.textPath)) throw Error('竖排与字符变形、沿路径排字不能同时使用')
      if(l.runs) l.text=l.runs.map(r=>r.text).join('')
      l.textRows=textRows(l.warp||l.textPath?{...l,wrap:false}:l)
      l.lines=l.textRows.map(row=>row.parts.map(r=>r.text).join(''))
      l.textHeight=l.textRows.reduce((sum,r)=>sum+r.height,0)
      if(autoHeight&&!l.warp&&!l.textPath&&!vertical(l))l.h=flowTextHeight(l,l.textHeight)
      if(l.textPath){
        l.pathParts=pathTextParts(l)
        if(!l.pathParts.length) throw Error('路径上没有可显示的文字')
      }
      const {width,height}=textSize(l)
      if(!l.warp&&!l.textPath&&(height>l.h+1||width>l.w+1)) warnings.push(layerTitle(l)+' 文字可能溢出，文字宽高约 '+Math.ceil(width)+' × '+Math.ceil(height)+' px')
    }
    if(!depth&&!l.bleed){
      const b=bounds(boxCorners(l))
      if(b.x<-.6||b.y<-.6||b.x+b.w>W+.6||b.y+b.h>H+.6) warnings.push(layerTitle(l)+' 超出画布')
    }
    return l
  }
  if(!Array.isArray(input)){issues.push('请提供 layers 数组');return []}
  const result=[]
  input.forEach((raw,i)=>{
    try{
      const layer=compile(raw,'layer-'+(i+1),0)
      if(!layer.hidden) result.push(layer)
    }catch(e){issues.push('第 '+(i+1)+' 层 '+e.message)}
  })
  for(const l of result){
    if(l.type!=='line'||!l.from||!l.to) continue
    const a=result.find(t=>t.id===l.from),b=result.find(t=>t.id===l.to)
    if(!a||!b||a===l||b===l){warnings.push('连接线端点不存在');continue}
    const center=t=>[t.x+t.w/2,t.y+t.h/2]
    let [x1,y1]=center(a),[x2,y2]=center(b)
    if(Math.abs(x2-x1)>=Math.abs(y2-y1)){
      const right=x2>=x1
      x1+=a.w*.5*(right?1:-1);x2-=b.w*.5*(right?1:-1)
      l.startPort=right?3:1;l.endPort=right?1:3
    }else{
      const down=y2>=y1
      y1+=a.h*.5*(down?1:-1);y2-=b.h*.5*(down?1:-1)
      l.startPort=down?2:0;l.endPort=down?0:2
    }
    if(a.type==='ellipse') l.startPort*=2
    if(b.type==='ellipse') l.endPort*=2
    Object.assign(l,{x:Math.min(x1,x2),y:Math.min(y1,y2),w:Math.max(.01,Math.abs(x2-x1)),h:Math.max(.01,Math.abs(y2-y1)),flipH:x1>x2,flipV:y1>y2})
  }
  return result
}
function canvasLayout(s,p){
  const result={type:s.type,bg:s.bg??'#FFFFFF',issues:[],warnings:[]}
  if(!isColor(result.bg)) result.issues.push('背景色应为 #RRGGBB')
  result.layers=compileLayers(s.layers,p,result)
  return result
}
// Resolve rich content to a standard, serializable project without retaining
// browser font metrics, image buffers or parsed path commands.
function editable(l){
  const {resolved,commands,cut,pathParts,textRows,textHeight,lines,math,children,master,flowMetrics,...raw}=l
  return children?{...raw,children:children.map(editable)}:raw
}
function asCanvas(s,i=current,p=project){
  const l=layout(s,i,p)
  if(l.issues.length) throw Error(l.issues.join('\n'))
  const {id,title,notes,transition,direction,duration,advance,advanceOnClick}=s
  return {id,title,notes,transition,direction,duration,advance,advanceOnClick,...(s.interactions?{interactions:structuredClone(s.interactions)}:{}),master:false,type:'canvas',bg:l.bg,layers:l.layers.map(editable)}
}
