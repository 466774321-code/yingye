function modelInfo(layer){
  return layer.model || headphones
}
function nativeModel(pic,layer,relation){
  const info=modelInfo(layer)
  const {unit,offset,rotation,lighting}=info
  const id=pic.match(/<p:cNvPr id="(\d+)"/)[1]
  const raster=pic.match(/r:embed="([^"]+)"/)[1]
  const geometry=pic.match(/<a:xfrm[^>]*>[\s\S]*?<\/a:xfrm>/)[0].replaceAll('a:xfrm','p:xfrm')
  const ext=geometry.match(/<a:ext [^>]+\/>/)[0]
  let model=modelXML.replace('rId2',relation).replace('rId3',raster)
    .replace(/<a:ext [^>]+\/>/,ext)
  if(officePreview(layer)==='native'){
    model=model.replace(/<am3d:raster\b[^>]*>[\s\S]*?<\/am3d:raster>/,'')
  }else if(unit){
    const {name,version}=info.sourceRenderer??{name:'Yingye',version:'1.0'}
    model=model.replace(/<am3d:raster [^>]*>/,()=>'<am3d:raster rName="'+xmlEscape(name)+'" rVer="'+xmlEscape(version)+'">')
  }
  if(lighting&&lighting!=='classic')model=model.replace(/<am3d:ambientLight>[\s\S]*<\/am3d:ptLight>/,officeRigXML(lighting))
  if(unit){
    const [dx,dy,dz]=offset
    model=model.replace(/<am3d:meterPerModelUnit [^>]*\/>/,'<am3d:meterPerModelUnit n="'+Math.max(1,Math.round(unit*1000000))+'" d="1000000"/>')
      .replace(/<am3d:preTrans [^>]*\/>/,'<am3d:preTrans dx="'+dx+'" dy="'+dy+'" dz="'+dz+'"/>')
  }
  if(rotation){
    const {x,y,z}=modelAngles(rotation)
    model=model.replace('<am3d:rot/>','<am3d:rot ax="'+Math.round(x*60000)+'" ay="'+Math.round(y*60000)+'" az="'+Math.round(z*60000)+'"/>')
  }
  // Object mode asks Office to refit the visible mesh on rotation. Keep
  // the authored window and camera together, including its transparent rim.
  const view=modelView(info),height=Number(ext.match(/cy="(\d+)"/)[1])
  const viewport=view.mode==='window'?'<am3d:winViewport/>':
    '<am3d:objViewport viewportSz="'+modelViewportSize(view,height)+'"/>'
  model=model.replace(/<am3d:objViewport [^>]*\/>/,viewport)
    .replace(/<am3d:camera><am3d:pos [^>]*\/>/,'<am3d:camera><am3d:pos x="0" y="0" z="'+view.z+'"/>')
    .replace(/<am3d:perspective [^>]*\/>/,'<am3d:perspective fov="'+view.fov+'"/>')
  const ns='http://schemas.microsoft.com/office/drawing/2017/model3d'
  return `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:am3d="${ns}" Requires="am3d"><p:graphicFrame><p:nvGraphicFramePr>${nameXML(layer,id)}<p:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${geometry}<a:graphic><a:graphicData uri="${ns}">${model}</a:graphicData></a:graphic></p:graphicFrame></mc:Choice><mc:Fallback>${pic}</mc:Fallback></mc:AlternateContent>`
}
// PptxGenJS owns the package, charts and embedded workbooks. We write the
// DrawingML for editable slide objects, which also gives each a stable target.
const xmlEscape=value=>String(value).replace(/[\0-\x08\x0B\x0C\x0E-\x1F]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;')
const emu=v=>Math.round(v*9525)
const pct=v=>Math.round(clamp(v)*100000)
const rot=v=>Math.round((v%360+360)%360*60000)
const mainA='http://schemas.openxmlformats.org/drawingml/2006/main'
const mainP='http://schemas.openxmlformats.org/presentationml/2006/main'
const yyNS='urn:yingye:identity:1'
const yyExtension='{BC79DE76-94AA-4DB3-AC71-B3CEECED0549}'
const relNS='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const mcNS='http://schemas.openxmlformats.org/markup-compatibility/2006'
const xmlSerializer=new XMLSerializer()
function xmlDoc(xml){
  const doc=new DOMParser().parseFromString(xml,'application/xml')
  if(doc.getElementsByTagName('parsererror').length) throw Error('XML 格式有误 '+doc.getElementsByTagName('parsererror')[0].textContent.slice(0,160))
  return doc
}
function srgb(color,opacity=1){
  const alpha=opacity<1?'<a:alpha val="'+pct(opacity)+'"/>':''
  return '<a:srgbClr val="'+color.slice(1).toUpperCase()+'">'+alpha+'</a:srgbClr>'
}
function solid(color,opacity=1){
  return opacity<=0?'<a:noFill/>':'<a:solidFill>'+srgb(color,opacity)+'</a:solidFill>'
}
function fillXML(l,opacity,imageId){
  opacity*=l.fillOpacity??1
  if(!opacity) return '<a:noFill/>'
  if(imageId)return '<a:blipFill rotWithShape="1"><a:blip r:embed="'+imageId+'">'+
    (opacity<1?'<a:alphaModFix amt="'+pct(opacity)+'"/>':'')+'</a:blip><a:stretch><a:fillRect/></a:stretch></a:blipFill>'
  const g=l.gradient
  if(!g) return solid(l.color,opacity)
  const stops=gradientStops(g).map(s=>'<a:gs pos="'+pct(s.at)+'">'+srgb(s.color,(s.opacity??1)*opacity)+'</a:gs>').join('')
  const x=pct(g.cx??.5),y=pct(g.cy??.5)
  const mode=g.type==='radial'?'<a:path path="circle"><a:fillToRect l="'+x+'" t="'+y+'" r="'+(100000-x)+'" b="'+(100000-y)+'"/></a:path>':
    '<a:lin ang="'+rot((g.angle??180)-90)+'" scaled="0"/>'
  return '<a:gradFill rotWithShape="1"><a:gsLst>'+stops+'</a:gsLst>'+mode+'</a:gradFill>'
}
function strokeXML(l,a){
  const s=l.stroke
  if(!s?.width) return '<a:ln><a:noFill/></a:ln>'
  const cap=({butt:'flat',square:'sq'})[s.cap]||'rnd'
  return '<a:ln w="'+emu(s.width)+'" cap="'+cap+'"'+(s.align==='inside'?' algn="in"':'')+'>'+fillXML(s,a*(s.opacity??1))+
    '<a:prstDash val="'+(s.dash||'solid')+'"/><a:round/>'+(l.type==='line'&&l.arrow!==false?'<a:tailEnd type="triangle"/>':'')+'</a:ln>'
}
function effectsXML(l,a){
  const s=l.shadow
  const blur=l.blur?'<a:blur rad="'+emu(l.blur)+'" grow="1"/>':''
  const shade=s?'<a:outerShdw blurRad="'+emu(s.blur)+'" dist="'+emu(Math.hypot(s.x,s.y))+'" dir="'+rot(Math.atan2(s.y,s.x)*180/Math.PI)+'" algn="ctr" rotWithShape="0">'+srgb(s.color,a*(s.opacity??1))+'</a:outerShdw>':''
  const g=l.glow,r=l.reflection
  const glow=g?'<a:glow rad="'+emu(g.radius)+'">'+srgb(g.color,a*(g.opacity??1))+'</a:glow>':''
  const mirror=r?'<a:reflection blurRad="'+emu(r.blur||0)+'" stA="'+pct(a*(r.opacity??.5))+'" stPos="0" endA="0" endPos="'+pct(r.length??.6)+'" dist="'+emu(r.distance||0)+'" dir="5400000" fadeDir="5400000" sy="-100000" algn="bl" rotWithShape="0"/>':''
  return blur||shade||glow||mirror?'<a:effectLst>'+blur+glow+shade+mirror+'</a:effectLst>':''
}
function flatGeometry(l){
  const w=Math.max(1,emu(l.viewW||l.w)),h=Math.max(1,emu(l.viewH||l.h))
  const tag={M:'moveTo',L:'lnTo',C:'cubicBezTo',Q:'quadBezTo',Z:'close'}
  const path=l.commands.map(([cmd,...args])=>{
    if(cmd==='Z') return '<a:close/>'
    let parts=''
    for(let i=0;i<args.length;i+=2) parts+='<a:pt x="'+emu(args[i])+'" y="'+emu(args[i+1])+'"/>'
    return '<a:'+tag[cmd]+'>'+parts+'</a:'+tag[cmd]+'>'
  }).join('')
  return '<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="l" t="t" r="r" b="b"/><a:pathLst><a:path w="'+w+'" h="'+h+'">'+path+'</a:path></a:pathLst></a:custGeom>'
}
function geometryXML(l){
  if(l.cut)return flatGeometry(l.cut)
  if(l.type==='path') return flatGeometry(l)
  const name=l.type==='ellipse'||l.mask==='ellipse'?'ellipse':l.type==='line'?'line':l.radius?'roundRect':'rect'
  const adj=name==='roundRect'?'<a:gd name="adj" fmla="val '+pct(Math.min(.5,l.radius/Math.min(l.w,l.h)))+'"/>':''
  return '<a:prstGeom prst="'+name+'"><a:avLst>'+adj+'</a:avLst></a:prstGeom>'
}
function transformXML(l,group=false){
  return '<a:xfrm'+(l.rotate?' rot="'+rot(l.rotate)+'"':'')+(l.flipH?' flipH="1"':'')+(l.flipV?' flipV="1"':'')+'>'+
    '<a:off x="'+emu(l.x)+'" y="'+emu(l.y)+'"/><a:ext cx="'+Math.max(1,emu(l.w))+'" cy="'+Math.max(1,emu(l.h))+'"/>'+
    (group?'<a:chOff x="0" y="0"/><a:chExt cx="'+Math.max(1,emu(l.viewW||l.w))+'" cy="'+Math.max(1,emu(l.viewH||l.h))+'"/>':'')+'</a:xfrm>'
}
function nameXML(l,id,link=''){
  const name=l.morph?'!!'+l.morph:layerTitle(l)||l.id
  return '<p:cNvPr id="'+id+'" name="'+xmlEscape(name)+'"'+(l.alt?' descr="'+xmlEscape(l.alt)+'"':'')+'>'+link+'</p:cNvPr>'
}
function textXML(l,opacity,imageId){
  const vert=vertical(l)
  const algn=vert?({middle:'ctr',bottom:'r'})[l.valign]||'l':({center:'ctr',right:'r'})[l.align]||'l'
  const anchor=vert?({center:'ctr',left:'b'})[l.align]||'t':({middle:'ctr',bottom:'b'})[l.valign]||'t'
  function run({style:s,text}){
    const family=xmlEscape(s.font)
    const attrs=' lang="zh-CN" altLang="en-US" sz="'+clamp(Math.round(s.size*75),100,400000)+'" b="'+Number(!!s.bold)+'" i="'+Number(!!s.italic)+'" spc="'+Math.round((s.spacing||0)*75)+'"'+(s.underline?' u="sng"':'')
    return '<a:r><a:rPr'+attrs+'>'+(l.stroke?strokeXML(l,opacity):'')+
      fillXML({...l,color:s.color},opacity*s.opacity,imageId)+effectsXML({glow:l.warp?null:l.glow,reflection:l.reflection},opacity*s.opacity)+'<a:latin typeface="'+family+'"/><a:ea typeface="'+family+'"/><a:cs typeface="'+family+'"/></a:rPr><a:t>'+xmlEscape(text)+'</a:t></a:r>'
  }
  const rows=l.writingMode==='vertical-lr'?l.textRows.slice().reverse():l.textRows
  const body=rows.map(row=>{
    const props='<a:pPr algn="'+algn+'"><a:lnSpc><a:spcPts val="'+Math.round(row.height*75)+'"/></a:lnSpc><a:spcBef><a:spcPts val="0"/></a:spcBef><a:spcAft><a:spcPts val="0"/></a:spcAft><a:buNone/></a:pPr>'
    const parts=[]
    for(const r of row.parts){
      if(vert&&parts.length&&parts.at(-1).style===r.style) parts.at(-1).text+=r.text
      else parts.push({...r})
    }
    return '<a:p>'+props+parts.map(run).join('')+'<a:endParaRPr lang="zh-CN" sz="'+clamp(Math.round(row.size*75),100,400000)+'"/></a:p>'
  }).join('')
  const warp=l.warp?'<a:prstTxWarp prst="'+l.warp+'"><a:avLst/></a:prstTxWarp>':''
  // Give readers without vertical paragraph alignment the common top gap.
  // A conforming reader still uses algn for shorter columns.
  const gap=vert?Math.max(0,l.h-textSize(l).height):0
  const top=l.valign==='middle'?gap/2:l.valign==='bottom'?gap:0
  const bottom=l.valign==='middle'?top:0
  const ext=vert&&(top||l.writingMode==='vertical-lr')?'<a:extLst><a:ext uri="{B78CF673-806E-43CC-9594-A44A64539B3A}"><yy:columns xmlns:yy="urn:yingye:layout" order="'+(l.writingMode==='vertical-lr'?'lr':'rl')+'" top="'+emu(top)+'" bottom="'+emu(bottom)+'"/></a:ext></a:extLst>':''
  return '<p:txBody><a:bodyPr'+(vert?' vert="eaVert"':'')+' wrap="none" lIns="0" tIns="'+emu(top)+'" rIns="0" bIns="'+emu(bottom)+'" anchor="'+anchor+'">'+warp+'<a:noAutofit/>'+ext+'</a:bodyPr><a:lstStyle/>'+body+'</p:txBody>'
}
function shapeXML(l,id,a,imageId){
  const nv=nameXML(l,id)
  const xf=transformXML(l),geo=geometryXML(l),fx=effectsXML(l.type==='text'?{blur:l.blur,shadow:l.shadow,glow:l.warp?l.glow:null}:l,a)
  if(l.type==='text'||l.type==='formula'){
    const body=l.type==='text'?textXML(l,a,imageId):mathXML(l)
    return '<p:sp><p:nvSpPr>'+nv+'<p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>'+xf+geo+'<a:noFill/><a:ln><a:noFill/></a:ln>'+fx+'</p:spPr>'+body+'</p:sp>'
  }
  return '<p:sp><p:nvSpPr>'+nv+'<p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>'+xf+geo+fillXML(l,a,imageId)+strokeXML(l,a)+fx+'</p:spPr></p:sp>'
}
function lineXML(l,id,a,ids){
  const st=ids.get(l.from),en=ids.get(l.to)
  const refs=st&&en?'<a:stCxn id="'+st+'" idx="'+(l.startPort??0)+'"/><a:endCxn id="'+en+'" idx="'+(l.endPort??0)+'"/>':''
  return '<p:cxnSp><p:nvCxnSpPr>'+nameXML(l,id)+'<p:cNvCxnSpPr>'+refs+'</p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr><p:spPr>'+
    transformXML(l)+geometryXML(l)+strokeXML(l,a)+effectsXML(l,a)+'</p:spPr></p:cxnSp>'
}
function tableXML(l,id,opacity=1){
  const {widths,rows,padding,accent}=tableGrid(l)
  const grid='<a:tblGrid>'+widths.map(w=>'<a:gridCol w="'+emu(w)+'"/>').join('')+'</a:tblGrid>'
  function border(side,width=0){
    const fill=width?solid(accent,opacity)+'<a:prstDash val="solid"/>':'<a:noFill/>'
    return '<a:ln'+side+' w="'+emu(width)+'">'+fill+'</a:ln'+side+'>'
  }
  const fontName=xmlEscape(l.font)
  // A table cell has rich text, but no built-in numeric type in DrawingML.
  // Mark the individual cell so that a moved row carries its types with it.
  const numberTag='<a:extLst><a:ext uri="'+yyExtension+'"><yy:number xmlns:yy="'+yyNS+'"/></a:ext></a:extLst>'
  const body=rows.map((row,i)=>{
    const borders=border('L')+border('R')+border('T',row.top)+border('B',row.bottom)
    const cells=row.cells.map((cell,j)=>{
      const type=typeof l.rows[i][j]==='number'?numberTag:''
      const align=({center:'ctr',right:'r'})[cell.align]||'l'
      const style='<a:rPr lang="zh-CN" sz="'+clamp(Math.round(l.size*75),100,400000)+'" b="'+Number(cell.bold)+'">'+solid(cell.color,opacity)+
        '<a:latin typeface="'+fontName+'"/><a:ea typeface="'+fontName+'"/></a:rPr>'
      const text=cell.text.split('\n').map(s=>'<a:p><a:pPr algn="'+align+'"><a:buNone/></a:pPr><a:r>'+style+'<a:t>'+xmlEscape(s)+'</a:t></a:r></a:p>').join('')
      return '<a:tc><a:txBody><a:bodyPr wrap="none"/><a:lstStyle/>'+text+'</a:txBody><a:tcPr anchor="ctr" marL="'+emu(padding)+'" marR="'+emu(padding)+'" marT="0" marB="0">'+borders+solid(cell.bg,opacity)+'</a:tcPr>'+type+'</a:tc>'
    }).join('')
    return '<a:tr h="'+emu(row.h)+'">'+cells+'</a:tr>'
  }).join('')
  return '<p:graphicFrame><p:nvGraphicFramePr>'+nameXML(l,id)+'<p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>'+
    transformXML(l).replaceAll('a:xfrm','p:xfrm')+'<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr/>'+grid+body+'</a:tbl></a:graphicData></a:graphic></p:graphicFrame>'
}
function assetWriter(zip,extensions,files,converted){
  const rels=new Map()
  function attach(data,ext,mime,type){
    if(!files.has(data)){
      const file='yy-'+(files.size+1)+'.'+ext
      zip.file('ppt/media/'+file,data,{base64:true,compression:ext==='glb'?'DEFLATE':'STORE'})
      extensions.set(ext,mime)
      files.set(data,file)
    }
    const file=files.get(data),key=type+file
    if(!rels.has(key)){
      const id='rIdY'+(rels.size+1)
      rels.set(key,{id,file,xml:'<Relationship Id="'+id+'" Type="'+type+'" Target="../media/'+file+'"/>'})
    }
    return rels.get(key).id
  }
  function imageId(src,images){
    if(src.startsWith('data:image/webp')){
      if(!converted.has(src)){
        const img=images.get(src),c=canvasOf(img.naturalWidth,img.naturalHeight)
        c.getContext('2d').drawImage(img,0,0)
        const png=c.toDataURL('image/png')
        c.width=c.height=1
        if(!png.startsWith('data:image/png;base64,'))throw Error('WebP 转换 PNG 失败，请检查图片尺寸')
        converted.set(src,png)
      }
      src=converted.get(src)
    }
    const [prefix,data]=src.split(',')
    const ext=prefix.includes('png')?'png':'jpeg'
    return attach(data,ext,'image/'+ext,relNS+'/image')
  }
  function picture(l,id,a,images){
    const src=imageFor(l),img=images.get(src),rid=imageId(src,images)
    const g=img?imageGeometry(l,img):{dx:0,dy:0,dw:l.w,dh:l.h,top:0,left:0,right:0,bottom:0}
    const center=transformPoint(localMatrix(l),g.dx+g.dw/2,g.dy+g.dh/2)
    const box={...l,x:center.x-g.dw/2,y:center.y-g.dh/2,w:g.dw,h:g.dh}
    const crop='<a:srcRect l="'+pct(g.left)+'" r="'+pct(g.right)+'" t="'+pct(g.top)+'" b="'+pct(g.bottom)+'"/>'
    const blip='<a:blip r:embed="'+rid+'">'+(a<1?'<a:alphaModFix amt="'+pct(a)+'"/>':'')+'</a:blip>'
    let link='',nv=''
    if(l.type==='media'){
      const audio=l.src.startsWith('data:audio')
      const ext=audio?l.src.startsWith('data:audio/wav')?'wav':'mp3':'mp4'
      const data=l.src.split(',')[1]
      const type=audio?'audio':'video',mime=type+'/'+(ext==='mp3'?'mpeg':ext)
      const old=attach(data,ext,mime,relNS+'/'+type)
      const modern=attach(data,ext,mime,'http://schemas.microsoft.com/office/2007/relationships/media')
      link='<a:hlinkClick r:id="" action="ppaction://media"/>'
      nv='<a:'+type+'File r:link="'+old+'"/><p:extLst><p:ext uri="{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}">'+
        '<p14:media xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" r:embed="'+modern+'"/></p:ext></p:extLst>'
    }
    const pic='<p:pic><p:nvPicPr>'+nameXML(l,id,link)+'<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr>'+nv+
      '</p:nvPr></p:nvPicPr><p:blipFill>'+blip+crop+'<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>'+
      transformXML(box)+geometryXML(box)+strokeXML(l,a)+effectsXML(l,a)+'</p:spPr></p:pic>'
    if(l.type!=='model3d') return pic
    const relation=attach(modelInfo(l).data,'glb','model/gltf.binary','http://schemas.microsoft.com/office/2017/06/relationships/model3d')
    return nativeModel(pic,l,relation)
  }
  return {picture,imageId,assets:()=>[...rels.values()],relations:()=>[...rels.values()].map(r=>r.xml).join('')}
}
// A local choice beats the deck policy. Do not drop interactive members
// or an explicitly protected child by rasterizing the enclosing group.
function preserveChildren(l){
  if(l.type!=='group')return false
  return l.children.some(c=>c[triggerMember]||c.jump||c.href||layerEffects(c).length||c.morph||c.type==='media'||c.type==='model3d'||c.type==='webview'||c.exportAs==='native'||preserveChildren(c))
}
function exportPolicy(l,mode='balanced'){
  if(l.type==='webview')return {kind:'raster',reason:'普通 PPTX 使用网页封面，交互请导出交互 HTML 或 PowerPoint 加载项包'}
  if(l.exportAs==='image')return {kind:'raster',reason:'已指定该对象转图'}
  if(l.exportAs==='native')mode='edit'
  const reasons=[]
  if(l.matrix&&!canBakePath(l)&&!(mode!=='visual'&&l.matrix.length===6&&vectorGroup(l)))reasons.push('倾斜或透视')
  if(l.clip&&(l.matrix||mode==='visual'&&!preserveChildren(l)))reasons.push('组合裁剪')
  if(l.backdrop) reasons.push('背景模糊')
  if(l.blend&&l.blend!=='normal') reasons.push('混合模式')
  if(mode==='visual'&&(l.type==='text'&&l.pictureFill||l.warp||l.reflection||l.glow||l.type==='text'&&l.stroke)) reasons.push('艺术字外观优先')
  if(mode==='visual'&&l.blur) reasons.push('模糊兼容性')
  if(mode==='visual'&&l.type==='chart') reasons.push('图表外观优先')
  if(l.type==='table'&&(l.rotate||l.flipH||l.flipV))reasons.push('部分阅读器会忽略表格的旋转或翻转')
  if(l.type==='chart'&&(l.flipH||l.flipV))reasons.push('部分阅读器会忽略图表的翻转')
  if(mode==='visual'&&l.gradient?.type==='radial') reasons.push('径向渐变外观优先')
  if(!reasons.length) return {kind:'native'}
  const keep=needsObject(l,mode)
  if(keep&&mode!=='edit')reasons.push('保留可编辑内容或交互对象')
  return {kind:mode==='edit'||keep?'approx':'raster',reason:reasons.join('、')}
}
// PowerPoint uses absolute units for typography, pen widths and effects.
// Normalize a group's common scale into its descendants while retaining
// the group, rotation, IDs, layer order and residual aspect transform.
function nativeUnits(layers,k=1){
  return layers.map(src=>{
    let l=src
    if(k!==1){
      l=scaleDetails(src,k,true)
      if(src[pathSource])l[pathSource]=scaleDetails(src[pathSource],k,false)
      if(l.type==='path'){l.viewW??=src.w;l.viewH??=src.h}
      l.x*=k;l.y*=k;l.w*=k;l.h*=k
    }
    if(l.type!=='group')return l
    const w=src.viewW||src.w,h=src.viewH||src.h
    const factor=l.h/h
    const group={...l,viewW:w*factor,viewH:l.h,children:nativeUnits(l.children,factor)}
    if(l.flow){
      group.flow={...l.flow,gap:l.flow.gap*factor,padding:l.flow.padding*factor}
      group[flowView]={autoW:src.viewW==null,autoH:src.viewH==null}
    }
    return group
  })
}
function insertChart(deck,slide,l,id){
  const horizontal=l.chartType==='horizontal',type=horizontal?'bar':l.chartType||'bar'
  // PptxGenJS 4 writes value || '' to ordinary chart worksheets. Use the
  // truthy spelling for zero so the resulting numeric cell contains <v>0</v>.
  const series=chartSeries(l).map((name,i)=>({name,labels:l.data.map(d=>d[0]),
    values:l.data.map(d=>d[i+1]===0?'0':d[i+1])}))
  const pie=type==='pie',scatter=type==='scatter',legend=showLegend(l),labels=showValues(l),axis=showAxis(l)
  const colors=Array.from({length:pie?l.data.length:series.length},(_,i)=>palette(l,i).slice(1))
  if(scatter){
    for(const s of series)delete s.labels
    series.unshift({name:'X',values:l.data.map(d=>+d[0])})
  }
  const ink=(l.ink||'#242638').slice(1),size=clamp(l.size*.75,1,4000),family=xmlEscape(l.font)
  const {min,max,step}=chartDomain(l)
  const tickDecimals=Array.from({length:7},(_,i)=>i).find(d=>[min,step].every(n=>{
    const v=n*(l.percent?100:1)*10**d
    return Math.abs(v-Math.round(v))<1e-7
  }))??6
  const scale=axis||l.min!=null||l.max!=null||l.step!=null
  const x=scatter?horizontalDomain(l):null
  const grid=axis?{color:(l.gridColor||'#DBE0E8').slice(1),size:.75,style:'solid'}:{style:'none'}
  slide.addChart(deck.ChartType[type],series,{
    objectName:'yy-chart-'+id,x:l.x/96,y:l.y/96,w:l.w/96,h:l.h/96,
    barDir:horizontal?'bar':'col',barGrouping:'clustered',catAxisOrientation:horizontal?'maxMin':'minMax',
    gapSizePct:55,displayBlanksAs:'gap',showLegend:legend,legendPos:l.legendPosition==='top'?'t':'b',
    legendFontFace:family,legendFontSize:size,legendColor:ink,
    chartColors:colors,
    showValue:labels&&!(pie&&l.percent),showPercent:!!(labels&&pie&&l.percent),showLabel:pie&&labels&&!legend,
    dataLabelPosition:pie?'ctr':type==='line'?'t':'outEnd',dataLabelColor:pie?'FFFFFF':ink,
    dataLabelFormatCode:valueFormat(l),dataLabelFontFace:family,dataLabelFontSize:size,
    catAxisLabelColor:ink,catAxisLabelFontFace:family,catAxisLabelFontSize:size,catAxisLabelPos:'low',
    catGridLine:scatter?{...grid}:{style:'none'},catAxisLineShow:false,catAxisMajorTickMark:'none',
    ...(scatter?{catAxisMinVal:x.min,catAxisMaxVal:x.max,catAxisMajorUnit:x.step,catAxisHidden:!axis}:{}),
    valAxisLabelColor:ink,valAxisLabelFontFace:family,valAxisLabelFontSize:size,valAxisHidden:!axis,
    valAxisLabelPos:horizontal?'high':'nextTo',valAxisLineShow:false,valAxisMajorTickMark:'none',
    valAxisLabelFormatCode:valueFormat({decimals:tickDecimals,percent:l.percent}),
    valGridLine:grid,
    ...(scale?{valAxisMinVal:min,valAxisMaxVal:max,valAxisMajorUnit:step}:{}),
    lineSize:scatter?0:2.1,lineDataSymbol:'circle',lineDataSymbolSize:scatter?Math.round((l.pointSize??8)*.75):6,lineDataSymbolLineSize:0,
    dataNoEffects:true,lang:'zh-CN'
  })
}
// Keep category indices, but omit the corresponding numeric points and
// leave real blank cells in the workbook. Excel can refill a gap later.
async function finishChartData(zip,chartFile,l){
  const percentage=l.percent&&l.chartType!=='pie'
  const doc=xmlDoc(await zip.file(chartFile).async('string'))
  for(const series of doc.getElementsByTagNameNS('*','ser')){
    const cache=desc(child(series,l.chartType==='scatter'?'yVal':'val'),'numCache')
    if(!cache)continue
    for(const pt of childrenNamed(cache,'pt'))if(!child(pt,'v')?.textContent.trim())pt.remove()
    const fmt=child(cache,'formatCode')
    if(percentage&&fmt)fmt.textContent=valueFormat(l)
  }
  zip.file(chartFile,xmlSerializer.serializeToString(doc))
  const path=chartFile.replace(/([^/]+)$/,'_rels/$1.rels')
  const rels=xmlDoc(await zip.file(path).async('string'))
  const book=childrenNamed(rels.documentElement,'Relationship').find(r=>attr(r,'Type').endsWith('/package'))
  const target=partName(chartFile,attr(book,'Target'))
  const xlsx=await JSZip.loadAsync(await zip.file(target).async('uint8array'))
  const sheet='xl/worksheets/sheet1.xml'
  const table=xmlDoc(await xlsx.file(sheet).async('string'))
  let formatIndex
  if(percentage){
    // Chart labels and the workbook should agree when the user opens
    // "Edit Data". The generated workbook starts without any cell formats.
    const styles=xmlDoc(await xlsx.file('xl/styles.xml').async('string'))
    const root=styles.documentElement,formats=child(root,'numFmts')
    const create=tag=>styles.createElementNS(root.namespaceURI,tag)
    const fmt=create('numFmt')
    fmt.setAttribute('numFmtId','164')
    fmt.setAttribute('formatCode',valueFormat(l))
    formats.append(fmt)
    formats.setAttribute('count',formats.childElementCount)
    let xfs=child(root,'cellXfs')
    if(!xfs){
      xfs=create('cellXfs')
      root.insertBefore(xfs,child(root,'dxfs')||null)
      xfs.append(create('xf'))
    }
    formatIndex=xfs.childElementCount
    const xf=create('xf')
    xf.setAttribute('numFmtId','164')
    xf.setAttribute('applyNumberFormat','1')
    xfs.append(xf)
    xfs.setAttribute('count',xfs.childElementCount)
    xlsx.file('xl/styles.xml',xmlSerializer.serializeToString(styles))
  }
  for(const cell of table.getElementsByTagNameNS('*','c')){
    const value=child(cell,'v')
    if(value&&!value.textContent.trim())value.remove()
    const address=attr(cell,'r')
    if(percentage&&!/^A\d+$/.test(address)&&!/[A-Z]1$/.test(address))cell.setAttribute('s',formatIndex)
  }
  xlsx.file(sheet,xmlSerializer.serializeToString(table))
  zip.file(target,await xlsx.generateAsync({type:'uint8array',compression:'DEFLATE'}))
}
// PptxGenJS shares category-axis defaults with scatter X axes. Numeric
// axes cannot take category-only fields. Style each series independently
// so, for example, a reference curve can sit behind editable data points.
async function finishScatter(zip,chartFile,l){
  const doc=xmlDoc(await zip.file(chartFile).async('string'))
  const plot=desc(doc,'scatterChart')
  if(!plot)throw Error('未找到散点图数据')
  const lines=new Set(l.scatterLines||[])
  child(plot,'scatterStyle').setAttribute('val',lines.size?'lineMarker':'marker')
  for(const [j,s] of childrenNamed(plot,'ser').entries()){
    const shape=child(s,'spPr'),marker=child(s,'marker')
    const outline=child(shape,'ln')
    if(lines.has(j)){
      child(marker,'symbol').setAttribute('val','none')
      const fill=child(shape,'solidFill')
      outline.setAttribute('w',emu(2.35))
      outline.replaceChildren(fill.cloneNode(true))
    }else{
      const none=doc.createElementNS(mainA,'a:noFill')
      outline.replaceChildren(none)
      child(child(marker,'spPr'),'ln')?.replaceChildren(none.cloneNode())
    }
    for(const e of shape.getElementsByTagNameNS(mainA,'effectLst'))e.replaceChildren()
  }
  const axes=childrenNamed(desc(doc,'plotArea'),'valAx')
  for(const axis of axes){
    for(const name of ['auto','lblAlgn','noMultiLvlLbl','tickLblSkip','lblOffset'])child(axis,name)?.remove()
    child(axis,'tickLblPos')?.setAttribute('val','low')
    child(axis,'numFmt')?.setAttribute('sourceLinked','0')
  }
  const horizontal=axes.find(n=>['t','b'].includes(attr(child(n,'axPos'),'val')))
  child(horizontal,'numFmt')?.setAttribute('formatCode','General')
  zip.file(chartFile,xmlSerializer.serializeToString(doc))
}
function objectIds(layers){
  const map=new Map()
  walk(layers,l=>map.set(l.id,map.size+2))
  return map
}
// Cooperate at page and packaging boundaries. A caller can cancel an
// operation while the current renderer finishes without receiving a partial ZIP.
function checkDeckAbort(signal){
  if(signal?.aborted)throw new DOMException('已取消演示文稿导出','AbortError')
}
function deckCheckpoint({signal,onStage}){
  let tick=performance.now()
  return async(stage,done=0,total=1)=>{
    checkDeckAbort(signal)
    if(onStage)onStage({stage,done,total})
    checkDeckAbort(signal)
    if(signal&&performance.now()-tick>=32){
      await new Promise(resolve=>setTimeout(resolve,0))
      tick=performance.now()
      checkDeckAbort(signal)
    }
  }
}
async function finishNative(blob,p,pages,office,checkpoint){
  const zip=await JSZip.loadAsync(blob)
  await checkpoint('normalize')
  await normalizeParts(zip,p,checkpoint)
  const extensions=new Map(),files=new Map(),frameCache=new Map(),converted=new Map()
  const webWriter=office&&webExtensionWriter(zip,office)
  for(const [i,page] of pages.entries()){
    await checkpoint('native',i,pages.length)
    const folder=page.master?'slideMasters':'slides'
    const stem=page.master?'slideMaster1':'slide'+(i+1)
    const path='ppt/'+folder+'/'+stem+'.xml'
    const relPath='ppt/'+folder+'/_rels/'+stem+'.xml.rels'
    let [xml,rels]=await Promise.all([zip.file(path).async('string'),zip.file(relPath).async('string')])
    const writer=assetWriter(zip,extensions,files,converted)
    const webRelations=[]
    const {layers,ids,images}=page
    const charts=new Map()
    const frames=xml.includes('graphicFrame')?xmlDoc(xml).getElementsByTagNameNS(mainP,'graphicFrame'):[]
    for(const frame of frames){
      const nv=frame.getElementsByTagNameNS(mainP,'cNvPr')[0]
      charts.set(nv.getAttribute('name'),frame)
    }
    const adjustCharts=[]
    walk(layers,l=>{
      if(l.type==='chart'&&(l.chartType==='scatter'||l.percent&&l.chartType!=='pie'||l.data.some(r=>r.includes(null))))adjustCharts.push(l)
    })
    if(adjustCharts.length){
      const paths=new Map(childrenNamed(xmlDoc(rels).documentElement,'Relationship').map(r=>[attr(r,'Id'),partName(path,attr(r,'Target'))]))
      for(const l of adjustCharts){
        const frame=charts.get('yy-chart-'+ids.get(l.id))
        const file=paths.get(relId(desc(frame,'chart')))
        if(l.chartType==='scatter')await finishScatter(zip,file,l)
        if(l.percent&&l.chartType!=='pie'||l.data.some(r=>r.includes(null)))await finishChartData(zip,file,l)
      }
    }
    function write(l,opacity){
      const id=ids.get(l.id),a=opacity*l.opacity
      if(l.type==='group'){
        return '<p:grpSp><p:nvGrpSpPr>'+nameXML(l,id)+'<p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr>'+
          transformXML(l,true)+effectsXML(l,a)+'</p:grpSpPr>'+l.children.map(child=>write(child,a)).join('')+'</p:grpSp>'
      }
      if(imageFor(l)){
        const picture=writer.picture(l,id,a,images)
        if(webWriter&&l.type==='webview'){
          const {markup,relation}=webWriter.shape(l,id,picture,writer.assets())
          webRelations.push(relation)
          return markup
        }
        return picture
      }
      if(l.type==='chart'){
        const frame=charts.get('yy-chart-'+id)
        if(!frame) throw Error('未找到图表 '+l.id)
        const nv=frame.getElementsByTagNameNS(mainP,'cNvPr')[0]
        nv.setAttribute('id',id);nv.setAttribute('name',l.morph?'!!'+l.morph:layerTitle(l))
        if(l.alt)nv.setAttribute('descr',l.alt)
        // PptxGenJS positions charts but does not put their 2D orientation on
        // the graphic frame. Use the same units as the native table writer.
        const xf=child(frame,'xfrm')
        if(l.rotate)xf.setAttribute('rot',rot(l.rotate))
        if(l.flipH)xf.setAttribute('flipH','1')
        if(l.flipV)xf.setAttribute('flipV','1')
        return xmlSerializer.serializeToString(frame)
      }
      if(l.type==='line') return lineXML(l,id,a,ids)
      if(l.type==='table') return tableXML(l,id,a)
      if(l.type==='formula'){
        const fallback=rasterTile(l,images,layers)
        const ns='http://schemas.microsoft.com/office/drawing/2010/main'
        return '<mc:AlternateContent xmlns:mc="'+mcNS+'" xmlns:a14="'+ns+'"><mc:Choice Requires="a14">'+shapeXML(l,id,a)+
          '</mc:Choice><mc:Fallback>'+writer.picture(fallback,id,opacity,images)+'</mc:Fallback></mc:AlternateContent>'
      }
      return shapeXML(l,id,a,l.pictureFill&&writer.imageId(l.resolved,images))
    }
    const content=layers.map(l=>write(l,1)).join('')
    const group='<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>'
    xml=xml.replace(/<p:spTree>[\s\S]*?<\/p:spTree>/,()=>'<p:spTree>'+group+content+'</p:spTree>')
    if(!page.master){
      if(p.slides[i].master===false||hasMasterOverrides(p.slides[i])) xml=xml.replace('<p:sld ','<p:sld showMasterSp="0" ')
      xml=xml.replace('</p:sld>',()=>transitionXML(p.slides[i])+timingXML(layers,ids,p.slides[i].interactions)+'</p:sld>')
    }
    const doc=xmlDoc(xml)
    // An internal slide relationship is scoped to its source page. Add it
    // to both branches of AlternateContent when a fallback is present.
    const jumps=new Map(),targets=new Set(),sources=new Map(),inherited=new Set()
    // Some readers skip links on groups. Put the same action on their
    // members, except for media and objects with their own destination.
    walk(layers,(l,parent)=>{
      const key=String(ids.get(l.id))
      if(l.jump){
        const to=p.slides.findIndex(s=>s.id===l.jump)+1
        if(!to)throw Error('无法找到跳转目标')
        jumps.set(String(ids.get(l.id)),to);targets.add(to)
      }else if(l.href){
        if(!sources.has(l.href))sources.set(l.href,'rIdSource'+(sources.size+1))
        jumps.set(key,l.href)
      }else if(parent&&l.type!=='media'){
        const target=jumps.get(String(ids.get(parent.id)))
        if(target){jumps.set(key,target);inherited.add(key)}
      }
    })
    if(jumps.size){
      for(const nv of doc.getElementsByTagNameNS(mainP,'cNvPr')){
        const to=jumps.get(nv.getAttribute('id'))
        if(!to)continue
        const h=doc.createElementNS(mainA,'a:hlinkClick')
        h.setAttributeNS(relNS,'r:id',typeof to==='string'?sources.get(to):'rIdJump'+to)
        if(typeof to==='string')h.setAttribute('tooltip',new URL(to).hostname)
        else h.setAttribute('action','ppaction://hlinksldjump')
        nv.prepend(h)
      }
    }
    // Keep the public editor IDs separate from PowerPoint's numeric IDs and
    // user-facing names. Standard viewers can safely ignore these extensions.
    {
      const s=page.master?{}:p.slides[i]
      const extend=(parent,kind,key,ns,prefix)=>{
        let list=child(parent,'extLst')
        if(!list){list=doc.createElementNS(ns,prefix+':extLst');parent.append(list)}
        const ext=doc.createElementNS(ns,prefix+':ext')
        ext.setAttribute('uri',yyExtension)
        const marker=doc.createElementNS(yyNS,'yy:'+kind)
        marker.setAttribute('key',key)
        if(kind==='object'&&inherited.has(parent.getAttribute('id')))marker.setAttribute('inherited','1')
        ext.append(marker);list.append(ext)
        return marker
      }
      if(s.title)desc(doc,'cSld').setAttribute('name',s.title)
      if(s.id)labelSchedule(extend(doc.documentElement,'page',s.id,mainP,'p'),layers)
      const keys=new Map(Array.from(ids,([id,number])=>[String(number),id]))
      const triggerIds=new Map((s.interactions||[]).map(a=>[a.on.sourceId,a.id]))
      const paths=new Map(),pending=[],flows=[],textFrames=new Map(),pictures=new Map(),groups=new Map(),rules=[]
      walk(layers,l=>{
        if(l[pathSource])paths.set(l.id,l[pathSource])
        if(l.flow&&l.type==='group')groups.set(l.id,l)
        if(l.type==='text')textFrames.set(l.id,l)
        if(['model3d','image','media'].includes(l.type))pictures.set(l.id,l)
      })
      for(const nv of doc.getElementsByTagNameNS(mainP,'cNvPr')){
        const key=keys.get(nv.getAttribute('id'))
        if(!key)continue
        const marker=extend(nv,'object',key,mainA,'a')
        if(groups.has(key))rules.push([nv.parentNode.parentNode,marker,groups.get(key)])
        if(pictures.has(key))flows.push(markPictureFrame(nv.parentNode.parentNode,marker,pictures.get(key),frameCache,converted))
        if(textFrames.has(key))flows.push(markTextFlow(nv.parentNode.parentNode,marker,textFrames.get(key)))
        if(triggerIds.has(key))marker.setAttribute('triggerId',triggerIds.get(key))
        if(paths.has(key)&&globalThis.crypto?.subtle)pending.push([nv.parentNode.parentNode,marker,paths.get(key)])
      }
      await Promise.all(flows)
      for(const [group,marker,source] of pending){
        const descriptor=JSON.stringify(encodePathText(source))
        if(!descriptor||descriptor.length>131072)continue
        marker.setAttribute('curve',descriptor)
        marker.setAttribute('checksum',await groupShapeDigest(group,descriptor))
      }
      // Finalize inner rules before their parents capture the complete subtree.
      for(const rule of rules.reverse())await markGroupFlow(...rule)
    }
    xml=xmlSerializer.serializeToString(doc)
    // Use a sibling reference from slides. Certain readers treat the
    // equivalent "../slides/slideN.xml" as a link to a local file.
    const links=Array.from(targets,to=>'<Relationship Id="rIdJump'+to+'" Type="'+relNS+'/slide" Target="'+(page.master?'../slides/':'')+'slide'+to+'.xml"/>').join('')
    const references=Array.from(sources,([href,id])=>'<Relationship Id="'+id+'" Type="'+relNS+'/hyperlink" Target="'+xmlEscape(href)+'" TargetMode="External"/>').join('')
    zip.file(path,xml)
    pages[i]=null
    zip.file(relPath,rels.replace('</Relationships>',()=>writer.relations()+webRelations.join('')+links+references+'</Relationships>'))
  }
  let types=await zip.file('[Content_Types].xml').async('string')
  if(webWriter)types=types.replace('</Types>',()=>webWriter.contentTypes()+'</Types>')
  for(const [ext,mime] of extensions) if(!types.includes('Extension="'+ext+'"')){
    types=types.replace('</Types>','<Default Extension="'+ext+'" ContentType="'+mime+'"/></Types>')
  }
  zip.file('[Content_Types].xml',types)
  await checkpoint('compress')
  return zip.generateAsync({type:'blob',compression:'DEFLATE',mimeType:'application/vnd.openxmlformats-officedocument.presentationml.presentation'})
}
async function exportDeck(input,options={}){
  checkDeckAbort(options.signal)
  const p=namedProject(options.mode?{...input,mode:options.mode}:input)
  const office=options.office?officeConfig(options.office):null
  const checkpoint=deckCheckpoint(options),scenes=[],pageIds=new Set(),imagesForExport=new Map()
  const errors=inspectHeader(p)
  if(errors.length)throw Error(errors.join('\n'))
  await prepareFonts(p)
  // The project is a private snapshot. Validate the exact scenes we write and
  // release them after use. No geometry or decoded image is shared across runs.
  for(const [i,s] of p.slides.entries()){
    await checkpoint('layout',i,p.slides.length)
    errors.push(...inspectSlide(p,s,i,pageIds,page=>{scenes[i]=page}))
  }
  if(errors.length)throw Error(errors.join('\n'))
  const plan=enforceDelivery(p,office?'officeBundle':'pptx',options,scenes)
  const deck=new PptxGenJS()
  deck.layout='LAYOUT_WIDE';deck.author='映页';deck.title=p.name
  deck.theme={headFontFace:designToken(p,p.design?.tokens?.headingFont)||font,bodyFontFace:designToken(p,p.design?.tokens?.bodyFont)||font,lang:'zh-CN'}
  const pages=[]
  let masterPage
  if(p.master?.length){
    const template=layout({type:'canvas',layers:[]},0,p)
    if(template.issues.length) throw Error('母版 '+template.issues.join('，'))
    let flatten=false
    walk(template.layers,l=>{if(layerEffects(l).length||l.type==='chart'||l.type==='media'||l.type==='webview') flatten=true})
    if(!flatten){
      const images=await readyImages(template.layers,imagesForExport)
      const layers=nativeUnits(exportLayers(template.layers,images,p.mode))
      masterPage={layers,ids:objectIds(layers),images,master:true}
    }
  }
  for(const [i,s] of p.slides.entries()){
    await checkpoint('slides',i,p.slides.length)
    const page=scenes[i],slide=deck.addSlide()
    scenes[i]=null
    const own=masterPage&&s.master!==false&&!hasMasterOverrides(s)?page.layers.filter(l=>!l.master):page.layers
    if(office)walk(own,(l,parent)=>{
      if(l.type==='webview'&&(parent||l.matrix||l.rotate||l.flipH||l.flipV))throw Error('第 '+(i+1)+' 页「'+layerTitle(l)+'」请先移出组合并还原旋转、翻转或矩阵变换，再导出 PowerPoint 加载项包')
    })
    const images=await readyImages(own,imagesForExport)
    const layers=nativeUnits(exportLayers(own,images,p.mode))
    const ids=objectIds(layers)
    slide.background={color:page.bg.slice(1)}
    walk(layers,l=>{
      if(l.type==='chart')insertChart(deck,slide,l,ids.get(l.id))
    })
    const notes=presentationNotes(s,page.layers,p)
    if(notes)slide.addNotes(notes)
    pages.push({layers,ids,images})
    if(options.progress) options.progress(i+1,p.slides.length)
  }
  if(masterPage) pages.push(masterPage)
  imagesForExport.clear()
  await checkpoint('package')
  // This ZIP is immediately opened again. Compress only the final package.
  const intermediate=await deck.write({outputType:'uint8array',compression:false})
  await checkpoint('package',1)
  const blob=await finishNative(intermediate,p,pages,office,checkpoint)
  await checkpoint('compress',1)
  if(plan){
    await checkpoint('verify')
    const check=await verifyExport(blob,{plan,signal:options.signal})
    if(!check.ok)throw Error(check.errors.join('\n'))
  }
  await checkpoint('done',1)
  return blob
}
// PptxGenJS 4.0.1 puts the notes master after the slide list, and emits a
// third axis ID even for two-axis plots. Keep the fix local to these parts.
async function normalizeParts(zip,p,checkpoint){
  if(p.design?.tokens){
    const theme=xmlDoc(await zip.file('ppt/theme/theme1.xml').async('string'))
    const scheme=desc(theme,'clrScheme')
    if(p.design.name) scheme.setAttribute('name',p.design.name)
    for(const token of scheme.children){
      const hex=designToken(p,p.design.tokens[token.localName])
      if(isColor(hex)){
        const color=theme.createElementNS(mainA,'a:srgbClr')
        color.setAttribute('val',hex.slice(1).toUpperCase())
        token.replaceChildren(color)
      }
    }
    zip.file('ppt/theme/theme1.xml',xmlSerializer.serializeToString(theme))
  }
  const pres=xmlDoc(await zip.file('ppt/presentation.xml').async('string'))
  await embedFonts(zip,p,pres)
  const master=pres.getElementsByTagNameNS(mainP,'notesMasterIdLst')[0]
  if(master) pres.documentElement.insertBefore(master,pres.getElementsByTagNameNS(mainP,'sldIdLst')[0])
  zip.file('ppt/presentation.xml',xmlSerializer.serializeToString(pres))
  const charts=zip.file(/^ppt\/charts\/chart\d+\.xml$/)
  for(const [index,file] of charts.entries()){
    await checkpoint('charts',index,charts.length)
    const doc=xmlDoc(await file.async('string'))
    // The generator sets pie-series defaults independently of its point
    // labels. Keep both levels in sync for readers using either one.
    for(const labels of doc.querySelectorAll('pieChart dLbls')){
      const point=child(labels,'dLbl')
      if(!point)continue
      for(const field of ['showVal','showPercent','showCatName','txPr']){
        const source=child(point,field),target=child(labels,field)
        if(source&&target)target.replaceWith(source.cloneNode(true))
      }
    }
    for(const latin of doc.getElementsByTagNameNS(mainA,'latin')){
      const ea=doc.createElementNS(mainA,'a:ea')
      ea.setAttribute('typeface',latin.getAttribute('typeface'))
      if(!child(latin.parentElement,'ea'))latin.after(ea)
    }
    for(const plot of doc.querySelectorAll('barChart,lineChart')){
      if(plot.localName==='lineChart'){
        if(!child(plot,'grouping')){
          const grouping=doc.createElementNS(plot.namespaceURI,'c:grouping')
          grouping.setAttribute('val','standard')
          plot.prepend(grouping)
        }
        for(const ser of childrenNamed(plot,'ser')){
          child(ser,'invertIfNegative')?.remove()
          const marker=child(ser,'marker'),labels=child(ser,'dLbls')
          if(marker&&labels) ser.insertBefore(marker,labels)
        }
      }
      const axes=Array.from(plot.children).filter(c=>c.localName==='axId')
      for(const axis of axes.slice(2)) axis.remove()
    }
    zip.file(file.name,xmlSerializer.serializeToString(doc))
  }
}
