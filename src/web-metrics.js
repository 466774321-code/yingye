// Snapshot geometry while the local, sanitized tree is still mounted.
// Values are slide-relative CSS pixels before transforms, with no source HTML.
function cssFamilies(style){
  return cssParts(style.fontFamily).map(s=>s.trim().replace(/^['"]|['"]$/g,'')).filter(validFont).slice(0,16)
}
function webSourceBoxes(sourceMap,origin,transforms){
  const pin=r=>({x:r.left-origin.left,y:r.top-origin.top,w:r.width,h:r.height})
  const range=document.createRange()
  for(const [el,info] of sourceMap){
    const style=getComputedStyle(el)
    if(style.display==='none')continue
    info.box=pin(el.getBoundingClientRect())
    const spec=transforms.get(el)
    if(spec){
      const {m,ox,oy}=spec
      info.transform={origin:[ox,oy],matrix:m.is2D?[m.a,m.b,m.c,m.d,m.e,m.f]:Array.from(m.toFloat64Array())}
    }
    if(el.localName==='svg'||![...el.childNodes].some(t=>t.nodeType===3&&t.data.trim()))continue
    info.font={families:cssFamilies(style),size:parseFloat(style.fontSize),weight:style.fontWeight,style:style.fontStyle,
      spacing:parseFloat(style.letterSpacing)||0,leading:parseFloat(style.lineHeight)||null}
    info.flow={whiteSpace:style.whiteSpace,wordBreak:style.wordBreak,overflowWrap:style.overflowWrap,writingMode:style.writingMode}
    info.lines=[]
    for(const child of el.childNodes)if(child.nodeType===3){
      range.selectNodeContents(child)
      for(const r of range.getClientRects())if(r.width&&r.height)info.lines.push(pin(r))
    }
  }
}
function cssTransformedText(value,mode){
  if(mode==='uppercase')return value.toUpperCase()
  if(mode==='lowercase')return value.toLowerCase()
  if(mode==='capitalize')return value.replace(/(^|\s)(\p{L})/gu,(_,gap,letter)=>gap+letter.toUpperCase())
  return value
}
// Keep the logical text (including author-entered newlines) separate from
// visual line boundaries. Only multi-line runs need per-grapheme inspection.
function measuredText(el,origin,info,warn){
  const range=document.createRange(),runs=[],breaks=[],lines=[]
  const vertical=getComputedStyle(el).writingMode.startsWith('vertical')
  let prior=null,total=0,limit=24000,hasSpace=true,hasNewline=true,hasTab=false,keepSpaces=false
  const sameLine=(a,b)=>Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>.35*Math.min(a.height,b.height)
  function rect(r){
    if(!r||!r.width||!r.height||vertical)return
    const next=!prior||!sameLine(prior,r)
    if(next){
      if(prior&&total>0&&!hasNewline&&breaks.at(-1)!==total)breaks.push(total)
      lines.push({x:r.left-origin.left,y:r.top-origin.top,w:r.width,h:r.height})
    }else{
      const line=lines.at(-1),x=r.left-origin.left,y=r.top-origin.top
      line.w=Math.max(line.x+line.w,x+r.width)-Math.min(line.x,x)
      line.h=Math.max(line.y+line.h,y+r.height)-Math.min(line.y,y)
      line.x=Math.min(line.x,x);line.y=Math.min(line.y,y)
    }
    prior=r
  }
  function collect(element){
    const st=getComputedStyle(element)
    if(st.display==='none')return
    const keep=['pre','pre-wrap','break-spaces'].includes(st.whiteSpace),newlines=keep||st.whiteSpace==='pre-line'
    keepSpaces||=keep
    for(const child of element.childNodes){
      if(child.nodeType===1){
        if(child.tagName==='BR'){
          runs.push({text:'\n'})
          total++;prior=null;hasNewline=hasSpace=true
        }else collect(child)
        continue
      }
      if(child.nodeType!==3||!child.data)continue
      range.selectNodeContents(child)
      const rects=Array.from(range.getClientRects()).filter(r=>r.height&&r.width)
      const split=rects.some(r=>!sameLine(r,rects[0]))||child.data.includes('\n')&&newlines
      let text=''
      function append(value,r){
        if(!keep){
          value=value.replace(newlines?/[\t\f \r]+/g:/[\t\f \r\n]+/g,' ')
          if(hasSpace)value=value.replace(/^ +/,'')
        }
        if(!value)return
        if(value==='\n'&&newlines)prior=null
        else if(r)rect(r)
        if(value.includes('\t'))hasTab=true
        if(st.textTransform!=='capitalize'||hasSpace||value.length>1)value=cssTransformedText(value,st.textTransform)
        text+=value;total+=value.length
        hasNewline=value.endsWith('\n')
        hasSpace=hasNewline||!keep&&value.endsWith(' ')
      }
      if(split&&!vertical&&(limit-=child.length)>=0){
        let at=0
        for(const ch of letters(child.data)){
          range.setStart(child,at)
          at+=ch.length
          range.setEnd(child,at)
          append(ch,range.getClientRects()[0])
        }
      }else append(child.data,rects[0])
      if(text)runs.push({text,...cssType(st)})
    }
  }
  collect(el)
  if(!keepSpaces&&runs.length)runs.at(-1).text=runs.at(-1).text.replace(/[ \t\r\f]+$/,'')
  if(hasTab)warn('预格式化制表符宽度可能随放映软件变化')
  if(limit<0)warn('单个文本框超过逐字测量上限，使用画布折行')
  if(info&&lines.length&&limit>=0)info.lines=lines
  return {runs,text:runs.map(r=>r.text).join(''),breaks:limit<0||vertical?null:breaks,keepSpaces}
}
// Invalidate browser hints on edits to text, style, dimensions or fonts.
// This inexpensive stamp is only for layout caching, never for file identity.
function wrapKey(t){
  let stamp=0
  const update=s=>{for(let i=0;i<s.length;i++)stamp=(Math.imul(stamp,31)+s.charCodeAt(i))|0}
  for(const r of [t,...t.runs||[]]){
    update(JSON.stringify([r.size,r.font,r.fallbacks,r.spacing,r.bold,r.italic]))
    update(r.text||'')
  }
  return [t.w,t.wrap,t.wordBreak,stamp].join('/')
}
function measuredRows(t){
  const hint=t.webWrap
  if(!Array.isArray(hint?.at)||hint.key!==wrapKey(t)||t.warp||t.textPath)return
  if(hint.at.some((v,i,a)=>!Number.isInteger(v)||v<1||v>=t.text.length||t.text[v]==='\n'||t.text[v-1]==='\n'||v<=(a[i-1]||0)))return
  let position=0,line=0,parts=[],max=0
  const rows=[]
  function flush(){
    if(!hint.keep)while(parts.length){
      const last=parts.at(-1)
      last.text=last.text.replace(/ +$/,'')
      if(last.text)break
      parts.pop()
    }
    const size=max||t.size
    let width=0
    for(const part of parts){
      useFont(ctx,part.style)
      part.w=ctx.measureText(part.text).width
      width+=part.w
    }
    rows.push({parts,width,size,height:t.leading||size*1.32})
    parts=[];max=0
  }
  for(const run of t.runs||[{text:t.text}]){
    const style=textStyle(t,run)
    let cursor=0
    while(cursor<run.text.length){
      if(position===hint.at[line]){line++;flush()}
      const n=run.text.indexOf('\n',cursor)
      const end=Math.min(n<0?run.text.length:n,cursor+((hint.at[line]??Infinity)-position))
      if(end>cursor){
        const text=run.text.slice(cursor,end)
        parts.push({text,style})
        max=Math.max(max,style.size)
        position+=end-cursor;cursor=end
      }
      if(cursor===n){flush();position++;cursor++}
    }
  }
  flush()
  return rows
}
