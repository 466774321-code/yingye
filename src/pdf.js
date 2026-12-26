// A fixed-layout handout for readers without a presentation engine. Paint
// the visual layer exactly once. Links, bookmarks and an invisible Unicode
// index remain distinct PDF objects. No media, scripts or remote fonts.
async function exportPdf(input=project,options={}){
  const p=copyTree(withProjectIds(input))
  await prepareFonts(p)
  ensureValid(p)
  enforceDelivery(p,'pdf',options)
  const width=Math.round(options.width??1920),quality=options.quality??.958
  if(!Number.isInteger(width)||width<320||width>5120||!unit(quality)||quality===0)throw Error('PDF 宽度须为 320 到 5120 像素，质量应大于 0 且不超过 1')
  const enc=new TextEncoder(),parts=[],offsets=[0]
  let length=0
  const put=value=>{
    const bytes=typeof value==='string'?enc.encode(value):value
    length+=bytes.length
    parts.push(bytes)
  }
  const hex=(n,size=2)=>n.toString(16).toUpperCase().padStart(size,'0')
  const utf16=s=>String(s).split('').map(ch=>hex(ch.charCodeAt(0),4)).join('')
  const label=s=>'<FEFF'+utf16(s)+'>'
  const ascii=s=>'<'+Array.from(enc.encode(s),n=>hex(n)).join('')+'>'
  const number=n=>Number.isFinite(n)?+n.toFixed(5):0
  const values=a=>a.map(number).join(' ')
  const reserve=()=>offsets.push(null)-1
  const ref=id=>id+' 0 R'
  function object(id,body,stream){
    offsets[id]=length
    put(id+' 0 obj\n')
    if(stream!=null){
      const data=typeof stream==='string'?enc.encode(stream):stream
      put('<< '+body+' /Length '+data.length+' >>\nstream\n')
      put(data);put('\nendstream')
    }else put('<< '+body+' >>')
    put('\nendobj\n')
    return ref(id)
  }
  put('%PDF-1.7\n');put(Uint8Array.of(37,224,225,226,227,10))
  const pages=reserve(),catalog=reserve(),info=reserve(),toc=reserve()
  const slides=p.slides.map(()=>reserve()),marks=p.slides.map(()=>reserve())
  const byPage=new Map(p.slides.map((s,i)=>[s.id,slides[i]]))
  // Each subset uses at most 240 one-byte identifiers. The glyph has an
  // advance and no marks. ToUnicode maps it to the actual Unicode scalar.
  const blank=object(reserve(),'','1000 0 d0\n'),subsets=[],seen=new Map()
  function symbol(ch){
    if(!seen.has(ch)){
      if(!subsets.length||subsets.at(-1).letters.length===240)
        subsets.push({key:'S'+subsets.length,id:reserve(),letters:[]})
      const set=subsets.at(-1),code=hex(set.letters.push(ch))
      seen.set(ch,{set,code})
    }
    return seen.get(ch)
  }
  function finishFont({id,letters}){
    const names=letters.map((_,i)=>'/c'+(i+1))
    let pairs=''
    for(let i=0;i<letters.length;i+=100){
      const chunk=letters.slice(i,i+100)
      pairs+=chunk.length+' beginbfchar\n'
      pairs+=chunk.map((ch,j)=>'<'+hex(i+j+1)+'> <'+utf16(ch)+'>\n').join('\n')+'\nendbfchar\n'
    }
    const cmap=object(reserve(),'','/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n'+
      '/CIDSystemInfo << /Registry (Yingye) /Ordering (Unicode) /Supplement 0 >> def\n/CMapName /YingyeText def\n/CMapType 2 def\n'+
      '1 begincodespacerange\n<01> <F0>\nendcodespacerange\n'+pairs+
      'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n')
    object(id,'/Type /Font /Subtype /Type3 /FontBBox [0 -200 1000 800] /FontMatrix [0.001 0 0 0.001 0 0] '+
      '/FirstChar 1 /LastChar '+letters.length+' /Widths ['+letters.map(()=>1000).join(' ')+'] '+
      '/Encoding << /Type /Encoding /Differences [1 '+names.join(' ')+'] >> '+
      '/Resources << >> /CharProcs << '+names.map(n=>n+' '+blank).join(' ')+' >> /ToUnicode '+cmap)
  }
  for(const [i,slide] of p.slides.entries()){
    const page=staticScene(pageAt(p,i),options.state??p.staticState)
    const images=await readyImages(page.layers)
    const picture=paintPage(canvasOf(width,width*H/W),page,images)
    const jpg=await new Promise((done,fail)=>picture.toBlob(v=>v?done(v):fail(Error('PDF 页面编码失败')),'image/jpeg',quality))
    const image=object(reserve(),'/Type /XObject /Subtype /Image /Width '+picture.width+' /Height '+picture.height+
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',new Uint8Array(await jpg.arrayBuffer()))
    picture.width=picture.height=1
    let content='q\n960 0 0 540 0 0 cm\n/Art Do\nQ\n'
    const fonts=new Map(),links=[],hidden=new Set(),indexed=new Set(),masks=new Map()
    const px=.75
    function indexText(str,matrix,x,top,w,h,vertical=false){
      if(!str?.trim()||w<=0||h<=0)return
      const a=transformPoint(matrix,x+ (vertical ? .25*h : 0),top+(vertical?0:.8*h))
      const b=transformPoint(matrix,x+(vertical ? .25*h : w),top+(vertical?w:.8*h))
      const d=transformPoint(matrix,x+(vertical?1.25*h:0),top+(vertical?0:-.2*h))
      const key=str+'@'+Math.round(a.x/16)+','+Math.round(a.y/16)
      if(indexed.has(key))return
      indexed.add(key)
      const chars=Array.from(str),n=chars.length
      const tm=values([(b.x-a.x)*px/n,(a.y-b.y)*px/n,(d.x-a.x)*px,(a.y-d.y)*px,a.x*px,(H-a.y)*px])
      content+='BT 3 Tr '+tm+' Tm\n'
      let prior='',bytes=''
      for(const glyph of chars){
        const {set,code}=symbol(glyph)
        if(set.key!==prior){
          if(bytes)content+='<'+bytes+'> Tj\n'
          content+='/'+set.key+' 1 Tf\n'
          fonts.set(set.key,ref(set.id))
          prior=set.key;bytes=''
        }
        bytes+=code
      }
      content+='<'+bytes+'> Tj ET\n'
    }
    for(const {layer:l,box:b,parentId,matrix:m} of nodesOf(page)){
      if(!l.opacity||l.reveal===0||hidden.has(parentId)){hidden.add(l.id);continue}
      const clip=inheritedClip(masks,l,parentId,m)
      if(b.x+b.w<=0||b.y+b.h<=0||b.x>=W||b.y>=H)continue
      const url=sourceLink(l.href)
      const visible=clip||url||l.jump?projectedHit(hitOutline(l,images.get(imageFor(l))),m,clip,true):null
      if(visible&&!visible.length)continue
      if((l.jump&&byPage.has(l.jump))||url){
        const link=intersect(bounds(visible),{x:0,y:0,w:W,h:H})
        if(!link.w||!link.h)continue
        const rect=values([link.x*px,(H-link.y-link.h)*px,(link.x+link.w)*px,(H-link.y)*px])
        const action=url?'/A << /S /URI /URI '+ascii(url)+' >>':'/Dest ['+ref(byPage.get(l.jump))+' /Fit]'
        links.push(object(reserve(),'/Type /Annot /Subtype /Link /Border [0 0 0] /Rect ['+rect+'] /Contents '+label(l.alt||layerTitle(l))+' '+action))
      }
      if(options.searchable===false)continue
      if(l.type==='text'){
        if(l.warp||l.textPath)indexText(l.text.replaceAll('\n',' '),m,0,0,l.w,l.h)
        else if(vertical(l)){
          for(const c of columnPositions(l))indexText(c.row.parts.map(r=>r.text).join(''),m,c.x-c.row.size/2,c.y,c.row.width,c.row.size,true)
        }else{
          let y=l.valign==='middle'?(l.h-l.textHeight)/2:l.valign==='bottom'?l.h-l.textHeight:0
          for(const row of l.textRows){
            const x=l.align==='center'?(l.w-row.width)/2:l.align==='right'?l.w-row.width:0
            indexText(row.parts.map(r=>r.text).join(''),m,x,y+(row.height-row.size)/2,row.width,row.size)
            y+=row.height
          }
        }
      }else if(l.type==='table'||l.type==='chart'){
        const draw=l.type==='table'?paintTable:paintChart
        draw(canvasOf(1,1).getContext('2d'),l,(v,x,y,w,h)=>indexText(v,m,x,y,w,h))
      }else if(l.type==='formula')indexText(l.formula,m,0,0,l.w,l.h)
    }
    const data=object(reserve(),'',content)
    const rsrc=Array.from(fonts,([key,r])=>'/'+key+' '+r).join(' ')
    object(slides[i],'/Type /Page /Parent '+ref(pages)+' /MediaBox [0 0 960 540] /Resources << /XObject << /Art '+image+' >> /Font << '+rsrc+' >> >> /Contents '+data+' /Annots ['+links.join(' ')+']')
    const neighbors=(i?' /Prev '+ref(marks[i-1]):'')+(i+1<marks.length?' /Next '+ref(marks[i+1]):'')
    object(marks[i],'/Title '+label(slide.title||('第 '+(i+1)+' 页'))+' /Parent '+ref(toc)+' /Dest ['+ref(slides[i])+' /Fit]'+neighbors)
    options.progress?.(i+1,p.slides.length)
  }
  subsets.forEach(finishFont)
  object(pages,'/Type /Pages /Count '+slides.length+' /Kids ['+slides.map(ref).join(' ')+']')
  object(toc,'/Type /Outlines /Count '+marks.length+' /First '+ref(marks[0])+' /Last '+ref(marks.at(-1)))
  object(catalog,'/Type /Catalog /Pages '+ref(pages)+' /Outlines '+ref(toc)+' /Lang (zh-CN)')
  object(info,'/Title '+label(p.name)+' /Creator '+label('映页'))
  if(offsets.includes(null)||length>9999999999)throw Error('PDF 文件过大或有缺失对象')
  const end=length
  put('xref\n0 '+offsets.length+'\n0000000000 65535 f \n')
  put(offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join(''))
  put('trailer\n<< /Size '+offsets.length+' /Root '+ref(catalog)+' /Info '+ref(info)+' >>\nstartxref\n'+end+'\n%%EOF\n')
  return new Blob(parts,{type:'application/pdf'})
}
