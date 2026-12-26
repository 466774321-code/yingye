// Best-effort OOXML import. Read only embedded parts and report unsupported
// object types. Never request a resource referenced by an external relationship.
const childrenNamed=(el,name)=>Array.from(el?.children||[]).filter(c=>c.localName===name)
const child=(el,name)=>childrenNamed(el,name)[0]
const desc=(el,name)=>el?.getElementsByTagNameNS('*',name)[0]
const attr=(el,k,fallback='')=>el?.getAttribute(k)??fallback
const num=(el,k,fallback=0)=>Number(attr(el,k,fallback))
const xmlFlag=(el,k)=>['1','true'].includes(attr(el,k))
const relId=el=>el?.getAttributeNS(relNS,'id')
function partName(base,file){
  const result=file.startsWith('/')?[]:base.split('/').slice(0,-1)
  for(const part of file.split('/')){
    if(!part||part==='.') continue
    if(part==='..') result.pop()
    else result.push(part)
  }
  return result.join('/')
}
function fromOOXMLFill(el,theme){
  function readColor(xml){
    if(!xml) return '#222222'
    const val=attr(xml,'val')
    if(xml.localName==='schemeClr') return theme[val]||'#222222'
    const rgb=xml.localName==='sysClr'?attr(xml,'lastClr'):val
    return isColor('#'+rgb)?'#'+rgb:'#222222'
  }
  const paint=child(el,'solidFill'),grad=child(el,'gradFill')
  if(grad){
    const stops=childrenNamed(child(grad,'gsLst'),'gs').map(gs=>({
      at:clamp(num(gs,'pos')/1e5),color:readColor(gs.firstElementChild),opacity:clamp(num(desc(gs,'alpha'),'val',1e5)/1e5)
    }))
    if(stops.length>1){
      const center=desc(grad,'fillToRect')
      return {color:stops[0].color,gradient:{type:child(grad,'path')?'radial':'linear',
        cx:clamp(num(center,'l',5e4)/1e5),cy:clamp(num(center,'t',5e4)/1e5),stops,angle:num(child(grad,'lin'),'ang')/6e4+90}}
    }
  }
  if(paint) return {color:readColor(paint.firstElementChild),fillOpacity:clamp(num(desc(paint,'alpha'),'val',1e5)/1e5)}
  return {fillOpacity:0}
}
function readStroke(pr,theme,sx){
  const ln=child(pr,'ln')
  const line=fromOOXMLFill(ln,theme)
  if(!ln||line.fillOpacity===0) return
  return {width:num(ln,'w',9525)*sx,align:attr(ln,'algn')==='in'?'inside':undefined,color:line.color,opacity:line.fillOpacity??1,gradient:line.gradient,
    cap:({sq:'square',flat:'butt',rnd:'round'})[attr(ln,'cap')],dash:({dash:'dash',dot:'dot'})[attr(desc(ln,'prstDash'),'val')]}
}
function readEffects(el,sx){
  const out={}
  const sh=desc(el,'outerShdw'),g=desc(el,'glow'),r=desc(el,'reflection')
  function colorEffect(n){
    const color='#'+attr(desc(n,'srgbClr'),'val')
    return {opacity:clamp(num(desc(n,'alpha'),'val',1e5)/1e5),color:isColor(color)?color:'#000000'}
  }
  if(sh){
    const d=num(sh,'dist')*sx,a=num(sh,'dir')/6e4*Math.PI/180
    out.shadow={x:d*Math.cos(a),y:d*Math.sin(a),blur:num(sh,'blurRad')*sx,...colorEffect(sh)}
  }
  if(num(g,'rad')>0) out.glow={radius:num(g,'rad')*sx,...colorEffect(g)}
  if(r) out.reflection={distance:num(r,'dist')*sx,blur:num(r,'blurRad')*sx,opacity:clamp(num(r,'stA',1e5)/1e5),length:clamp(num(r,'endPos',1e5)/1e5,.001,1)}
  return out
}
function importPath(xml,width,height){
  const paths=childrenNamed(desc(xml,'pathLst'),'path')
  const data=[]
  for(const path of paths){
    const sx=width/(num(path,'w')||width),sy=height/(num(path,'h')||height)
    for(const cmd of path.children){
      const prefix=({moveTo:'M',lnTo:'L',quadBezTo:'Q',cubicBezTo:'C',close:'Z'})[cmd.localName]
      if(!prefix) continue
      data.push(prefix+childrenNamed(cmd,'pt').map(p=>num(p,'x')*sx+' '+num(p,'y')*sy).join(' '))
    }
  }
  return data.join(' ')
}
function readImportedText(xml,theme,scale){
  const runs=[]
  let common={},leading,align
  const body=child(xml,'bodyPr')
  const vert=attr(body,'vert')==='eaVert'
  const leftFirst=vert&&body.getElementsByTagNameNS('urn:yingye:layout','columns')[0]?.getAttribute('order')==='lr'
  const paragraphs=childrenNamed(xml,'p')
  if(leftFirst)paragraphs.reverse()
  for(const [i,para] of paragraphs.entries()){
    const props=child(para,'pPr')
    align??=({ctr:'center',r:'right',l:'left'})[attr(props,'algn')]
    const spc=desc(props,'spcPts')
    if(num(spc,'val')) leading??=num(spc,'val')*scale/75
    if(i) runs.push({text:'\n'})
    for(const r of para.children){
      if(r.localName==='br'){runs.push({text:'\n'});continue}
      if(!['r','fld'].includes(r.localName)) continue
      const pr=child(r,'rPr')||child(props,'defRPr')
      const family=attr(child(pr,'latin'),'typeface')
      const f=family.startsWith('+')||!validFont(family)?theme.bodyFont||font:family
      const fill=fromOOXMLFill(pr,theme)
      const t={text:child(r,'t')?.textContent||'',font:f,size:Math.max(1,num(pr,'sz',2400)*scale/75),
        color:fill.color||theme.tx1||'#222222',spacing:num(pr,'spc')*scale/75,
        bold:xmlFlag(pr,'b'),italic:xmlFlag(pr,'i'),underline:attr(pr,'u','none')!=='none'}
      if(!common.size) common={...t,gradient:fill.gradient,fillOpacity:child(pr,'noFill')?0:fill.color?fill.fillOpacity:1,
        stroke:readStroke(pr,theme,scale/9525),...readEffects(pr,scale/9525)}
      runs.push(t)
    }
  }
  const warp=attr(child(body,'prstTxWarp'),'prst')
  if(Object.hasOwn(warpNames,warp)) common.warp=warp
  const multiple=runs.some(r=>Object.keys(r).some(k=>k!=='text'&&r[k]!==common[k]))
  return {...common,type:'text',runs:multiple?runs:undefined,text:runs.map(r=>r.text).join(''),leading,writingMode:leftFirst?'vertical-lr':vert?'vertical-rl':undefined,
    align:vert?({ctr:'center',b:'left'})[attr(body,'anchor')]||'right':align||'left',
    valign:vert?({center:'middle',right:'bottom'})[align]||'top':({ctr:'middle',b:'bottom'})[attr(body,'anchor')]||'top',wrap:attr(body,'wrap')!=='none'}
}
function readFormula(math){
  function visit(n){
    if(!n) throw Error('缺少公式元素')
    const sequence=()=>Array.from(n.children).filter(v=>!v.localName.endsWith('Pr')).map(visit).join('')
    switch(n.localName){
      case 'r':return child(n,'t')?.textContent||''
      case 'f':return '\\frac{'+visit(child(n,'num'))+'}{'+visit(child(n,'den'))+'}'
      case 'rad':
        if(child(n,'deg')?.textContent) throw Error('高次根式')
        return '\\sqrt{'+visit(child(n,'e'))+'}'
      case 'sSubSup':return '{'+visit(child(n,'e'))+'}_{'+visit(child(n,'sub'))+'}^{'+visit(child(n,'sup'))+'}'
      case 'sSub':return '{'+visit(child(n,'e'))+'}_{'+visit(child(n,'sub'))+'}'
      case 'sSup':return '{'+visit(child(n,'e'))+'}^{'+visit(child(n,'sup'))+'}'
      case 'oMath':case 'e':case 'num':case 'den':case 'sup':case 'sub':return sequence()
      default:throw Error('复杂公式')
    }
  }
  const formula=visit(math)
  mathLayout(formula,32)
  return formula
}
async function importPptx(file){
  const zip=await JSZip.loadAsync(file)
  const warnings=new Set(),assets={},media=new Map(),frameCache=new Map()
  const getXml=async path=>zip.file(path)?xmlDoc(await zip.file(path).async('string')):null
  async function relations(path){
    const entries=await getXml(path.replace(/([^/]+)$/,'_rels/$1.rels'))
    const map=new Map()
    for(const r of entries?.documentElement.children||[]){
      if(attr(r,'TargetMode')==='External'){
        if(attr(r,'Type').endsWith('/hyperlink')){
          const href=sourceLink(attr(r,'Target'))
          if(href)map.set(attr(r,'Id'),{kind:'hyperlink',href})
          else warnings.add('仅保留完整的 HTTPS 资料链接')
        }
        continue
      }
      map.set(attr(r,'Id'),{file:partName(path,attr(r,'Target')),kind:attr(r,'Type').split('/').at(-1)})
    }
    return map
  }
  async function embedded(path){
    if(!path||!zip.file(path)||!/\.(png|jpe?g|webp)$/i.test(path)) return null
    if(!media.has(path)){
      const name='ppt-'+(media.size+1)
      const ext=path.split('.').at(-1).toLowerCase().replace(/^jpg$/,'jpeg')
      assets[name]='data:image/'+ext+';base64,'+await zip.file(path).async('base64')
      media.set(path,name)
    }
    return media.get(path)
  }
  const main='ppt/presentation.xml'
  const doc=await getXml(main)
  if(!doc) throw Error('请选择有效的 .pptx 文件')
  const paths=await relations(main)
  const fonts=await readEmbeddedFonts(zip,doc,paths,warnings)
  const size=desc(doc,'sldSz')
  const sx=W/num(size,'cx',12192000),sy=H/num(size,'cy',6858000),scale=sy*9525
  if(Math.abs(sx-sy)>.001*sy) warnings.add('原演示并非 16:9，已转换至宽屏画布')
  const paletteDoc=await getXml('ppt/theme/theme1.xml'),theme={}
  for(const key of desc(paletteDoc,'clrScheme')?.children||[]){
    const v=key.firstElementChild
    const hex='#'+attr(v,'lastClr',attr(v,'val'))
    if(isColor(hex)) theme[key.localName]=hex
  }
  theme.tx1=theme.dk1;theme.tx2=theme.dk2;theme.bg1=theme.lt1;theme.bg2=theme.lt2
  for(const [role,key] of [['minorFont','bodyFont'],['majorFont','headingFont']]){
    const typeface=attr(desc(desc(paletteDoc,role),'latin'),'typeface')
    if(validFont(typeface)) theme[key]=typeface
  }
  function labelStyle(r,defaultSize=20){
    const family=attr(desc(r,'latin'),'typeface')
    return {font:validFont(family)&&!family.startsWith('+')?family:font,
      size:Math.max(1,num(r,'sz',defaultSize*75)*scale/75)}
  }
  function readTable(tbl,b){
    const tr=childrenNamed(tbl,'tr'),cells=tr.map(r=>childrenNamed(r,'tc'))
    const rows=cells.map(row=>row.map(tc=>{
      const text=childrenNamed(child(tc,'txBody'),'p').map(p=>
        Array.from(p.getElementsByTagNameNS('*','t'),t=>t.textContent).join('')).join('\n')
      const numeric=childrenNamed(child(tc,'extLst'),'ext').some(ext=>
        attr(ext,'uri')===yyExtension&&child(ext,'number')?.namespaceURI===yyNS)
      // Never use cached values. Keep user edits such as 001, 5.00 and 12% verbatim.
      if(numeric&&Number.isFinite(+text)&&String(+text)===text)return +text
      return text
    }))
    if(!checkTable({rows}))return
    const first=cells[0][0],body=cells[1]?.[0],header=child(first,'tcPr'),style=desc(body||first,'rPr')
    const ink=fromOOXMLFill(style,theme).color||'#202128'
    const rule=child(header,'lnT')
    const plain=!!(fromOOXMLFill(rule,theme).color&&num(rule,'w')>0)
    const l={...b,type:'table',rows,color:ink,...labelStyle(style,Math.min(24,b.h/rows.length*.52)),
      padding:Math.max(0,num(header,'marL',114300)*sx),tableStyle:plain?'threeLine':'banded',
      colAlign:(cells[1]||cells[0]).map(x=>({ctr:'center',r:'right'})[attr(desc(x,'pPr'),'algn')]||'left'),
      headerColor:fromOOXMLFill(desc(first,'rPr'),theme).color,
      accent:fromOOXMLFill(plain?rule:header,theme).color,
      stripe:fromOOXMLFill(child(body,'tcPr'),theme).color,
      paper:fromOOXMLFill(plain?header:child(cells[2]?.[0],'tcPr'),theme).color}
    if(plain)l.ruleWidth=num(rule,'w')*sx
    const heights=tr.map(row=>num(row,'h')*sy)
    const widths=childrenNamed(child(tbl,'tblGrid'),'gridCol').map(col=>num(col,'w')*sx)
    if(widths.length===rows[0].length&&widths.every(positive))l.colWidths=widths
    if(heights.every(positive))l.rowHeights=heights
    return l
  }
  async function readChart(el,rels){
    const file=rels.get(relId(desc(el,'chart')))?.file
    if(!file)return
    const graph=await getXml(file)
    const scatter=!!desc(graph,'scatterChart')
    const type=scatter?'scatter':desc(graph,'lineChart')?'line':desc(graph,'pieChart')?'pie':desc(graph,'barChart')?
      attr(desc(graph,'barDir'),'val')==='bar'?'horizontal':'bar':null
    if(!type)return
    const series=Array.from(graph.getElementsByTagNameNS('*','ser'))
    const points=root=>new Map(Array.from(root?.getElementsByTagNameNS('*','pt')||[],pt=>[num(pt,'idx'),desc(pt,'v')?.textContent]))
    const cats=points(child(series[0],scatter?'xVal':'cat'))
    const vals=series.map(s=>points(child(s,scatter?'yVal':'val')))
    if(!cats.size)return
    if(scatter&&series.slice(1).some(s=>{
      const xs=points(child(s,'xVal'))
      return xs.size!==cats.size||Array.from(cats).some(([i,x])=>Number(xs.get(i))!==Number(x))
    })){
      warnings.add('散点图的多个系列使用不同的横坐标，无法用共享横轴表示')
      return
    }
    const data=Array.from(cats,([i,c])=>[scatter?Number(c):c,...vals.map(v=>v.get(i)?.trim()?Number(v.get(i)):null)])
    if(!checkData({data,chartType:type})){
      warnings.add('图表缓存缺少数据，已跳过该图表')
      return
    }
    const axes=childrenNamed(desc(graph,'plotArea'),'valAx')
    const horizontal=axes.find(n=>['b','t'].includes(attr(child(n,'axPos'),'val')))
    const axis=scatter?axes.find(n=>n!==horizontal):axes[0]
    const legend=desc(graph,'legend'),labels=desc(series[0],'dLbls')||desc(graph,'dLbls')
    const fmt=attr(desc(labels,'numFmt'),'formatCode')
    const style=desc(desc(graph,'catAx'),'defRPr')||desc(labels,'defRPr')
    const seriesNames=series.map(s=>desc(child(s,'tx'),'v')?.textContent||'数值')
    const colors=(type==='pie'?childrenNamed(series[0],'dPt'):series).map((s,i)=>{
      const shape=child(s,'spPr')
      return fromOOXMLFill(shape,theme).color||fromOOXMLFill(child(shape,'ln'),theme).color||theme['accent'+(i+1)]||chartPalette[i%chartPalette.length]
    })
    const result={type:'chart',chartType:type,series:seriesNames,data,...labelStyle(style),
      ink:type==='pie'?undefined:fromOOXMLFill(style,theme).color,palette:colors,accent:colors[0],
      legend:!!legend,legendPosition:attr(child(legend,'legendPos'),'val')==='t'?'top':'bottom',
      labels:['showVal','showPercent','showCatName'].some(k=>xmlFlag(desc(labels,k),'val')),
      percent:fmt.includes('%')||xmlFlag(desc(labels,'showPercent'),'val'),
      axis:!!axis&&num(child(axis,'delete'),'val')===0}
    if(/^0(?:\.0{1,6})?%?$/.test(fmt))result.decimals=fmt.split('.')[1]?.replace('%','').length||0
    if(scatter){
      result.scatterLines=[]
      for(const [j,s] of series.entries()){
        const marker=child(s,'marker')
        if(attr(child(marker,'symbol'),'val')==='none')result.scatterLines.push(j)
        else if(child(marker,'size'))result.pointSize=num(child(marker,'size'),'val')/.75
      }
      for(const [tag,key] of [['max','xMax'],['min','xMin'],['majorUnit','xStep']]){
        const tick=desc(horizontal,tag)
        if(tick)result[key]=num(tick,'val')
      }
    }
    if(axis){
      result.gridColor=fromOOXMLFill(desc(child(axis,'majorGridlines'),'ln'),theme).color
      for(const [tag,key] of [['max','max'],['min','min'],['majorUnit','step']]){
        const tick=desc(axis,tag)
        if(tick)result[key]=num(tick,'val')
      }
    }
    try{validateChart(result)}catch{
      delete result.min;delete result.max;delete result.step
      delete result.xMin;delete result.xMax;delete result.xStep
      warnings.add('图表数轴范围已根据数据重算')
      try{validateChart(result)}catch{return}
    }
    return result
  }
  const slides=[],pageIds=new Map(),restoredIds=new Set()
  let master
  const masterKeys=new Map(),masterInherited=new Set()
  const primaryMaster=paths.get(relId(desc(doc,'sldMasterId')))?.file
  const refs=childrenNamed(desc(doc,'sldIdLst'),'sldId')
  const targets=new Map(refs.map(ref=>[paths.get(relId(ref))?.file,uid()]))
  for(const ref of refs){
    const path=paths.get(relId(ref))?.file
    if(!path) throw Error('无法找到幻灯片关系')
    const page=await getXml(path)
    let rels=await relations(path)
    const prefix='s'+(slides.length+1)+'-'
    const originalId=attr(page.getElementsByTagNameNS(yyNS,'page')[0],'key')
    const pageId=originalId&&!restoredIds.has(originalId)?originalId:targets.get(path)
    restoredIds.add(pageId)
    pageIds.set(targets.get(path),pageId)
    const localKeys=new Map(),usedKeys=new Set(),inherited=new Set()
    for(const nv of page.getElementsByTagNameNS(mainP,'cNvPr')){
      const marker=nv.getElementsByTagNameNS(yyNS,'object')[0],value=attr(marker,'key')
      if(value&&attr(marker,'inherited')==='1')inherited.add(value)
      if(value&&!usedKeys.has(value)){
        localKeys.set(attr(nv,'id'),value)
        usedKeys.add(value)
      }
    }
    function objectKey(id){
      if(doingMaster)return masterKeys.get(id)??prefix+id
      if(localKeys.has(id))return localKeys.get(id)
      const key=usedKeys.has(prefix+id)?uid():prefix+id
      usedKeys.add(key);localKeys.set(id,key)
      return key
    }
    const warn=message=>warnings.add('第 '+(slides.length+1)+' 页 '+message)
    async function readPictureFill(prop){
      const fill=child(prop,'blipFill')
      if(!fill)return {}
      const blip=child(fill,'blip')
      const src=await embedded(rels.get(blip?.getAttributeNS(relNS,'embed'))?.file)
      if(!src){warn('无法读取外链或未知格式的图片填充');return {}}
      if(child(fill,'tile')||child(fill,'srcRect')?.attributes.length)warn('图片填充的平铺或裁剪已简化为拉伸')
      return {pictureFill:src,fillOpacity:clamp(num(child(blip,'alphaModFix'),'amt',1e5)/1e5)}
    }
    const mediaInfo=new Map()
    for(const el of page.getElementsByTagNameNS('*','cMediaNode')){
      const id=attr(desc(el,'spTgt'),'spid')
      mediaInfo.set(id,{volume:clamp(num(el,'vol',80000)/1e5)})
    }
    const animation=new Map()
    let lastStart=0,groupEnd=0,order=0
    for(const ct of page.getElementsByTagNameNS('*','cTn')){
      if(ct.closest('[nodeType="interactiveSeq"]'))continue
      const cls=attr(ct,'presetClass')
      if(cls==='mediacall'&&/^play/i.test(attr(desc(ct,'cmd'),'cmd'))&&['withEffect','afterEffect'].includes(attr(ct,'nodeType'))){
        const id=attr(desc(ct,'spTgt'),'spid')
        const delay=num(desc(child(ct,'stCondLst'),'cond'),'delay')
        mediaInfo.set(id,{...mediaInfo.get(id),autoplay:true,mediaDelay:Number.isFinite(delay)?delay:0})
      }
      if(!['entr','emph','path','exit'].includes(cls)) continue
      const shape=desc(ct,'spTgt')
      const type=cls==='exit'?({10:'fadeOut',1:'hide',22:'wipeOut'})[num(ct,'presetID')]:
        cls==='path'?'move':cls==='emph'?(desc(ct,'animRot')?'spin':desc(ct,'animScale')?'scale':null):({1:'appear',10:'fade',2:num(ct,'presetSubtype')===8?'left':'rise',23:'zoom',22:'wipe'})[num(ct,'presetID')]
      if(type&&shape){
        const behavior=desc(ct,'animEffect')||desc(ct,'animScale')||desc(ct,'anim')||desc(ct,'animMotion')||desc(ct,'animRot')
        const effect={type,duration:num(desc(behavior,'cTn'),'dur',num(ct,'dur',500))||500,trigger:({withEffect:'with',afterEffect:'after'})[attr(ct,'nodeType')]||'click'}
        if(type==='wipe'||type==='wipeOut'){
          const match=/^wipe\((up|right|left|down)\)$/.exec(attr(behavior,'filter'))
          effect.direction=match?.[1]||({1:'up',2:'right',4:'down',8:'left'})[num(ct,'presetSubtype')]||directionOf(effect)
        }
        const clock=desc(behavior,'cTn')
        const accel=num(clock,'accel'),decel=num(clock,'decel')
        if(accel||decel) effect.easing=accel&&decel?'easeInOut':accel?'easeIn':'easeOut'
        if(repeatable(type)){
          const loops=num(clock,'repeatCount',num(ct,'repeatCount',1000))/1000
          if(loops>1&&loops<=1000&&Number.isInteger(loops))effect.repeat=loops
          else if(loops!==1)warn('不定次、非整数或超出范围的动画循环已简化')
          if(['true','1'].includes(attr(clock,'autoRev',attr(ct,'autoRev'))))effect.autoReverse=true
        }
        if(type==='scale') effect.factor=num(child(behavior,'by')||child(behavior,'to'),'x',100000)/1e5
        if(type==='spin') effect.degrees=num(behavior,'by',21600000)/60000
        if(type==='move'){
          try{
            const data=readMotionPath(attr(behavior,'path'))
            if(!data) throw Error('未识别路径')
            Object.assign(effect,data);trajectory(effect)
          }catch{warn('未识别运动路径，已保留静态对象');continue}
        }
        if(effect.trigger==='click') lastStart=groupEnd=0
        const offset=num(desc(child(ct,'stCondLst'),'cond'),'delay')
        const start=Number.isFinite(offset)?offset:0
        const delay=start-(effect.trigger==='after'?groupEnd:effect.trigger==='with'?lastStart:0)
        if(delay>0) effect.delay=delay
        else if(delay<0&&Number.isSafeInteger(start)&&start>=0)effect.at=start
        lastStart=start
        groupEnd=Math.max(groupEnd,start+effectDuration(effect))
        effect.order=order++
        const id=attr(shape,'spid')
        if(!animation.has(id)) animation.set(id,[])
        animation.get(id).push(effect)
      }
    }
    async function tree(el){
      const result=[]
      for(let shape of el?.children||[]){
        let formula,webview,modelFallback
        if(shape.localName==='AlternateContent'){
          const choice=child(shape,'Choice')?.firstElementChild
          const math=desc(choice,'oMath')
          if(math){
            try{formula=readFormula(math)}catch{}
          }
          const webRef=desc(choice,'webextensionref')
          if(webRef?.namespaceURI===webNamespace){
            const relation=rels.get(relId(webRef))
            if(relation?.kind==='webextension'){
              try{webview=readWebExtension(await getXml(relation.file))}catch{}
            }
          }
          if(desc(choice,'model3d')){
            modelFallback=child(child(shape,'Fallback'),'pic')
            shape=choice
          }else if(formula)shape=choice
          else{
            shape=child(shape,'Fallback')?.firstElementChild||choice
            if(!webview)warn('扩展对象已使用兼容表示')
          }
        }
        const tag=shape?.localName
        if(!['pic','sp','grpSp','graphicFrame','cxnSp'].includes(tag)) continue
        if(doingMaster&&desc(shape,'ph')) continue
        const nv=desc(shape,'cNvPr')
        const prop=child(shape,'spPr')||child(shape,'grpSpPr')
        const xf=child(prop,'xfrm')||child(shape,'xfrm')
        const off=child(xf,'off'),ext=child(xf,'ext')
        const name=attr(nv,'name'),id=attr(nv,'id',uid())
        const b={name,id:objectKey(id),x:num(off,'x')*sx,y:num(off,'y')*sy,w:Math.max(.01,num(ext,'cx')*sx),h:Math.max(.01,num(ext,'cy')*sy),
          rotate:num(xf,'rot')/6e4,flipH:xmlFlag(xf,'flipH'),flipV:xmlFlag(xf,'flipV')}
        if(attr(nv,'descr'))b.alt=attr(nv,'descr')
        if(!doingMaster&&animation.has(id)) storeEffects(b,animation.get(id))
        if(name.startsWith('!!')) b.morph=name.slice(2)||undefined
        const click=child(nv,'hlinkClick')
        if(attr(click,'action')==='ppaction://hlinksldjump'){
          const link=rels.get(relId(click))
          if(link?.kind==='slide'&&targets.has(link.file))b.jump=targets.get(link.file)
          else warn('已跳过缺少目标的页内链接')
        }else if(click&&!attr(click,'action')){
          const link=rels.get(relId(click))
          if(link?.href)b.href=link.href
        }
        if(!xf){
          warn('母版占位符无独立坐标，采用顺序布局')
          Object.assign(b,{x:72,y:68+result.length*125,w:1136,h:112})
        }
        const geo=attr(child(prop,'prstGeom'),'prst')
        if(geo==='roundRect') b.radius=Math.min(b.w,b.h)*clamp(parseFloat(attr(desc(prop,'gd'),'fmla').split(' ')[1]||16667)/1e5,0,.5)
        const {shadow,glow}=readEffects(prop,sx)
        if(shadow) b.shadow=shadow
        if(desc(prop,'blur')) b.blur=num(desc(prop,'blur'),'rad')*sx
        if(formula){
          const rPr=desc(desc(shape,'oMath'),'rPr')
          result.push({...b,type:'formula',formula,color:fromOOXMLFill(rPr,theme).color||'#202128',size:num(rPr,'sz',2400)*scale/75})
        }else if(tag==='grpSp'){
          const xs=child(xf,'chExt'),xy=child(xf,'chOff')
          const children=await tree(shape)
          const curved=await restorePathText(shape,nv,b,children,assets)
          if(curved){result.push(curved);continue}
          for(const item of children){item.x-=num(xy,'x')*sx;item.y-=num(xy,'y')*sy}
          const group={...b,type:'group',children,viewW:num(xs,'cx')*sx||b.w,viewH:num(xs,'cy')*sy||b.h}
          const recovered=await recoverGroupFlow(shape,nv,group,assets)
          if(!recovered.flow&&attr(nv.getElementsByTagNameNS(yyNS,'object')[0],'arrange'))
            warn(layerTitle(group)+' 自动排版未恢复，已保留文件中的实际位置')
          result.push(recovered)
        }else if(tag==='pic'){
          const blip=desc(shape,'blip')
          const src=await embedded(rels.get(blip?.getAttributeNS(relNS,'embed'))?.file)
          if(!src){warn('无法读取外链图片或不支持的图片格式');continue}
          if(webview){
            delete b.jump;delete b.href
            result.push({...b,...webview,type:'webview',poster:src,opacity:clamp(num(desc(blip,'alphaModFix'),'amt',1e5)/1e5)})
            continue
          }
          const r=desc(shape,'srcRect')
          const crop={left:num(r,'l')/1e5,right:num(r,'r')/1e5,top:num(r,'t')/1e5,bottom:num(r,'b')/1e5}
          const stream=desc(shape,'media')
          const file=rels.get(stream?.getAttributeNS(relNS,'embed'))?.file
          if(file&&zip.file(file)&&/\.(mp3|wav|mp4)$/i.test(file)){
            const type=({mp4:'video/mp4',mp3:'audio/mpeg',wav:'audio/wav'})[file.split('.').at(-1).toLowerCase()]
            result.push(await recoverPictureFrame(shape,nv,{...b,...mediaInfo.get(id),type:'media',src:'data:'+type+';base64,'+await zip.file(file).async('base64'),poster:assets[src]},assets[src],frameCache))
          }else{
            const image={...b,type:'image',stroke:readStroke(prop,theme,sx),src,fit:'fill',mask:geo==='ellipse'?'ellipse':undefined,opacity:clamp(num(desc(blip,'alphaModFix'),'amt',1e5)/1e5)}
            if(child(prop,'custGeom')){
              const d=importPath(prop,b.w,b.h)
              if(d) image.mask={d,viewW:b.w,viewH:b.h}
              else warn('自定义图片蒙版已近似为矩形')
            }
            if(Object.values(crop).every(unit)&&crop.left+crop.right<1&&crop.top+crop.bottom<1) image.crop=crop
            else warn('已略过超出原图的裁剪范围')
            result.push(await recoverPictureFrame(shape,nv,image,assets[src],frameCache))
          }
        }else if(tag==='graphicFrame'){
          const model=desc(shape,'model3d'),tbl=desc(shape,'tbl')
          if(tbl){
            const table=readTable(tbl,b)
            if(table)result.push(table)
            else warn('表格中存在无法读取的合并单元格')
          }else if(model){
            const glb=rels.get(model.getAttributeNS(relNS,'embed'))?.file
            const raster=child(model,'raster')
            const imageOf=el=>embedded(rels.get(child(el,'blip')?.getAttributeNS(relNS,'embed'))?.file)
            const cached=await imageOf(raster)
            const src=cached||await imageOf(child(modelFallback,'blipFill'))
            const u=desc(model,'meterPerModelUnit'),pre=desc(model,'preTrans')
            if(!glb||!src||!zip.file(glb)){warn('未读取到完整 3D 资源');continue}
            const data=await zip.file(glb).async('base64')
            const unit=num(u,'n',1)/num(u,'d',1)
            const offset=['dx','dy','dz'].map(k=>num(pre,k))
            const angles=child(child(model,'trans'),'rot')
            const rotation=Object.fromEntries(['x','y','z'].map(k=>[k,num(angles,'a'+k)/60000]))
            const lighting=readModelRig(model)
            const info={unit,offset,data,rotation,poster:assets[src],...(lighting?{lighting}:{})}
            const bake=embeddedBake(data)
            if(bake)info.bake=bake
            const base={...b,type:'model3d',model:info}
            const layer=await recoverPictureFrame(shape,nv,base,assets[src],frameCache)
            const view=readModelView(model,num(ext,'cy'))
            const marker=nv.getElementsByTagNameNS(yyNS,'object')[0]
            // Early decks predate frame stamps. Require both the original
            // identity and the old media naming scheme for these packages.
            const early=attr(marker,'key')&&!attr(marker,'frameStamp')&&!attr(marker,'frame')&&/^ppt\/media\/yy-\d+\.glb$/.test(glb)
            const renderer={name:attr(raster,'rName'),version:attr(raster,'rVer')}
            const oldCache=renderer.name==='Office3DRenderer'&&renderer.version==='16.0.8326'&&
              (layer!==base||early)&&view&&sameModelView(modelView(info),view)
            if(cached&&!oldCache){
              layer.officePreview='poster'
              if(validModelRenderer(renderer)&&renderer.name!=='Yingye')info.sourceRenderer=renderer
            }
            if(!view)warn('三维相机或视口暂不支持，重新导出时将使用默认取景')
            else if((layer!==base||early)&&view.mode==='object'&&view.height===num(ext,'cx')&&
              view.z===exampleView.z&&view.fov===exampleView.fov&&view.size===Math.round(view.height*1.57)){
              delete layer.officePreview
              delete info.sourceRenderer
              warn('旧版映页三维模型已改用与预览一致的固定视口')
            }else if(!sameModelView(modelView(info),view))info.sourceView=view
            result.push(layer)
          }else{
            const chart=await readChart(shape,rels)
            if(chart) result.push({...b,...chart})
            else warn('暂不支持此图表或 SmartArt')
          }
        }else{
          const fill={...fromOOXMLFill(prop,theme),...await readPictureFill(prop)}
          const ln=child(prop,'ln')
          const stroke=readStroke(prop,theme,sx)
          if(tag==='cxnSp'||geo==='line'){
            const start=desc(shape,'stCxn'),end=desc(shape,'endCxn')
            result.push({...b,type:'line',stroke,from:start?objectKey(attr(start,'id')):undefined,to:end?objectKey(attr(end,'id')):undefined,arrow:!!desc(ln,'tailEnd')})
            continue
          }
          const text=child(shape,'txBody'),hasText=text&&desc(text,'t')
          if(fill.fillOpacity!==0||stroke||!hasText){
            const layer={...b,type:geo==='ellipse'?'ellipse':'rect',...fill,stroke}
            if(child(prop,'custGeom')){
              const d=importPath(prop,b.w,b.h)
              if(d){layer.d=d;layer.type='path';layer.viewW=b.w;layer.viewH=b.h}
              else warn('自定义路径已近似为矩形')
            }else if(geo&&!['rect','roundRect','ellipse'].includes(geo)) warn('预设形状 '+geo+' 已近似为矩形')
            if(hasText){layer.id+='-bg';delete layer.morph;delete layer.jump;delete layer.href;storeEffects(layer,[])}
            result.push(layer)
          }
          if(hasText){
            const props=child(text,'bodyPr')
            const mark=props?.getElementsByTagNameNS('urn:yingye:layout','columns')[0]
            // Only remove insets we inserted for fallback readers. Respect subsequent Office edits.
            const ours=mark&&attr(props,'vert')==='eaVert'&&num(mark,'top',-1)===num(props,'tIns')&&num(mark,'bottom',-1)===num(props,'bIns')
            const x=num(props,'lIns')*sx,y=ours?0:num(props,'tIns')*sy
            const frame={...b,glow,...readImportedText(text,theme,scale),...await readPictureFill(desc(text,'rPr')),x:b.x+x,y:b.y+y,w:Math.max(1,b.w-x-num(props,'rIns')*sx),h:Math.max(1,b.h-y-(ours?0:num(props,'bIns')*sy))}
            result.push(await recoverTextFlow(shape,nv,frame))
          }
        }
      }
      return result
    }
    let doingMaster=false
    if(!master&&primaryMaster){
      const masterDoc=await getXml(primaryMaster)
      const reserved=new Set()
      for(const nv of masterDoc?.getElementsByTagNameNS(mainP,'cNvPr')||[]){
        const mark=nv.getElementsByTagNameNS(yyNS,'object')[0]
        const key=attr(mark,'key').replace(/^master\//,'')
        if(!key||reserved.has(key))continue
        masterKeys.set(attr(nv,'id'),key);reserved.add(key)
        if(attr(mark,'inherited')==='1')masterInherited.add(key)
      }
      const pageRels=rels
      rels=await relations(primaryMaster)
      doingMaster=true
      master=await tree(desc(masterDoc,'spTree'))
      doingMaster=false
      rels=pageRels
    }
    const layers=await tree(desc(page,'spTree'))
    // Preserve any changes made in another editor. Only discard exact
    // copies of the parent action marked by our writer for compatibility.
    function compactLinks(layers,source,markers=inherited){
      for(const item of layers){
        if(source&&markers.has(item.id)&&item.jump===source.jump&&item.href===source.href){
          delete item.jump;delete item.href
        }
        if(item.children)compactLinks(item.children,item.jump||item.href?item:source,markers)
      }
    }
    if(masterInherited.size&&slides.length===0)compactLinks(master,undefined,masterInherited)
    if(inherited.size)compactLinks(layers)
    readSchedule(page.getElementsByTagNameNS(yyNS,'page')[0],layers,warn)
    const interactions=readObjectTriggers(page,layers,localKeys,warn)
    const notesPath=[...rels.values()].find(r=>r.kind==='notesSlide')?.file
    let notes=''
    if(notesPath){
      const note=await getXml(notesPath)
      for(const sp of note.getElementsByTagNameNS('*','sp')){
        if(attr(desc(sp,'ph'),'type')==='body'){
          // Formatting changes split one line into several runs. Only real
          // paragraph and line breaks should add newlines to speaker notes.
          notes=childrenNamed(child(sp,'txBody'),'p').map(para=>Array.from(para.children,run=>
            run.localName==='br'?'\n':child(run,'t')?.textContent||'').join('')).join('\n')
        }
      }
    }
    const timing=desc(page,'transition')
    const transition=timing?.firstElementChild?.localName
    const advance=timing?.hasAttribute('advTm')?num(timing,'advTm'):undefined
    const duration=Number(timing?.getAttributeNS('http://schemas.microsoft.com/office/powerpoint/2010/main','dur'))
    slides.push({id:pageId,...(interactions.length?{interactions}:{}),title:attr(desc(page,'cSld'),'name'),type:'canvas',master:['0','false'].includes(attr(page.documentElement,'showMasterSp'))?false:undefined,bg:fromOOXMLFill(desc(page,'bgPr'),theme).color||theme.bg1||'#FFFFFF',layers,notes,
      advance:advance>=0&&advance<=3600000?advance:undefined,duration:duration>0?duration:undefined,
      advanceOnClick:['0','false'].includes(attr(timing,'advClick'))?false:undefined,
      direction:({l:'left',r:'right',u:'up',d:'down'})[attr(timing?.firstElementChild,'dir')],
      transition:transitions.includes(transition)?transition:undefined})
  }
  const restoreTarget=l=>{if(l.jump)l.jump=pageIds.get(l.jump)}
  walk(master,restoreTarget)
  for(const s of slides)walk(s.layers,restoreTarget)
  const p={name:file.name?.replace(/\.pptx$/i,'')||'导入的演示',slides,theme:'pine',assets,master:master?.length?master:undefined,design:{tokens:theme}}
  if(fonts.length)p.fonts=fonts
  ensureValid(p)
  return {project:p,warnings:[...warnings]}
}
