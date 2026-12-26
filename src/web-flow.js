// Flex has more layout modes than a canvas group. Transfer an opted-in rule
// only when it reproduces every direct child's measured, untransformed frame.
// Test the same positioning code used on subsequent edits, without expanding
// descendants again or disturbing the original layers on failure.
function matchWebFlow(mode,style,rect,items){
  if(!['','auto','fixed'].includes(mode))return '请用 data-flow 或 data-flow="fixed"'
  if(!['flex','inline-flex'].includes(style.display))return '需要 display:flex 容器'
  const direction=style.flexDirection
  if(!['row','column'].includes(direction)||style.flexWrap!=='nowrap'||style.writingMode!=='horizontal-tb'||style.direction!=='ltr')
    return '请使用单行 row 或单列 column，暂不支持换行和反向排列'
  if(!items.length)return '没有可独立排版的子对象'
  const axis=(v,normal)=>v==='normal'?normal:v.replace(/^flex-/,'')
  const align=axis(style.alignItems,'stretch'),justify=axis(style.justifyContent,'start')
  if(!Object.hasOwn(flowAlign,align)||!Object.hasOwn(flowJustify,justify))return '无法保留当前对齐方式'
  const gapCSS=direction==='row'?style.columnGap:style.rowGap
  if(gapCSS!=='normal'&&!gapCSS.endsWith('px'))return '请使用可换算为像素的 gap'
  const gap=gapCSS==='normal'?0:parseFloat(gapCSS)
  const inset=['Left','Right','Top','Bottom'].map(k=>parseFloat(style['padding'+k])+parseFloat(style['border'+k+'Width']))
  const [left,right,top,bottom]=inset,uniform=inset.every(n=>n===left)
  const frame=uniform?{x:0,y:0,w:rect.width,h:rect.height}:
    {x:left,y:top,w:rect.width-left-right,h:rect.height-top-bottom}
  const flow={direction,align,justify,gap,padding:uniform?left:0,autoHeight:mode!=='fixed'}
  const children=[]
  const matches=(a,b)=>['x','y','w','h'].every(k=>Math.abs(a[k]-b[k])<.05)
  for(const {element,layers} of items){
    if(layers.length!==1)return '每一项需对应一个对象，多个对象可用 data-group 组合'
    const c=layers[0],s=getComputedStyle(element),r=element.getBoundingClientRect()
    if(s.position==='absolute'||['Left','Right','Top','Bottom'].some(k=>parseFloat(s['margin'+k])))
      return '子项含绝对定位或外边距，请用 gap 控制间隔'
    if(s.alignSelf!=='auto'&&s.alignSelf!==style.alignItems)return '子项使用了独立对齐'
    if(c.rotate||c.matrix||!matches(c,{x:r.left-rect.left,y:r.top-rect.top,w:r.width,h:r.height}))
      return '子对象外框与浏览器布局框不一致'
    children.push({...c,x:c.x-frame.x,y:c.y-frame.y})
  }
  const trial={...frame,flow,children}
  try{
    const placed=compileFlow(trial,{},(l,i,autoHeight)=>{
      if(autoHeight)l.h=flowTextHeight(l,textRows(l).reduce((sum,row)=>sum+row.height,0))
      return l
    },[])
    if(placed.length!==children.length||placed.some((l,i)=>!matches(l,children[i])))
      return '试排与浏览器实测位置或尺寸不一致，请检查对齐、文字高度或改用 data-flow="fixed"'
  }catch(e){return e.message}
  return {frame,flow,children,uniform}
}
