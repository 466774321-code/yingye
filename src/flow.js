// Flow lives in the project. Every renderer and exporter sees ordinary local
// frames. Measure children only once, with their final wrapping width.
const flowDefaults=Object.freeze({direction:'column',gap:12,padding:0,align:'start',justify:'start',autoHeight:true})
const flowAlign=Object.freeze({start:'起点',center:'居中',end:'终点',stretch:'拉伸'})
const flowJustify=Object.freeze({start:'起点',center:'居中',end:'终点','space-between':'两端均分'})
function groupFlow(g,p){
  const raw=g.flow
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!Object.hasOwn(flowDefaults,k)))
    throw Error('组合自动排版只支持 '+Object.keys(flowDefaults).join('、'))
  const f={...flowDefaults,...raw}
  for(const k of ['gap','padding'])f[k]=designToken(p,f[k])
  if(!['column','row'].includes(f.direction)||typeof f.align!=='string'||typeof f.justify!=='string'||
     !Object.hasOwn(flowAlign,f.align)||!Object.hasOwn(flowJustify,f.justify)||
     typeof f.autoHeight!=='boolean'||![f.padding,f.gap].every(v=>Number.isFinite(v)&&v>=0&&v<=20000))
    throw Error('请检查组合自动排版的方向、对齐、文字高度、内边距和间距')
  return f
}
function flowAxes(f,l){
  const stretch=f.align==='stretch'&&!l.matrix&&!(l.rotate%180)
  const autoHeight=f.autoHeight&&l.type==='text'&&!l.warp&&!l.textPath&&!vertical(l)&&!(stretch&&f.direction==='row')
  return {x:true,y:true,w:stretch&&f.direction==='column',h:stretch&&f.direction==='row'||autoHeight,autoHeight}
}
function flowTextHeight(l,measured){
  // Browsers place CSS lines on fractional pixels. Avoid adding almost a
  // pixel per line box when the browser's height already fits the text.
  if(l.webWrap&&Math.abs(l.h-measured)<.1)return l.h
  return Math.max(1,Math.ceil(measured))
}
function compileFlow(g,p,compile,warnings){
  const f=g.flow=groupFlow(g,p),row=f.direction==='row'
  const width=g.viewW||g.w,height=g.viewH||g.h
  const innerW=width-2*f.padding,innerH=height-2*f.padding
  if(innerW<=0||innerH<=0)throw Error('组合自动排版的内边距占满了可用区域')
  const children=g.children.map((raw,i)=>{
    const layer={x:0,y:0,...raw},axes=flowAxes(f,layer)
    if(!positive(layer.w)||!positive(layer.h))throw Error('组合自动排版需要每一项的宽度和高度')
    if((axes.w||axes.h&&!axes.autoHeight)&&(layer.type==='path'||layer.type==='group'&&!layer.flow)){
      layer.viewW??=layer.w
      layer.viewH??=layer.h
    }
    if(axes.w)layer.w=innerW
    if(axes.h&&!axes.autoHeight)layer.h=innerH
    return compile(layer,i,axes.autoHeight)
  }).filter(l=>!l.hidden)
  // Keep the visible bounding boxes of tilted and mirrored items apart.
  const boxes=children.map(l=>l.matrix||l.rotate?bounds(boxCorners(l)):l)
  let required=Math.max(0,children.length-1)*f.gap,cross=0
  for(const b of boxes){
    required+=row?b.w:b.h
    cross=Math.max(cross,row?b.h:b.w)
  }
  const free=Math.max(0,(row?innerW:innerH)-required)
  const gap=f.gap+(f.justify==='space-between'&&children.length>1?free/(children.length-1):0)
  const offset=(key,n)=>key==='center'?n/2:key==='end'?n:0
  let start=f.padding+offset(f.justify,free)
  for(const [i,l] of children.entries()){
    const b=boxes[i]
    const side=f.padding+offset(f.align,Math.max(0,row?innerH-b.h:innerW-b.w))
    l.x+=(row?start:side)-b.x
    l.y+=(row?side:start)-b.y
    start+=gap+(row?b.w:b.h)
  }
  const minW=(row?required:cross)+2*f.padding,minH=(row?cross:required)+2*f.padding
  if(!Number.isFinite(minW+minH))throw Error('组合自动排版超出尺寸范围')
  g.flowMetrics={minW,minH,gap,extraW:Math.max(0,minW-width),extraH:Math.max(0,minH-height)}
  const issue=flowOverflow(g)
  if(issue)warnings.push(issue.message)
  return children
}
function flowOverflow(g){
  const {extraW,extraH}=g.flowMetrics
  const more=[]
  if(extraW>.01)more.push('宽度增加 '+Math.ceil(extraW)+' px')
  if(extraH>.01)more.push('高度增加 '+Math.ceil(extraH)+' px')
  if(more.length)return {type:'flow',id:g.id,extraW,extraH,message:layerTitle(g)+' 自动排版空间不足，组合内部需'+more.join('、')}
}

// Only bake the managed dimensions. Preserve authored tokens, component
// overrides, data bindings, animations and hidden children on release.
function freezeFlow(g,scene){
  const visible=new Map(scene?.children?.map(l=>[l.id,l]))
  for(const child of g.children){
    const l=visible.get(child.id)
    if(!l){child.x??=0;child.y??=0;continue}
    const managed=flowAxes(scene.flow,l)
    for(const k of ['x','y','w','h'])if(managed[k])child[k]=l[k]
    if(managed.w||managed.h)for(const k of ['viewW','viewH'])if(l[k]!=null)child[k]??=l[k]
  }
  if(g.style)g.flow=null
  else delete g.flow
}
