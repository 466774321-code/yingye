// Small deterministic math grammar, shared by preview and Office Math.
// Unknown commands fail validation instead of silently changing the equation.
function mathLayout(source,size){
  const symbols={alpha:'α',beta:'β',gamma:'γ',lambda:'λ',tau:'τ',rho:'ρ',phi:'φ',nu:'ν',omega:'ω',epsilon:'ε',eta:'η',Omega:'Ω',propto:'∝',in:'∈',simeq:'≃',partial:'∂',nabla:'∇',ln:'ln',log:'log',exp:'exp',sin:'sin',cos:'cos',tan:'tan',theta:'θ',pi:'π',Delta:'Δ',sigma:'σ',mu:'μ',infty:'∞',times:'×',le:'≤',ge:'≥',cdot:'·',sum:'∑',int:'∫',pm:'±',approx:'≈',neq:'≠',rightarrow:'→',leq:'≤',geq:'≥',delta:'δ',xi:'ξ',Phi:'Φ',Sigma:'Σ',ldots:'…',cdots:'⋯',lvert:'|',rvert:'|',vert:'|',max:'max',min:'min',prod:'∏'}
  const tokens=source.match(/\\[a-zA-Z]+|./gu)||[]
  let pos=0
  function group(s,braces=false,depth=0){
    if(depth>32) throw Error('公式嵌套过深')
    const items=[]
    function atom(n){
      const t=tokens[pos++]
      if(!t||t==='}') throw Error('公式缺少参数')
      if(t==='{') return group(n,true,depth+1)
      if(t==='\\frac'){
        const top=atom(n*.8),bottom=atom(n*.8)
        return {op:'frac',top,bottom,w:Math.max(top.w,bottom.w)+n*.2,up:top.up+top.down+n*.35,down:bottom.up+bottom.down}
      }
      if(t==='\\sqrt'){
        const v=atom(n)
        return {op:'sqrt',v,w:v.w+n*.72,up:v.up+n*.12,down:v.down}
      }
      const text=t.startsWith('\\')?symbols[t.slice(1)]:t
      if(!text||typeof text!=='string') throw Error('暂不支持公式命令 '+t)
      ctx.font=n+'px "Cambria Math",serif';ctx.letterSpacing='0px'
      return {op:'text',text,w:ctx.measureText(text).width,up:n*.8,down:n*.2}
    }
    while(pos<tokens.length&&tokens[pos]!=='}'){
      let v=atom(s)
      while(['_','^'].includes(tokens[pos])){
        const sup=tokens[pos++]==='^'
        const expr=atom(s*.65)
        if(v.op===(sup?'sSub':'sSup')){
          const upper=sup?expr:v.expr,lower=sup?v.expr:expr
          v={op:'sSubSup',v:v.v,upper,lower,w:v.v.w+Math.max(upper.w,lower.w),
            up:Math.max(v.v.up,s*.53+upper.up),down:Math.max(v.v.down,s*.32+lower.down)}
        }else v={op:sup?'sSup':'sSub',v,expr,w:v.w+expr.w,up:sup?Math.max(v.up,s*.5+expr.up):v.up,down:sup?v.down:Math.max(v.down,s*.28+expr.down)}
      }
      items.push(v)
    }
    if(braces?tokens[pos++]!=='}':pos<tokens.length) throw Error('请检查公式中的花括号')
    return {op:'group',items,w:items.reduce((sum,v)=>sum+v.w,0),up:Math.max(s*.8,...items.map(v=>v.up)),down:Math.max(s*.2,...items.map(v=>v.down))}
  }
  return group(size)
}
function paintMath(c,l){
  const root=l.math
  c.strokeStyle=c.fillStyle=l.color
  const scale=Math.min(1,l.w/(root.w||1),l.h/(root.up+root.down))
  c.translate((l.w-root.w*scale)/2,(l.h+(root.up-root.down)*scale)/2)
  c.scale(scale,scale)
  function draw(v,x,y,s){
    c.font=s+'px "Cambria Math",serif'
    c.lineWidth=Math.max(1,.046*s)
    if(v.op==='text') return c.fillText(v.text,x,y)
    if(v.op==='group') return v.items.forEach(t=>{draw(t,x,y,s);x+=t.w})
    if(v.op==='frac'){
      c.fillRect(x,y-.23*s,v.w,c.lineWidth)
      draw(v.top,x+(v.w-v.top.w)/2,y-.35*s-v.top.down,s*.8)
      draw(v.bottom,x+(v.w-v.bottom.w)/2,y+v.bottom.up,s*.8)
    }else if(v.op==='sqrt'){
      c.beginPath();c.moveTo(x,y-.3*s);c.lineTo(x+s*.2,y-.4*s);c.lineTo(x+.4*s,y+v.down);c.lineTo(x+.65*s,y-v.up);c.lineTo(x+v.w,y-v.up);c.stroke()
      draw(v.v,x+s*.72,y,s)
    }else if(v.op==='sSubSup'){
      draw(v.v,x,y,s)
      draw(v.upper,x+v.v.w,y-s*.53,s*.65)
      draw(v.lower,x+v.v.w,y+s*.32,s*.65)
    }else{
      draw(v.v,x,y,s)
      draw(v.expr,x+v.v.w,y+(v.op==='sSup'?-.5:.28)*s,s*.65)
    }
  }
  draw(root,0,0,l.size)
}
function mathXML(l){
  function emit(n){
    if(n.op==='group') return n.items.map(emit).join('')
    if(n.op==='text') return '<m:r><a:rPr sz="'+clamp(Math.round(l.size*75),100,400000)+'">'+solid(l.color)+'<a:latin typeface="Cambria Math"/></a:rPr><m:t>'+xmlEscape(n.text)+'</m:t></m:r>'
    if(n.op==='frac') return '<m:f><m:num>'+emit(n.top)+'</m:num><m:den>'+emit(n.bottom)+'</m:den></m:f>'
    if(n.op==='sqrt') return '<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>'+emit(n.v)+'</m:e></m:rad>'
    if(n.op==='sSubSup')return '<m:sSubSup><m:e>'+emit(n.v)+'</m:e><m:sub>'+emit(n.lower)+'</m:sub><m:sup>'+emit(n.upper)+'</m:sup></m:sSubSup>'
    const tag=n.op==='sSup'?'sup':'sub'
    return '<m:'+n.op+'><m:e>'+emit(n.v)+'</m:e><m:'+tag+'>'+emit(n.expr)+'</m:'+tag+'></m:'+n.op+'>'
  }
  return '<p:txBody><a:bodyPr anchor="ctr" lIns="0" tIns="0" rIns="0" bIns="0"/><a:lstStyle/><a:p><a:pPr algn="ctr"/>'+
    '<a14:m xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main">'+
    '<m:oMathPara xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><m:oMath>'+emit(l.math)+'</m:oMath></m:oMathPara></a14:m>'+
    '<a:endParaRPr lang="en-US" sz="'+clamp(Math.round(l.size*75),100,400000)+'"/></a:p></p:txBody>'
}
