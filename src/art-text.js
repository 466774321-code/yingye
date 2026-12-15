// Public presets return regular, editable layer attributes. Inserting or
// applying one never adds an implicit style the user cannot later remove.
const wordArtNames=Object.freeze({
  spectrum:'极光',neon:'霓虹灯管',chrome:'液态铬',outline:'镂空',vintage:'胶印错位',ripple:'潮汐',
  copper:'烫金',mirror:'镜面',chevron:'折角',lift:'起跑',puff:'膨胀',horizon:'地平线'
})
const warpNames=Object.freeze({
  textPlain:'拉伸',textWave1:'波浪',textWave2:'反向波浪',textCurveUp:'上弯',textCurveDown:'下弯',
  textInflate:'膨胀',textDeflate:'收腰',textChevron:'折角',textChevronInverted:'倒折角',
  textSlantUp:'上斜',textSlantDown:'下斜',textFadeUp:'向上渐缩',textFadeDown:'向下渐缩',
  textTriangle:'三角',textTriangleInverted:'倒三角'
})
function wordArt(key,size=96){
  if(!Object.hasOwn(wordArtNames,key)||!(size>0&&Number.isFinite(size))) throw Error('请选择有效的艺术字预设和字号')
  const px=f=>Math.round(f*size*100)/100
  const linear=(angle,...colors)=>({type:'linear',angle,colors})
  const grad=(angle,...stops)=>({type:'linear',angle,stops:stops.map(([at,color])=>({at,color}))})
  const shade=(x,y,blur,color,opacity=1)=>({x:px(x),y:px(y),blur:px(blur),color,opacity})
  const pen=(color,width)=>({color,width:px(width)})
  const presets={
    spectrum:{gradient:linear(112,'#4D7DFF','#954BFC','#FF3D95','#FF9522')},
    neon:{color:'#F4FFFF',stroke:pen('#70F7FF',.012),glow:{radius:px(.16),color:'#00EAFE',opacity:.95},
      shadow:shade(0,0,.34,'#137CFF',.86)},
    chrome:{gradient:grad(180,[0,'#2A3A7F'],[.24,'#7396D9'],[.478,'#F9FFFF'],[.504,'#202748'],[.534,'#3C497D'],[.68,'#AFCEFF'],[.8,'#FFFFFF'],[1,'#7C85CB']),
      stroke:pen('#D7EDFF',.008),shadow:shade(.015,.034,.018,'#394574')},
    outline:{color:'#191923',fillOpacity:0,stroke:{...pen('#2832FF',.021),gradient:linear(100,'#004AFF','#B427F1','#ED276A')}},
    vintage:{color:'#FFE693',stroke:pen('#222037',.022),shadow:shade(.045,.06,0,'#E03428')},
    ripple:{gradient:linear(115,'#0075F0','#0BD0DF'),warp:'textWave1'},
    copper:{gradient:linear(124,'#9D5729','#FDCC7F','#FFEDAE','#A96529','#FADA86'),shadow:shade(.004,.018,.018,'#561813',.65)},
    mirror:{color:'#437BEB',reflection:{distance:px(.04),blur:px(.009),opacity:.48,length:.68}},
    chevron:{color:'#FF5C29',warp:'textChevron'},
    lift:{color:'#EA2540',warp:'textSlantUp',italic:true,shadow:shade(-.032,.048,0,'#381251')},
    puff:{gradient:linear(90,'#EC397F','#F94630','#FFA723'),warp:'textInflate',stroke:pen('#3F1E51',.018)},
    horizon:{gradient:grad(180,[0,'#FFDA34'],[.51,'#FF733E'],[.515,'#D11852'],[.9,'#7320CE']),warp:'textFadeUp'}
  }
  const style=presets[key]
  if((style.gradient||style.stroke)&&!style.warp&&!style.glow) style.warp='textPlain'
  return {bold:true,color:style.gradient?.colors?.[0]||style.gradient?.stops?.[0]?.color||'#191923',...style}
}
function expandArt(l){
  const {wordArt:key,...rest}=l
  return {...wordArt(key,l.size??32),...rest}
}
function applyWordArt(l,key){
  for(const prop of ['gradient','pictureFill','stroke','fillOpacity','shadow','glow','reflection','warp','textPath','italic']) delete l[prop]
  if(key) Object.assign(l,wordArt(key,l.size??32))
  for(const r of l.runs||[]) for(const k of ['color','italic','bold']) delete r[k]
}
if(typeof module==='object'&&module.exports) module.exports={wordArtNames,warpNames,wordArt}

