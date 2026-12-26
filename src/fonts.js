// Embedded OpenType 0x00020001, uncompressed and never subset.
// https://www.w3.org/submissions/EOT/  and Microsoft OpenType OS/2.fsType.
function fontBytes(data){
  return Uint8Array.from(atob(data.slice(data.indexOf(',')+1)),s=>s.charCodeAt(0))
}
function fontDetails(bytes){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  if(bytes.length<12||![0x00010000,0x4f54544f].includes(v.getUint32(0))) return null
  const tables=new Map()
  for(let i=0;i<v.getUint16(4);i++){
    const start=12+i*16
    const tag=String.fromCharCode(...bytes.slice(start,start+4))
    const offset=v.getUint32(start+8),length=v.getUint32(start+12)
    if(offset+length>v.byteLength) return null
    tables.set(tag,new DataView(bytes.buffer,bytes.byteOffset+offset,length))
  }
  const os=tables.get('OS/2'),head=tables.get('head'),name=tables.get('name')
  if(!os||os.byteLength<64||!name||!head||head.byteLength<12) return null
  const names=new Map()
  for(let i=0;i<name.getUint16(2);i++){
    const q=6+i*12
    if(name.getUint16(q)!==3||name.getUint16(q+4)!==0x409) continue
    const offset=name.getUint16(4)+name.getUint16(q+10),length=name.getUint16(q+8)
    const id=name.getUint16(q+6)
    if(![1,2,4,5].includes(id)||offset+length>name.byteLength) continue
    names.set(id,new TextDecoder('utf-16be').decode(new Uint8Array(name.buffer,name.byteOffset+offset,length)))
  }
  const flags=os.getUint16(8),style=os.getUint16(62)
  const family=names.get(1)
  const eligible=!!family&&!tables.has('fvar')&&!(flags&0x206)
  return {os,head,flags,names,family,eligible,bold:!!(style&32),italic:!!(style&1)}
}
function embeddedHeader(size,info){
  const {os,head,names,flags,italic}=info
  const labels=[1,2,5,4].map(id=>names.get(id)||'')
  const start=80+labels.reduce((sum,s)=>sum+4+2*s.length,0)+4
  const data=new Uint8Array(start),out=new DataView(data.buffer)
  const word=(offset,n)=>out.setUint16(offset,n,true)
  const dword=(offset,n)=>out.setUint32(offset,n,true)
  dword(0,start+size);dword(4,size);dword(8,0x20001)
  for(let k=0;k<10;k++) data[16+k]=os.getUint8(32+k)
  data[26]=1;data[27]=Number(italic)
  dword(28,os.getUint16(4));word(32,flags);word(34,0x504c)
  for(let k=0;k<16;k+=4) dword(36+k,os.getUint32(42+k))
  if(os.byteLength>=86){dword(52,os.getUint32(78));dword(56,os.getUint32(82))}
  dword(60,head.getUint32(8))
  let offset=80
  for(const text of labels){
    word(offset+2,text.length*2)
    offset+=4
    for(let i=0;i<text.length;i++){word(offset,text.charCodeAt(i));offset+=2}
  }
  return data
}
function embeddedBytes(bytes,info){
  const header=embeddedHeader(bytes.length,info)
  const data=new Uint8Array(header.length+bytes.length)
  data.set(header);data.set(bytes,header.length)
  return data
}
const fontVariant=info=>info.italic?(info.bold?'boldItalic':'italic'):(info.bold?'bold':'regular')
// Only accept a complete, static face in the same uncompressed EOT layout
// that we emit. Check the typeface, style and embedding flags on the font
// itself as well as the wrapper, then let the browser validate the bytes.
async function readEmbeddedFace(data,name,variant){
  if(data.length<100||!validFont(name))return
  const v=new DataView(data.buffer,data.byteOffset,data.length)
  if(v.getUint32(0,true)!==data.length||v.getUint32(8,true)!==0x20001||
     v.getUint32(12,true)!==0||v.getUint16(34,true)!==0x504c)return
  const start=data.length-v.getUint32(4,true)
  if(start<100||start>=data.length)return
  const bytes=data.subarray(start),info=fontDetails(bytes)
  if(!info?.eligible||info.family!==name||fontVariant(info)!==variant)return
  const header=embeddedHeader(bytes.length,info)
  if(start!==header.length||!header.every((value,i)=>value===data[i]))return
  await new FontFace(name,bytes).load()
  const type=bytes[0]===0?'font/ttf':'font/otf'
  return {name,data:await readURL(new Blob([bytes],{type})),embed:true}
}
async function readEmbeddedFonts(zip,doc,paths,warnings){
  const root=doc.documentElement
  const items=childrenNamed(child(root,'embeddedFontLst'),'embeddedFont')
  if(!items.length)return []
  const result=[],families=new Map()
  for(const item of items){
    const name=attr(child(item,'font'),'typeface')
    const parts=Array.from(item.children).filter(n=>['regular','bold','italic','boldItalic'].includes(n.localName))
    const key=name.toLowerCase()
    if(families.has(key)||parts.length!==1){
      families.set(key,null)
      warnings.add('同名字体含多个字形或缺少字体关系，保留文字与字体名称')
    }else families.set(key,{name,part:parts[0]})
  }
  for(const entry of families.values()){
    if(!entry)continue
    const {name,part}=entry,rel=paths.get(relId(part))
    const file=rel?.kind==='font'&&zip.file(rel.file)
    let face
    if(file&&!xmlFlag(root,'saveSubsetFonts')){
      try{face=await readEmbeddedFace(await file.async('uint8array'),name,part.localName)}
      catch{/* An unreadable font part must not prevent editing the slides. */}
    }
    if(face)result.push(face)
    else warnings.add('有内嵌字体无法恢复为完整可编辑字库，已保留字体名称，请在目标设备检查排版')
  }
  return result
}
async function embedFonts(zip,p,pres){
  const requested=(p.fonts||[]).filter(f=>f.embed)
  if(!requested.length) return
  const path='ppt/_rels/presentation.xml.rels'
  let rels=await zip.file(path).async('string')
  const list=pres.createElementNS(mainP,'p:embeddedFontLst')
  for(const [i,f] of requested.entries()){
    const bytes=fontBytes(f.data),info=fontDetails(bytes)
    if(!info?.eligible||info.family!==f.name) throw Error(f.name+' 无法嵌入。请在检查面板关闭嵌入，或使用可编辑的静态 TTF/OTF 正确字体名。')
    const id='rIdFont'+(i+1),name='font'+(i+1)+'.fntdata'
    zip.file('ppt/fonts/'+name,embeddedBytes(bytes,info))
    rels=rels.replace('</Relationships>','<Relationship Id="'+id+'" Type="'+relNS+'/font" Target="fonts/'+name+'"/></Relationships>')
    const item=pres.createElementNS(mainP,'p:embeddedFont')
    const face=pres.createElementNS(mainP,'p:font')
    face.setAttribute('typeface',f.name)
    const variant=fontVariant(info)
    const part=pres.createElementNS(mainP,'p:'+variant)
    part.setAttributeNS(relNS,'r:id',id)
    item.append(face,part);list.append(item)
  }
  pres.documentElement.setAttribute('embedTrueTypeFonts','1')
  pres.documentElement.setAttribute('saveSubsetFonts','0')
  const notes=child(pres.documentElement,'notesSz')
  pres.documentElement.insertBefore(list,notes.nextSibling)
  zip.file(path,rels)
  const content=await zip.file('[Content_Types].xml').async('string')
  zip.file('[Content_Types].xml',content.replace('</Types>','<Default Extension="fntdata" ContentType="application/x-fontdata"/></Types>'))
}
// Probe only faces the presentation requests, plus their local substitutes.
// FontFaceSet.check() also returns true when no face with that name exists.
async function fontReport(p=project,scenes){
  const used=new Map(),local=new Map(),custom=new Map((p.fonts||[]).map(f=>[f.name.toLowerCase(),f]))
  const requests=new Map()
  const add=(name,i,objectId,fallbacks=[])=>{
    if(!validFont(name))return
    if(!used.has(name))used.set(name,new Set())
    used.get(name).add(i)
    if(!requests.has(name))requests.set(name,new Map())
    const key=JSON.stringify([i,objectId,fallbacks])
    requests.get(name).set(key,{index:i,objectId,fallbacks})
  }
  for(const [i,slide] of p.slides.entries()){
    if(scenes&&!scenes.has(i))continue
    walk((scenes?.get(i)??layout(slide,i,p)).layers,l=>{
      if(l.type==='formula')add('Cambria Math',i,l.id)
      else if(['text','table','chart'].includes(l.type)){
        if(l.runs?.length)l.runs.forEach(r=>add(r.font||l.font,i,l.id,r.fallbacks||l.fallbacks))
        else add(l.font,i,l.id,l.fallbacks)
      }
    })
  }
  function available(name){
    if(genericFamily(name)||custom.has(name.toLowerCase()))return true
    if(!local.has(name)){
      const faces=new FontFace('YingyeFontCheck','local("'+name+'")')
      local.set(name,faces.load().then(()=>true,()=>false))
    }
    return local.get(name)
  }
  return Promise.all(Array.from(used,async([name,pages])=>{
    const data=custom.get(name.toLowerCase())
    const found=await available(name)
    const substitutions=[]
    if(!found)for(const {index,objectId,fallbacks} of requests.get(name).values()){
      const alternatives=[...new Set([...fallbacks,...(name==='Cambria Math'?['serif']:fallbackFamilies(name))])]
      let replacement
      for(const alt of alternatives)if(await available(alt)){replacement=alt;break}
      substitutions.push({index,objectId,replacement})
    }
    return {name,pages:[...pages],source:data?'project':found?'local':'unavailable',fallback:substitutions[0]?.replacement,substitutions,embed:!!data?.embed}
  }))
}
