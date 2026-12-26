const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const {EventEmitter}=require('node:events')
const {withStudio}=require('../scripts/browser.cjs')
const ok=title=>console.log('✓',title)
const src=fs.readFileSync(path.resolve(__dirname,'../scripts/office-launch.cmd'),'utf8')
const library=src.slice(0,src.lastIndexOf('main().catch'))
// Replace the OS boundary only. Simulated installation never changes the
// machine, accesses the network, or reads any existing user configuration.
function windows({cert='ok',local='new',busy=false,reusable=false,answer='',fail}={}){
  const calls=[],messages=[]
  let closed=0
  const files=new Map()
  if(local)files.set('manifest.xml',local)
  if(cert)for(const name of ['localhost.crt','localhost.key'])files.set(name,cert)
  const name=p=>path.win32.basename(p)
  const mock={
    'node:os':{homedir:()=>'C:\\private-directory'},
    'node:path':path.win32,
    'node:crypto':{createPrivateKey:k=>k,X509Certificate:class{
      checkPrivateKey(k){return k!=='mismatch'}
      constructor(data){this.validFrom=data==='future'?'2099-01-01':'2000-01-01';this.validTo=data==='expired'?'2001-01-01':'2100-01-01'}
      checkHost(host){return cert==='invalid'?undefined:host}
    }},
    'node:fs':{
      existsSync:p=>files.has(name(p)),readFileSync:p=>files.get(name(p)),readdirSync:()=>[],
      mkdirSync:()=>calls.push('mkdir'),writeFileSync:(p,v)=>files.set(name(p),v),
      rmSync:p=>files.delete(name(p)),unlinkSync:p=>files.delete(name(p))
    },
    'node:net':{createServer(){
      const net=new EventEmitter()
      net.listen=(port,address,ready)=>{
        assert.equal(port,3000);assert.equal(address,'127.0.0.1')
        if(busy)net.emit('error',{code:busy===true?'EADDRINUSE':busy})
        else ready()
      }
      net.close=done=>done()
      return net
    }},
    'node:readline/promises':{createInterface:()=>({question:async()=>answer,close(){}})}
  }
  const context={require:n=>mock[n]||require(n),process:{platform:'win32',env:{},argv:[]},__dirname:'C:\\sample',
    console:{log:s=>messages.push(s)},__YINGYE_PLAYER__:{manifest:'new'},
    start:async()=>{calls.push('serve');return {close:()=>closed++}},
    run:async(_tool,cmd)=>{calls.push(cmd);if(cmd===fail)throw Error('failed')},
    matching:async()=>reusable}
  const handle=vm.runInNewContext(library+'\nserve=start;office=run;runningPlayer=matching;({diagnose,main,failureCode})',context)
  return {...handle,calls,messages,files,closed:()=>closed}
}
async function checks(){
  for(const [opts,code] of [
    [{cert:null},'CERT_MISSING'],[{cert:'expired'},'CERT_EXPIRED'],[{cert:'future'},'CERT_FUTURE'],[{cert:'invalid'},'CERT_INVALID'],[{cert:'mismatch'},'CERT_INVALID'],
    [{local:null},'MANIFEST_MISSING'],[{local:'old'},'MANIFEST_STALE'],[{busy:true},'PORT_BUSY'],[{busy:'EACCES'},'PERMISSION']
  ]){
    const mock=windows(opts),report=await mock.diagnose()
    assert.equal(report.localReady,false)
    assert.equal(report.problems[0].code,code)
    assert.equal(report.officeRegistration,'NOT_VERIFIED')
    assert.equal(report.officeNetwork,'NOT_TESTED')
    assert.doesNotMatch(JSON.stringify(report),/private-directory|\.key|\.pptx/)
    assert.deepEqual(mock.calls,[])
  }
  assert.equal(windows().failureCode({code:'ETIMEDOUT'}),'NETWORK')
  const reused=windows({busy:true,reusable:true})
  await reused.main()
  assert.deepEqual(reused.calls,[])
  assert.ok(reused.messages.some(s=>s.includes('共用')))
  const occupied=windows({busy:true,answer:'Y'})
  await assert.rejects(occupied.main(),/PORT_BUSY/)
  assert.deepEqual(occupied.calls,[])
  const clean=windows({local:null,cert:null})
  await clean.main()
  assert.deepEqual(clean.calls,[])
  assert.equal(clean.files.size,0)
  ok('启动器诊断区分本机证书、清单、端口、权限与网络，取消无写入，匹配时复用')
  const bad=windows({local:'previous',answer:'y',fail:'register'})
  await assert.rejects(bad.main(),/REGISTER_FAILED/)
  assert.equal(bad.files.get('manifest.xml'),'previous')
  assert.equal(bad.closed(),1)
  const denied=windows({answer:'u',fail:'unregister'})
  await assert.rejects(denied.main(),/UNREGISTER_FAILED/)
  assert.equal(denied.files.get('manifest.xml'),'new')
  const remove=windows({answer:'u'})
  await remove.main()
  assert.equal(remove.files.has('manifest.xml'),false)
  assert.equal(remove.files.get('localhost.crt'),'ok')
  const first=windows({local:null,answer:'y'})
  await first.main()
  assert.deepEqual(first.calls,['mkdir','install','serve','register'])
  assert.equal(first.files.get('manifest.xml'),'new')
  ok('注册失败回退原清单、关闭本次进程，注销失败不删除配置，成功后保留共享证书')
}
async function players(page){
  const {player,runtime}=await page.evaluate(()=>({player:officePlayer,runtime:webRuntimeSource}))
  const app=await page.context().browser().newPage()
  app.setDefaultTimeout(4500)
  let state='offline'
  const errors=[]
  app.on('pageerror',e=>errors.push(e.message))
  try{
    await app.route('**/*',route=>{
      const u=new URL(route.request().url())
      if(u.host==='officeapis.public.onecdn.static.microsoft'){
        if(state==='offline')return route.abort()
        const settings=state==='denied'?'throw Error("denied")':state==='empty'?'return null':'return "unknown"'
        return route.fulfill({contentType:'text/javascript',body:'window.Office={onReady:f=>f({host:"PowerPoint"}),context:{document:{settings:{get(){'+settings+'}}}}}'})
      }
      if(u.host!=='localhost:3000')return route.abort()
      return route.fulfill(u.pathname.endsWith('.js')?{contentType:'text/javascript',body:runtime}:{contentType:'text/html',body:player})
    })
    for(const [kind,code] of [['offline','OFFICE_JS'],['denied','OFFICE_SETTINGS'],['empty','NO_WEB_DATA'],['bad','WEB_DATA']]){
      state=kind
      await app.goto('https://localhost:3000/index.html')
      await app.locator('#status[data-code="'+code+'"]').waitFor()
      assert.equal(await app.locator('iframe').count(),0)
      assert.doesNotMatch(await app.locator('#status').textContent(),/unknown/)
    }
    assert.deepEqual(errors,[])
  }finally{await app.close()}
  ok('模拟 Office.js 不可达、设置被拒、网页数据丢失或损坏，播放器显示对应原因')
  await page.evaluate(()=>{
    const p={name:'pair',slides:[{type:'canvas',layers:[
      {id:'one',type:'webview',x:0,y:0,w:580,h:600,html:'<button onclick="this.textContent=12">5</button>'},
      {id:'two',type:'webview',x:680,y:0,w:580,h:600,url:'https://example.org/unavailable'}]}]}
    Yingye.preview(p)
  })
  let fetched=0
  await page.route('https://example.org/**',route=>{fetched++;return route.fulfill({contentType:'text/html',body:'<p>online</p>'})})
  await page.click('#present')
  await page.locator('#showWeb').getByRole('button',{name:/启动交互/}).click()
  const local=page.locator('#showWeb iframe').first().contentFrame().locator('button')
  await local.click()
  await page.context().setOffline(true)
  await page.getByRole('button',{name:'载入网页 · example.org'}).click()
  await page.locator('#showWeb').getByText(/当前处于离线状态/).waitFor()
  assert.equal(fetched,0)
  await page.context().setOffline(false)
  await page.getByRole('button',{name:'重试'}).click()
  await page.locator('#showWeb iframe').last().contentFrame().getByText('online').waitFor()
  await page.getByRole('button',{name:'返回封面'}).click()
  assert.equal(await page.locator('#showWeb iframe').count(),1)
  assert.equal(await local.textContent(),'12')
  assert.equal(fetched,1)
  await page.click('#exitShow')
  ok('浏览器断网不发起外站请求，联网重试与返回封面仅重置指定网页')
}
checks().then(()=>withStudio(players)).catch(e=>{console.error(e);process.exitCode=1})