// SVG textPath in the design remains one text field. Each grapheme becomes
// a rotated text shape in one native PPT group, with editing and timing intact.
function pathTextParts(l){
  const curve=l.textPath
  if(!curve||typeof curve.d!=='string'||!unit(curve.start??0)||!unit(curve.end??1)||(curve.start??0)>=(curve.end??1)) throw Error('路径文字的起止范围有误')
  if(l.warp||l.text.includes('\n')) throw Error('路径文字需要单行文字，且不能同时使用文字变形')
  const p=document.createElementNS(svgNS,'path')
  p.setAttribute('d',pathCommands(curve.d).map(cmd=>cmd.join(' ')).join(' '))
  const length=p.getTotalLength()
  if(!(length>0&&Number.isFinite(length))) throw Error('文字路径必须有长度')
  const parts=[]
  let span=0
  for(const {style,text} of l.textRows[0].parts){
    useFont(ctx,style)
    for(const glyph of letters(text)){
      if(parts.length>=512) throw Error('单个文字路径最多支持 512 字')
      const advance=Math.max(.1,ctx.measureText(glyph).width)
      parts.push({glyph,style,advance,center:span+advance/2})
      span+=advance
    }
  }
  const start=length*(curve.start??0),room=length*(curve.end??1)-start
  const k=curve.fit==='natural'?1:room/(span||1)
  const offset=start+(room-span*k)*(l.align==='center'?.5:l.align==='right'?1:0)
  return parts.filter(r=>r.glyph.trim()&&offset+r.center*k>=start&&offset+r.center*k<=start+room).map(({style,glyph,center,advance})=>{
    const d=offset+center*k
    const a=p.getPointAtLength(Math.max(0,d-.5)),b=p.getPointAtLength(Math.min(length,d+.5)),mid=p.getPointAtLength(d)
    const rotate=curve.upright?0:Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI
    const w=Math.max(advance,style.size*1.18),h=style.size*1.26
    const child={...style,type:'text',id:uid(),name:glyph,text:glyph,x:mid.x-w/2,y:mid.y-h/2,w,h,leading:h,
      spacing:0,rotate,align:'center',wrap:false,gradient:l.gradient,pictureFill:l.pictureFill,resolved:l.resolved,stroke:l.stroke,fillOpacity:l.fillOpacity,
      shadow:l.shadow,glow:l.glow,reflection:l.reflection}
    child.textRows=textRows(child)
    child.textHeight=h
    return child
  })
}
// The exported group remains a regular collection of editable PowerPoint
// text shapes. Keep just the curve, spacing and styles in our extension.
// The actual words always come from the native glyphs on import.
const pathSource=Symbol('pathText')
function pathFields(source,names){
  return Object.fromEntries(names.filter(k=>source?.[k]!=null).map(k=>[k,source[k]]))
}
const curveKeys=['d','start','end','fit','upright']
const runKeys=['color','font','bold','italic','underline','size','spacing','opacity']
const pathStyleKeys=[...runKeys,'align','valign','leading','fillOpacity','stroke','gradient','shadow','glow','reflection']
function encodePathText(l){
  if(!l.textPath||l.pathParts.map(c=>c.text).join('')!==l.text.replace(/\s/g,''))return
  const spaces=Array.from(l.text.matchAll(/\s+/g),m=>[m.index,m[0]])
  const runs=l.runs?.map(r=>({length:r.text.length,...pathFields(r,runKeys)}))
  return {v:1,curve:pathFields(l.textPath,curveKeys),style:pathFields(l,pathStyleKeys),spaces,runs}
}
async function pathShapeDigest(group,descriptor){
  // Refuse to collapse changed or reflowed children. Leave the outer
  // offset, rotation, navigation and timing under PowerPoint's control.
  const parts=Array.from(group.children).filter(t=>t.localName!=='nvGrpSpPr')
  const xml=parts.map(t=>xmlSerializer.serializeToString(t)).join('')
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(descriptor+'\n'+xml))
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
}
async function restorePathText(group,nv,b,children,assets){
  const marker=nv.getElementsByTagNameNS(yyNS,'object')[0]
  const descriptor=attr(marker,'curve')
  if(!descriptor||descriptor.length>131072||!globalThis.crypto?.subtle||!children.length)return
  if(children.some(c=>c.type!=='text'||c.animation||c.animations||c.morph||
    c.jump&&c.jump!==b.jump||c.href&&c.href!==b.href))return
  try{
    if(attr(marker,'checksum')!==await pathShapeDigest(group,descriptor))return
    const data=JSON.parse(descriptor)
    if(data.v!==1||!Array.isArray(data.spaces))return
    let text=children.map(c=>c.text).join('')
    for(const [pos,s] of data.spaces){
      if(!Number.isInteger(pos)||pos<0||pos>text.length||typeof s!=='string'||!/^\s+$/.test(s))return
      text=text.slice(0,pos)+s+text.slice(pos)
    }
    const result={...b,...pathFields(data.style,pathStyleKeys),type:'text',text,wrap:false,textPath:pathFields(data.curve,curveKeys)}
    if(children[0].pictureFill)result.pictureFill=children[0].pictureFill
    if(data.runs){
      if(!Array.isArray(data.runs)||data.runs.some(r=>!Number.isInteger(r.length)||r.length<0))return
      let i=0
      result.runs=data.runs.map(r=>({...pathFields(r,runKeys),text:text.slice(i,i+=r.length)}))
      if(i!==text.length)return
    }
    if(compileLayers([result],{assets}).length)return result
  }catch{/* A damaged or unfamiliar extension must not hide any glyph. */}
}
function asPathTextGroup(l){
  return {[pathSource]:l,type:'group',name:layerTitle(l),id:l.id,x:l.x,y:l.y,w:l.w,h:l.h,rotate:l.rotate,opacity:l.opacity,
    matrix:l.matrix,flipH:l.flipH,flipV:l.flipV,children:l.pathParts,animation:l.animation,animations:l.animations,morph:l.morph,jump:l.jump,href:l.href,alt:l.alt||l.text,blur:l.blur}
}
// Warp previews map a tight ink box onto two envelopes. Export writes the
// Office preset, so PowerPoint can reshape the actual letters after editing.
function warpRange(kind,u){
  const v=Math.abs(2*u-1),q=v*v,b=6*u*(1-u)*(1-2*u)
  switch(kind){
    case 'textWave1':return [.125*(1-b),1-.125*(1+b)]
    case 'textWave2':return [.125*(1+b),1-.125*(1-b)]
    case 'textSlantUp':return [(1-u)*.55,1-u*.55]
    case 'textSlantDown':return [u*.55,.45+u*.55]
    case 'textCurveUp':return [.48+.25*u-.73*u*u,.75+.92*u-1.11*u*u]
    case 'textCurveDown':return [.48+.25*(1-u)-.73*(1-u)**2,.75+.92*(1-u)-1.11*(1-u)**2]
    case 'textChevron':return [.25*v,.75+.25*v]
    case 'textChevronInverted':return [.25*(1-v),1-.25*v]
    case 'textInflate':return [.17*q,1-.17*q]
    case 'textDeflate':return [.37*(1-q),1-.37*(1-q)]
    case 'textTriangle':return [.5*v,1]
    case 'textTriangleInverted':return [0,1-.5*v]
    default:return [0,1]
  }
}
const warpedInk=new WeakMap()
function measureInk(l){
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity
  let y=l.valign==='middle'?(l.h-l.textHeight)/2:l.valign==='bottom'?l.h-l.textHeight:0
  for(const row of l.textRows){
    let x=l.align==='center'?(l.w-row.width)/2:l.align==='right'?l.w-row.width:0
    const baseline=y+(row.height-row.size)/2+row.size*.865
    for(const r of row.parts){
      useFont(ctx,r.style)
      const m=ctx.measureText(r.text)
      minX=Math.min(minX,x-m.actualBoundingBoxLeft)
      maxX=Math.max(maxX,x+m.actualBoundingBoxRight)
      minY=Math.min(minY,baseline-m.actualBoundingBoxAscent)
      maxY=Math.max(maxY,baseline+Math.max(m.actualBoundingBoxDescent,r.style.underline?r.style.size*.14:-Infinity))
      x+=r.w
    }
    y+=row.height
  }
  return {left:minX,top:minY,w:maxX-minX,h:maxY-minY}
}
function paintWarp(c,l){
  const k=Math.min(2,Math.max(.65,Math.hypot(c.getTransform().a,c.getTransform().b)*1.3),3600/Math.max(l.w,l.h))
  let ink=warpedInk.get(l.textRows)
  if(!ink||ink.w!==l.w||ink.h!==l.h||ink.warp!==l.warp||ink.k<k*.96){
    const box=measureInk(l)
    if(!(box.w>0&&box.h>0))return
    ink={w:l.w,h:l.h,k,warp:l.warp,box}
    if(l.warp!=='textPlain'){
      const pad=(l.stroke?.width||0)*.55+1
      const w=box.w+pad*2,h=box.h+pad*2
      const s=Math.min(2.5,4096/Math.max(w,h),Math.max(1,k*Math.max(l.w/w,l.h/h)))
      const src=canvasOf(w*s,h*s),a=src.getContext('2d')
      a.scale(src.width/w,src.height/h);a.translate(pad-box.left,pad-box.top)
      paintTextRuns(a,l)
      const target=canvasOf(l.w*k,l.h*k),b=target.getContext('2d')
      if(['textFadeUp','textFadeDown'].includes(l.warp)){
        const step=src.height/target.height
        for(let j=0;j<target.height;j++){
          const inset=.25*(l.warp==='textFadeUp'?1-j/target.height:j/target.height)
          b.drawImage(src,0,j*step,src.width,step,inset*target.width,j,(1-2*inset)*target.width,1)
        }
      }else{
        const step=src.width/target.width
        for(let i=0;i<target.width;i++){
          const [t,v]=warpRange(l.warp,(i+.5)/target.width)
          b.drawImage(src,i*step,0,step,src.height,i,t*target.height,1,(v-t)*target.height)
        }
      }
      ink.target=target
    }
    warpedInk.set(l.textRows,ink)
  }
  if(ink.target)c.drawImage(ink.target,0,0,l.w,l.h)
  else{
    const box=ink.box
    c.save()
    c.scale(l.w/box.w,l.h/box.h);c.translate(-box.left,-box.top)
    paintTextRuns(c,l)
    c.restore()
  }
}
function paintReflection(c,l,draw){
  const r=l.reflection
  const k=Math.min(2,4096/Math.max(l.w,l.h))
  const pad=l.size*.3+(l.stroke?.width||0)
  const piece=canvasOf((l.w+2*pad)*k,l.h*k),s=piece.getContext('2d')
  s.save();s.scale(k,k);s.translate(pad,l.h);s.scale(1,-1)
  draw(s,l);s.restore()
  s.globalCompositeOperation='destination-in'
  const fade=s.createLinearGradient(0,0,0,piece.height*(r.length??.6))
  fade.addColorStop(0,cssColor('#FFFFFF',r.opacity??.5));fade.addColorStop(1,'#FFFFFF00')
  s.fillStyle=fade;s.fillRect(0,0,piece.width,piece.height)
  c.save()
  c.shadowColor='transparent'
  if(r.blur) c.filter='blur('+r.blur*Math.hypot(c.getTransform().a,c.getTransform().b)+'px)'
  c.drawImage(piece,-pad,l.h+(r.distance??0),l.w+2*pad,l.h)
  c.restore()
}
function paintText(c,l){
  const draw=l.warp?paintWarp:paintTextRuns
  if(l.reflection) paintReflection(c,l,draw)
  if(l.glow){
    const g=l.glow
    const blur=g.radius*.53*Math.hypot(c.getTransform().a,c.getTransform().b)
    const glow='drop-shadow(0px 0px '+blur+'px '+cssColor(g.color,g.opacity)+')'
    c.filter=(c.filter==='none'?'':c.filter+' ')+glow
  }
  draw(c,l)
}
