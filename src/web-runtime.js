// Shared by the studio, a standalone handout and the Office content add-in.
// Never put project markup into the host document, even for a thumbnail.
const webRuntime=(()=>{
  const policy="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' blob:; img-src data: blob:; media-src data: blob:; font-src data: blob:; base-uri 'none'; form-action 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'"
  // The add-in, editor and standalone viewer accept the same two mutually
  // exclusive sources. Never treat a string of HTML as a navigation target.
  function readSource(item){
    if(item?.url!==undefined){
      const url=sourceLink(item.url)
      if(!url)throw Error('请输入完整的 HTTPS 网址，请勿在地址中包含用户名和密码。')
      if(['html','css','javascript'].some(k=>item[k]!==undefined))throw Error('在线网址和本地代码请选择一种。')
      return {url}
    }
    if(typeof item?.html!=='string'||!item.html.trim())throw Error('交互网页需要非空的 HTML')
    for(const k of ['css','javascript'])if(item[k]!==undefined&&typeof item[k]!=='string')throw Error('交互网页的 CSS 和 JavaScript 应为字符串')
    return {html:item.html,css:item.css,javascript:item.javascript}
  }
  function documentFor(item,bridge=''){
    const meta='<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+policy+'"><meta name="referrer" content="no-referrer">'
    // Start with a standards-mode document, before any author-supplied tags.
    const css='<style>html,body{margin:0}'+(item.css||'').replace(/<\/style/gi,'<\\/style')+'</style>'
    const script=code=>code?'<script>'+code.replace(/<\/script/gi,'<\\/script')+'\n<\/script>':''
    return '<!doctype html>'+meta+css+script(bridge)+item.html+script(item.javascript)
  }
  function frame(item,bridge){
    const el=document.createElement('iframe')
    el.title=item.name||'交互网页'
    el.setAttribute('sandbox','allow-scripts')
    el.setAttribute('referrerpolicy','no-referrer')
    el.setAttribute('allow',"camera 'none'; microphone 'none'; geolocation 'none'; display-capture 'none'; clipboard-read 'none'; clipboard-write 'none'")
    el.style.cssText='display:block;width:100%;height:100%;border:0;background:#fff;pointer-events:auto'
    const source=readSource(item)
    if(source.url)el.src=source.url
    else el.srcdoc=documentFor(source,bridge)
    return el
  }
  function onlineControls(el,url,reload,stop){
    const bar=document.createElement('div')
    bar.style.cssText='display:flex;align-items:center;gap:12px;padding:0 10px;height:32px;background:#122130;color:#d5e7f6;font:14px/1.3 system-ui,sans-serif;white-space:nowrap'
    const domain=document.createElement('span')
    domain.textContent=new URL(url).host
    domain.title=url
    domain.style.cssText='flex:1;overflow:hidden;text-overflow:ellipsis'
    bar.append(domain)
    const info=document.createElement('div')
    info.style.cssText='position:absolute;inset:0 0 32px;padding:6%;background:#122130;color:#fff;font:16px/1.7 system-ui,sans-serif;overflow:auto'
    info.textContent='网页空白或拒绝连接时，请检查网络与网址。部分网站限制在其他页面中显示，或需要登录、存储权限。可在映页中换成网站提供的公开嵌入地址。'
    function control(text,fn){
      const b=document.createElement('button')
      b.type='button';b.textContent=text;b.onclick=fn
      b.style.cssText='padding:4px;border:none;background:transparent;color:#fff;font:inherit;cursor:pointer'
      bar.append(b)
      return b
    }
    control('重试',reload)
    control('返回封面',stop)
    const help=control('无法显示？',()=>{
      if(info.parentNode)info.remove()
      else bar.parentNode.append(info)
      help.textContent=info.parentNode?'返回网页':'无法显示？'
    })
    el.style.height='calc(100% - 32px)'
    return bar
  }
  // Transform a fixed design viewport instead of relaying out the page when
  // the presentation window, information pane or fullscreen state changes.
  function mount(host,width,height,{run=false,bridge='',onStart}={}){
    const surface=document.createElement('div')
    surface.style.cssText='position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;overflow:hidden'
    surface.style.width=width+'px'
    surface.style.height=height+'px'
    host.replaceChildren(surface)
    function size(){
      const {width:w,height:h}=host.getBoundingClientRect(),k=Math.min(w/width,h/height)
      surface.style.transform='translate('+((w-width*k)/2)+'px,'+((h-height*k)/2)+'px) scale('+k+')'
    }
    const observer=new ResizeObserver(size)
    observer.observe(host)
    size()
    const slots=new Map()
    function slotFor(item){
      const {url}=readSource(item)
      const box=document.createElement('div')
      box.style.cssText='position:absolute;left:0;top:0;overflow:hidden;transform-origin:0 0;pointer-events:auto'
      function start(){
        if(url&&navigator.onLine===false){
          const note=document.createElement('div')
          note.setAttribute('role','status')
          note.style.cssText='display:grid;place-items:center;text-align:center;background:#122130ee;color:white;padding:0 6%;font:16px/1.6 system-ui,sans-serif'
          note.textContent='当前处于离线状态。恢复网络后点重试，或返回封面。其他本地网页可继续操作。'
          box.replaceChildren(note,onlineControls(note,url,start,gate))
          return
        }
        const el=frame(item,bridge)
        if(url)box.replaceChildren(el,onlineControls(el,url,start,gate))
        else box.replaceChildren(el)
        onStart?.(el)
      }
      function gate(){
        const button=document.createElement('button')
        button.type='button'
        const action=url?'载入网页':'启动交互'
        button.title=url?'点击后将联网访问 '+new URL(url).host:'仅运行你信任的网页。切换页面后交互将重置。'
        button.setAttribute('aria-label',action+' · '+(url?new URL(url).host:item.name||'网页'))
        button.style.cssText='display:grid;place-items:center;width:100%;height:100%;background:#0c172518;border:0;padding:0;cursor:pointer;container-type:size;border-radius:0'
        const label=document.createElement('span')
        label.style.cssText='font:600 min(18px,12cqh,9cqw)/1.2 system-ui,sans-serif;white-space:nowrap;padding:.8em 1.4em;display:flex;align-items:center;gap:.65em;border:1px solid #ffffff75;border-radius:4em;color:#fff;background:#122130ef;box-shadow:0 .3em 1.7em #00122240'
        const play=document.createElement('i')
        play.style.cssText='display:block;border:.38em solid transparent;border-right:0;border-left:.61em solid'
        label.append(play,action)
        if(url){
          const domain=document.createElement('small')
          domain.textContent=new URL(url).host
          domain.style.cssText='color:#b2dcee;font:500 .85em system-ui,sans-serif;max-width:55cqw;overflow:hidden;text-overflow:ellipsis;direction:ltr'
          label.append(domain)
          label.style.fontSize='min(18px,10cqh,4cqw)'
        }
        button.append(label)
        button.onclick=start
        box.replaceChildren(button)
      }
      if(run)start()
      else gate()
      surface.append(box)
      slots.set(item.id,box)
      return box
    }
    function update(items){
      const keep=new Set()
      for(const [index,item] of items.entries()){
        if(!item.opacity&&item.opacity!==undefined)continue
        const box=slots.get(item.id)||slotFor(item)
        keep.add(item.id)
        const style=box.style
        style.zIndex=String(index)
        style.width=item.w+'px';style.height=item.h+'px'
        style.transform=item.matrix?'matrix3d('+item.matrix.join(',')+')':'none'
        style.opacity=item.opacity??1
        style.borderRadius=(item.radius||0)+'px'
        style.clipPath=item.clip||''
      }
      for(const [id,box] of slots)if(!keep.has(id)){box.remove();slots.delete(id)}
    }
    function dispose(){observer.disconnect();surface.remove();slots.clear()}
    return {update,dispose}
  }
  return {mount,frame,readSource}
})()
