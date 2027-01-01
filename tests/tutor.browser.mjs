import assert from 'node:assert/strict'
import {variations} from '../content/cs231n/transfer.ts'

const codex={id:'codex',name:'Codex',available:true,defaultChoice:{provider:'codex',model:null,effort:'high'}}
const other={id:'other',name:'Example AI',available:true,defaultChoice:null}
const emptyChat={protocol:1,providers:[codex],available:true,sessions:[],turns:[]}
// Formula prompts depend on a concepts page. A brand-new journal opens L1 video.
const concepts={lesson:2,tab:'concepts',language:'stack',entries:{}}

// Run with a fresh Playwright Page against a local build. Intercept every API
// call before navigation so the test cannot access a real journal or tutor.
export async function checkTutorPanel(page, url) {
  const cancelled=[]
  const asks=[]
  const instances=[]
  let restarted=false
  await page.route('**/api/**',async route=>{
    const req=route.request()
    if (new URL(req.url()).pathname.startsWith('/api/tutor')) {
      instances.push(req.headers()['x-studio-instance'])
      if (restarted) return route.fulfill({status:409,json:'instance'})
    }
    switch (new URL(req.url()).pathname) {
      case '/api/journal':
        return route.fulfill({headers:{'X-Studio-Instance':'test'},json:{revision:0,state:null}})
      case '/api/tutor':
        return route.fulfill({json:emptyChat})
      case '/api/tutor/ask':
        asks.push(req.postDataJSON().request)
        // Hold the request open until the user explicitly stops it.
        await page.waitForRequest('**/api/tutor/cancel')
        return route.fulfill({body:'{"type":"start"}\n{"type":"error","text":"cancelled"}\n'})
      case '/api/tutor/cancel':
        cancelled.push(req.postDataJSON().request)
        return route.fulfill({json:{cancelled:true}})
      default:
        return route.abort()
    }
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const open=()=>button('AI 助教').click()
  const hide=()=>button('收起助教').click()
  const desktop={width:1440,height:900}
  await page.setViewportSize(desktop)
  await page.goto(url)
  await open()
  await page.getByLabel('向助教提问').fill('test')
  await Promise.all([page.waitForRequest('**/api/tutor/ask'),button('发送').click()])
  for (const mode of ['desktop','focus','mobile']) {
    if (mode==='focus') await button('专注模式').click()
    if (mode==='mobile') await page.setViewportSize({width:390,height:844})
    if (mode!=='desktop') await open()
    const dismiss=mode==='desktop' ? [hide,open] : [
      hide,()=>page.keyboard.press('Escape'),()=>page.locator('.shade').click({position:{x:4,y:80}}),
    ]
    for (const action of dismiss) {
      await action()
      await page.locator('.tutoring').waitFor({state:'hidden'})
      assert.ok(await page.locator('.reply-indicator').isVisible())
      await open()
      await button('停止').waitFor()
      assert.deepEqual(cancelled,[])
    }
    if (mode==='focus') {
      await hide()
      await button('退出专注模式').click()
    }
  }
  await button('停止').click()
  await page.getByText('已停止。本轮未存档。').waitFor()
  assert.equal(asks.length,1)
  assert.deepEqual(cancelled,asks)
  assert.deepEqual(instances,['test','test','test'])

  const editor=page.getByLabel('向助教提问')
  await button('新建对话').click()
  await editor.fill('another draft')
  await page.getByRole('button',{name:/上下文预览/}).click()
  await page.getByRole('checkbox',{name:'作业代码'}).check()
  await page.getByLabel('粘贴作业代码').fill('example()')
  restarted=true
  await button('发送').click()
  const expired=page.locator('.tutor-error').filter({hasText:'本机服务已重启'})
  await expired.waitFor()
  assert.ok(await button('发送').isDisabled())
  await hide()
  await open()
  await expired.waitFor()
  assert.equal(await editor.inputValue(),'another draft')
  assert.ok(await button('发送').isDisabled())
  await page.getByText('查看代码草稿').click()
  assert.equal(await page.getByLabel('代码草稿',{exact:true}).inputValue(),'example()')
  await page.getByRole('combobox',{name:'本讲对话'}).selectOption({index:0})
  assert.equal(await editor.inputValue(),'test')
  assert.ok(await button('发送').isDisabled())
  assert.deepEqual(instances.slice(3),['test','test','test'])
}

// A second adapter exists only in this mock. Never start a real provider.
export async function checkTutorSelection(page, url) {
  const asks=[]
  const probes=[]
  let invalid=false
  let restarted=false
  const legacy={request:'a'.repeat(32),mode:'explain',question:'old question',answer:'old private reply'}
  const options=[
    {...codex,models:[{id:'custom',name:'Custom',efforts:['low','high'],defaultEffort:'low'}]},
    {...other,models:[{id:'small',name:'Small',efforts:[],defaultEffort:null}]},
  ]
  await page.route('**/api/**',async route=>{
    const req=route.request()
    const path=new URL(req.url()).pathname
    if (path==='/api/journal') return route.fulfill({headers:{'X-Studio-Instance':'isolated'},json:{revision:0,state:null}})
    assert.equal(req.headers()['x-studio-instance'],'isolated')
    if (path==='/api/tutor/providers') {
      probes.push(req.url())
      if (restarted) return route.fulfill({status:409,json:"instance"})
      const key=new URL(req.url()).searchParams.get('provider')
      return route.fulfill({json:options.filter(p=>p.id===key)})
    }
    if (path==='/api/tutor') return route.fulfill({json:{...emptyChat,providers:[codex,other],session:'b'.repeat(32),
      sessions:[{session:'b'.repeat(32),title:'old question',count:1}],turns:[legacy]}})
    if (path==='/api/tutor/ask') {
      const data=req.postDataJSON()
      asks.push(data)
      if (invalid) return route.fulfill({status:409,json:'selection'})
      const result=asks.length===1 ? {type:'error',text:'limit'}
        : {type:'done',provider:data.provider,model:data.model,effort:data.effort}
      return route.fulfill({body:[{type:'start'},{type:'delta',text:'new reply'},result].map(e=>JSON.stringify(e)+'\n').join('')})
    }
    return route.abort()
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const select=name=>page.getByRole('combobox',{name,exact:true})
  const preview=page.getByRole('button',{name:/上下文预览/})
  const picker=button('选择助教模型')
  const input=page.getByLabel('向助教提问')
  const send=button('发送')
  await page.setViewportSize({width:375,height:760})
  await page.goto(url)
  await button('AI 助教').click()
  await page.getByText('old private reply').waitFor()
  assert.deepEqual(probes,[])
  await picker.click()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({state:'hidden'})
  assert.ok(await picker.isVisible())
  await picker.click()
  await select('模型').selectOption('custom')
  assert.equal(await select('思考强度').inputValue(),'high')
  await select('思考强度').selectOption('low')
  await button('刷新模型列表').click()
  await button('应用').click()
  assert.ok(probes.some(url=>new URL(url).searchParams.get('refresh')==='1'))
  assert.match(await picker.innerText(),/custom · Low/)
  await input.fill('new question')
  await preview.click()
  await page.getByRole('checkbox',{name:'作业代码'}).check()
  await page.getByLabel('粘贴作业代码').fill('SECRET')
  await picker.click()
  await select('供应商').selectOption('other')
  assert.ok(await select('思考强度').isDisabled())
  await button('应用').click()
  assert.match(await picker.innerText(),/Example AI · small/)
  const context=page.locator('.tutor-preview pre')
  assert.doesNotMatch(await context.innerText(),/old private reply|SECRET/)
  await page.getByRole('checkbox',{name:/仅本轮允许/}).check()
  assert.match(await context.innerText(),/old private reply/)
  await send.click()
  await page.getByRole('alert').filter({hasText:'额度'}).waitFor()
  assert.equal(asks.length,1)
  assert.equal(asks[0].protocol,1)
  assert.deepEqual(asks[0].history,[legacy.request])
  assert.equal(asks[0].shareHistory,true)
  assert.equal(asks[0].provider,'other')
  assert.equal(asks[0].model,'small')
  assert.equal(asks[0].effort,null)
  assert.doesNotMatch(asks[0].context,/SECRET|old private reply/)
  await send.click()
  await page.getByText('new reply',{exact:true}).waitFor()
  assert.equal(asks.length,2)
  assert.equal(asks[1].shareHistory,false)
  assert.deepEqual(asks[1].history,[])
  await input.fill('follow up')
  await preview.click()
  assert.match(await context.innerText(),/new reply/)
  assert.doesNotMatch(await context.innerText(),/old private reply|SECRET/)
  await send.click()
  await page.getByText('new reply',{exact:true}).nth(1).waitFor()
  assert.deepEqual(asks[2].history,[asks[1].request])
  assert.equal(asks[2].previous,asks[1].request)
  assert.equal(await page.locator('.tutor').evaluate(el=>el.scrollWidth<=el.clientWidth),true)
  await picker.click()
  await select('供应商').selectOption('codex')
  assert.equal(await select('模型').inputValue(),'custom')
  assert.equal(await select('思考强度').inputValue(),'low')
  await button('应用').click()
  await input.fill('back on Codex')
  await send.click()
  await page.getByText('new reply',{exact:true}).nth(2).waitFor()
  assert.equal(asks[3].provider,'codex')
  assert.equal(asks[3].model,'custom')
  assert.equal(asks[3].effort,'low')
  assert.deepEqual(asks[3].history,[legacy.request])
  assert.equal(asks[3].previous,asks[2].request)
  assert.match(await page.locator('.tutor-meta').last().innerText(),/Codex · custom · Low/)
  // Both types of history exist. Revoking the grant must restore the
  // previous preference in the UI, preview and request payload.
  await input.fill('do not include history')
  await preview.click()
  const recent=page.getByRole('checkbox',{name:'最近对话'})
  const grant=page.getByRole('checkbox',{name:/仅本轮允许/})
  await grant.check()
  await grant.uncheck()
  assert.ok(await recent.isChecked())
  await recent.uncheck()
  await grant.check()
  assert.match(await context.innerText(),/old private reply/)
  assert.match(await context.innerText(),/follow up/)
  await grant.uncheck()
  assert.ok(!await recent.isChecked())
  assert.doesNotMatch(await context.innerText(),/old private reply|new reply/)
  await send.click()
  await page.getByText('new reply',{exact:true}).nth(3).waitFor()
  assert.deepEqual(asks[4].history,[])
  assert.equal(asks[4].shareHistory,false)

  await input.fill('retain this draft')
  invalid=true
  await send.click()
  await page.getByRole('alert').getByRole('button',{name:'选择模型'}).click()
  assert.equal(await select('模型').inputValue(),'custom')
  await select('思考强度').selectOption('high')
  await button('应用').click()
  assert.equal(await input.inputValue(),'retain this draft')
  assert.equal(asks.length,6)
  assert.ok(await send.isEnabled())
  // A formerly adjustable model can become fixed. Require an explicit
  // confirmation even if there is no second model to switch to.
  options[0].models[0].efforts=[]
  options[0].models[0].defaultEffort=null
  await picker.click()
  await page.getByRole('dialog').getByText(/当前选项已失效/).waitFor()
  assert.ok(await button('应用').isDisabled())
  await select('思考强度').selectOption('')
  await button('应用').click()
  assert.equal(await picker.innerText(),'Codex · custom')
  assert.equal(asks.length,6)
  restarted=true
  await picker.click()
  await page.getByRole('alert').filter({hasText:'本机服务已重启'}).waitFor()
  assert.equal(await input.inputValue(),'retain this draft')
  assert.ok(await send.isDisabled())
  assert.ok(await picker.isDisabled())
}

// Old history endpoints accept the request but ignore its history IDs. Stop
// before sending, including when the learner never opens the picker.
export async function checkTutorCompatibility(page,url) {
  let protocol=1
  let status=404
  let probes=0, asks=0
  await page.route('**/api/**',route=>{
    switch (new URL(route.request().url()).pathname) {
      case '/api/journal':
        return route.fulfill({headers:{'X-Studio-Instance':'test'},json:{revision:0,state:null}})
      case '/api/tutor':
        return route.fulfill({json:{...emptyChat,protocol}})
      case '/api/tutor/providers':
        probes++
        return route.fulfill({status,body:'Not found'})
      case '/api/tutor/ask':
        asks++
    }
    return route.abort()
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const input=page.getByLabel('向助教提问')
  const restart=page.getByRole('alert').filter({hasText:'重启本地学习平台'})
  await page.goto(url)
  for (status of [404,501]) {
    await button('AI 助教').click()
    await input.fill('copy me')
    await button('选择助教模型').click()
    await restart.waitFor()
    assert.equal(await input.inputValue(),'copy me')
    assert.ok(await button('发送').isDisabled())
    await button('收起助教').click()
  }
  for (protocol of [undefined,2]) {
    await button('AI 助教').click()
    await restart.waitFor()
    assert.equal(await input.inputValue(),'copy me')
    await input.press('Control+Enter')
    assert.ok(await button('发送').isDisabled())
    assert.ok(await button('选择助教模型').isDisabled())
    await button('收起助教').click()
  }
  assert.equal(probes,2)
  assert.equal(asks,0)
}

export async function checkTutorAvailability(page,url) {
  const missing={...codex,available:false,defaultChoice:null}
  const asks=[]
  const slow=Promise.withResolvers()
  let started=false
  await page.route('**/api/**',async route=>{
    const req=route.request()
    const path=new URL(req.url())
    if (path.pathname==='/api/journal') return route.fulfill({headers:{'X-Studio-Instance':'test'},json:{revision:0,state:null}})
    if (path.pathname==='/api/tutor') return route.fulfill({json:{...emptyChat,providers:[missing,other]}})
    if (path.pathname==='/api/tutor/providers') {
      if (path.searchParams.get('provider')==='codex') {
        started=true
        await slow.promise
        return route.fulfill({json:[{...missing,models:[],error:'missing'}]})
      }
      return route.fulfill({json:[{...other,models:[{id:'tiny',name:'Tiny',efforts:[],defaultEffort:null}]}]})
    }
    if (path.pathname==='/api/tutor/ask') {
      asks.push(req.postDataJSON())
      return route.fulfill({status:409,json:'selection'})
    }
    return route.abort()
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  await page.goto(url)
  await button('AI 助教').click()
  await page.getByLabel('向助教提问').fill('choose explicitly')
  assert.ok(await button('发送').isDisabled())
  await page.getByRole('alert').getByRole('button',{name:'选择模型'}).click()
  try {
    const provider=page.getByRole('combobox',{name:'供应商'})
    await provider.locator('option[value="other"]:enabled').waitFor({state:'attached'})
    assert.equal(await provider.inputValue(),'')
    assert.ok(await button('应用').isDisabled())
    await provider.selectOption('other')
    await button('应用').click({timeout:3000})
    assert.ok(started)
    assert.match(await button('选择助教模型').innerText(),/Example AI · tiny/)
    assert.deepEqual(asks,[])
    await button('发送').click()
    await page.getByRole('alert').waitFor()
    assert.deepEqual(asks.map(a=>a.provider),['other'])
    assert.ok(await button('发送').isDisabled())
  } finally {
    slow.resolve()
  }
}

export async function checkAntigravity(page,url) {
  const google={id:'antigravity',name:'Antigravity',available:true,defaultChoice:null,subscription:'Google AI Pro'}
  const models=[
    {id:'gemini-4-neon',name:'Gemini Neon',efforts:['low','medium','high','xhigh'],defaultEffort:'high'},
    {id:'gemini-4-carbon',name:'Gemini Carbon',efforts:['low','medium','high'],defaultEffort:'high'}
  ]
  const asks=[]
  await page.route('**/api/**',route=>{
    const req=route.request(), path=new URL(req.url())
    if (path.pathname==='/api/journal') return route.fulfill({headers:{'X-Studio-Instance':'test'},json:{revision:0,state:null}})
    if (path.pathname==='/api/tutor') return route.fulfill({json:{...emptyChat,providers:[codex,google]}})
    if (path.pathname==='/api/tutor/providers') {
      if (path.searchParams.get('provider')==='codex') return route.fulfill({json:[{...codex,
        models:[{id:'custom',name:'Custom',efforts:['high'],defaultEffort:'high'}]}]})
      return route.fulfill({json:[path.searchParams.has('refresh')?{...google,models}:{...google,models:[],error:'subscription'}]})
    }
    if (path.pathname==='/api/tutor/ask') {
      asks.push(req.postDataJSON())
      return route.fulfill({body:'{"type":"start"}\n{"type":"error","text":"limit"}\n'})
    }
    return route.abort()
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const select=name=>page.getByRole('combobox',{name,exact:true})
  await page.setViewportSize({width:375,height:690})
  await page.goto(url)
  await button('AI 助教').click()
  await page.getByLabel('向助教提问').fill('synthetic')
  await button('选择助教模型').click()
  await page.getByText(/无法确认订阅/).waitFor()
  assert.equal(await select('供应商').locator('option[value="antigravity"]:disabled').count(),1)
  await button('刷新模型列表').click()
  await select('供应商').locator('option[value="antigravity"]:enabled').waitFor({state:'attached'})
  await select('供应商').selectOption('antigravity')
  await page.getByText(/仅使用 Google AI Pro/).waitFor()
  assert.equal(await select('思考强度').inputValue(),'high')
  await select('思考强度').selectOption('xhigh')
  await select('模型').selectOption('gemini-4-carbon')
  assert.equal(await select('思考强度').locator('option[value="xhigh"]').count(),0)
  await select('思考强度').selectOption('low')
  await button('应用').click()
  await button('发送').click()
  await page.getByRole('alert').filter({hasText:'额度'}).waitFor()
  assert.deepEqual(asks.map(({provider,model,effort})=>[provider,model,effort]),[['antigravity','gemini-4-carbon','low']])
  assert.equal(await page.getByLabel('向助教提问').inputValue(),'synthetic')
  assert.ok(await page.locator('.tutor').evaluate(el=>el.scrollWidth<=el.clientWidth))
}

export async function checkTutorUpgrade(page,url) {
  const google={id:'antigravity',name:'Antigravity',available:true,defaultChoice:null,subscription:'Google AI Pro'}
  const models=[{id:'gemini-4-neon',name:'Gemini Neon',efforts:['high'],defaultEffort:'high'}]
  let result={models:[],error:'proxy'}
  await page.route('**/api/**',route=>{
    const path=new URL(route.request().url())
    if (path.pathname==='/api/journal') return route.fulfill({headers:{'X-Studio-Instance':'test'},json:{revision:0,state:null}})
    if (path.pathname==='/api/tutor') return route.fulfill({json:{...emptyChat,providers:[codex,google]}})
    if (path.pathname==='/api/tutor/providers') {
      const row=path.searchParams.get('provider')==='codex'?{...codex,models:[],error:'login'}:{...google,...result}
      return route.fulfill({json:[row]})
    }
    return route.abort()
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const dialog=page.getByRole('dialog',{name:'助教模型'})
  const provider=dialog.getByRole('combobox',{name:'供应商'})
  const refresh=()=>button('刷新模型列表').click()
  await page.setViewportSize({width:360,height:600})
  await page.goto(url)
  await button('AI 助教').click()
  await button('选择助教模型').click()
  await dialog.getByText(/Antigravity · Google AI Pro .*SOCKS5/).waitFor()
  result={models:[],error:'busy'}
  await refresh()
  await dialog.getByText(/另一进程正在复验，请稍后刷新/).waitFor()
  assert.equal(await provider.locator('option[value="antigravity"]:disabled').count(),1)
  result={models:[],error:'upgrade'}
  await refresh()
  await dialog.getByText(/CLI 升级复验未通过/).waitFor()
  assert.equal(await provider.locator('option[value="antigravity"]:disabled').count(),1)
  result={models,status:{version:'1.6.4',fallback:true}}
  await refresh()
  await provider.locator('option[value="antigravity"]:enabled').waitFor({state:'attached'})
  await provider.selectOption('antigravity')
  await dialog.getByText(/继续使用已验证版本 1\.6\.4/).waitFor()
  await dialog.getByText('Codex 请登录后刷新模型列表。',{exact:true}).waitFor()
  assert.ok(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth))
  result={...result,error:'busy'}
  await refresh()
  await dialog.getByText(/暂用上次验证的模型列表/).waitFor()
  await dialog.getByText(/继续使用已验证版本 1\.6\.4/).waitFor()
  assert.ok(await button('应用').isEnabled())
  assert.equal(await dialog.getByRole('combobox',{name:'模型',exact:true}).inputValue(),'gemini-4-neon')
  result={models,status:{version:'1.6.5',fallback:false}}
  await refresh()
  await dialog.getByText('已验证版本 1.6.5',{exact:true}).waitFor()
  assert.equal(await provider.inputValue(),'antigravity')
  assert.ok(await button('应用').isEnabled())
}

export async function checkTutorUsage(page,url) {
  const asks=[],usage=[]
  const models=[{id:'demo',name:'Demo',efforts:['high'],defaultEffort:'high'}]
  await page.route('**/api/**',route=>{
    const req=route.request(),u=new URL(req.url()),provider=u.searchParams.get('provider')
    const json=data=>route.fulfill({json:data})
    if (u.pathname==='/api/journal') return route.fulfill({headers:{'X-Studio-Instance':'test'},json:{revision:0,state:null}})
    if (u.pathname==='/api/tutor') return json({...emptyChat,providers:[codex,other]})
    if (u.pathname==='/api/tutor/providers') return json([{...provider==='codex'?codex:other,models}])
    if (u.pathname==='/api/tutor/quota') {
      usage.push(provider)
      return json({windows:provider==='codex'?[{period:'5h',remaining:3,reset:null}]:[],checked:1798120892})
    }
    if (u.pathname==='/api/tutor/ask') {
      asks.push(req.postDataJSON())
      return route.fulfill({body:(asks.length===1?[{type:'error',text:'limit'}]:[
        {type:'start'},{type:'ready'},{type:'delta',text:'result'},{type:'done'}]).map(x=>JSON.stringify(x)+'\n').join('')})
    }
    return route.abort()
  })
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  await page.setViewportSize({width:360,height:680})
  await page.goto(url)
  await click('AI 助教')
  await page.getByLabel('教学模式').selectOption('derive')
  await page.getByLabel('向助教提问').fill('private question')
  await click('发送')
  await click('切换至 Example AI')
  await page.getByRole('combobox',{name:'供应商'}).locator('option:checked[value="other"]').waitFor({state:'attached'})
  assert.deepEqual(usage,[])
  await click('查询额度')
  await page.getByText('额度暂不可用').waitFor()
  await page.locator('.quota-window[data-level=low]').waitFor()
  assert.equal(usage.length,2)
  assert.ok(await page.locator('dialog').evaluate(x=>x.scrollWidth<=x.clientWidth))
  await page.getByLabel(/在此浏览器记住/).check()
  await click('应用')
  assert.equal(asks.length,1)
  assert.equal(await page.getByLabel('向助教提问').inputValue(),'private question')
  assert.ok(!await page.evaluate(()=>JSON.stringify(localStorage).includes('private question')))
  await click('发送')
  await page.locator('.tutor-timing').waitFor()
  assert.deepEqual(asks.map(a=>a.provider),['codex','other'])
  assert.equal(asks[1].shareHistory,false)
  await page.reload()
  await click('AI 助教')
  await page.getByRole('button',{name:'选择助教模型'}).filter({hasText:'Example AI'}).waitFor()
  assert.equal(await page.getByLabel('教学模式').inputValue(),'derive')
  assert.equal(asks.length,2)
}

// Exercise the real composer and reconstruct the server suffix from the IDs on the wire.
export async function checkTutorContext(page,url) {
  const session='b'.repeat(32)
  const asks=[],unexpected=[]
  const turns=Array.from({length:6},(_,i)=>({request:String(i).repeat(32),mode:'explain',
    provider:i===4?'other':'codex',question:'previous '+i,answer:i===1?'x'.repeat(16000):'reply '+i}))
  await page.route('**/api/**',route=>{
    const req=route.request(), path=new URL(req.url()).pathname
    if (path==='/api/journal') return route.fulfill({headers:{'X-Studio-Instance':'test'},json:{revision:0,state:concepts}})
    if (path==='/api/tutor') return route.fulfill({json:{...emptyChat,session,providers:[codex,other],turns,
      sessions:[{session,title:'Example',count:turns.length}]}})
    if (path==='/api/tutor/ask') {
      asks.push(req.postDataJSON())
      return route.fulfill({body:[{type:'start'},{type:'delta',text:'saved'},{type:'done'}].map(x=>JSON.stringify(x)+'\n').join('')})
    }
    unexpected.push(path)
    return route.abort()
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const checkbox=name=>page.getByRole('checkbox',{name,exact:true})
  const recent=page.getByLabel('最近对话轮数')
  const grant=page.getByRole('checkbox',{name:/仅本轮允许/})
  const preview=page.getByRole('button',{name:/上下文预览/})
  const content=page.locator('.tutor-preview pre')
  const editor=page.getByLabel('向助教提问')
  const quick=button('快捷提问')
  await page.setViewportSize({width:360,height:680})
  await page.goto(url)
  await button('AI 助教').click()
  await preview.click()
  await page.getByText(/历史超过 16000 字符，仅附最近 3 轮/).waitFor()
  assert.equal(await recent.inputValue(),'6')
  assert.doesNotMatch(await content.textContent(),/previous [014]/)
  await recent.selectOption('1')
  assert.equal(await page.getByText(/历史超过 16000/).count(),0)
  assert.doesNotMatch(await content.textContent(),/previous [0-4]/)
  await grant.check()
  await recent.selectOption('3')
  assert.equal(await grant.isChecked(),false)
  assert.match(await content.textContent(),/previous 2[\s\S]*previous 3[\s\S]*previous 5/)
  await grant.check()
  assert.match(await content.textContent(),/previous 4/)
  await button('排除历史').click()
  assert.equal(await grant.isChecked(),false)
  assert.doesNotMatch(await content.textContent(),/previous/)
  await checkbox('作业代码').check()
  const code=page.getByLabel('粘贴作业代码')
  await editor.fill('🌟')
  await code.fill('x'.repeat(32000))
  await page.getByText(/占用最多的是作业代码/).waitFor()
  assert.ok(await button('发送').isDisabled())
  await preview.click()
  assert.ok(await button('发送').isDisabled())
  await editor.press('Control+Enter')
  assert.deepEqual(asks,[])
  await page.getByText(/占用最多的是作业代码/).waitFor()
  await button('检查上下文').click()
  await code.fill('private_code()')
  await preview.click()
  assert.equal(await page.locator('.tutor-chips button[data-private=true]').count(),1)
  assert.match(await page.locator('.tutor-chips').innerText(),/32000/)
  await preview.click()
  await quick.click()
  await page.locator('.quick-prompts button').filter({hasText:'跟踪张量形状'}).waitFor()
  assert.doesNotMatch(await page.locator('.quick-prompts').innerText(),/private_code/)
  await preview.click()
  await grant.check()
  await button('仅发送当前概念').click()
  assert.equal(await grant.isChecked(),false)
  assert.equal(await checkbox('作业代码').isChecked(),false)
  assert.match(await content.textContent(),/^\[Concept\]/)
  assert.doesNotMatch(await content.textContent(),/private_code|previous|\[Lecture\]/)
  assert.ok(await button('附加代码').isVisible())
  await button('恢复默认').click()
  assert.equal(await recent.inputValue(),'6')
  assert.ok(!await checkbox('作业代码').isChecked())
  await recent.selectOption('3')
  const sizes=await page.locator('.sources label:has(:checked) span').allTextContents()
  const total=sizes.reduce((a,b)=>a+Number(b),0)
  assert.equal(await page.locator('.context-title strong').textContent(),total+' / 32000')
  assert.equal((await content.textContent()).length,total+'\n\n🌟'.length)
  assert.ok(await page.locator('.tutor').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await editor.fill('x'.repeat(4001))
  assert.ok(await button('发送').isDisabled())
  await editor.fill('original')
  await quick.click()
  assert.equal(await page.locator('.quick-prompts button').filter({hasText:'跟踪张量形状'}).count(),0)
  const example=page.getByRole('button',{name:/手算一个例子/})
  await example.click()
  const draft=await editor.inputValue()
  assert.match(draft,/^original\n用一个能手算/)
  await quick.click()
  await example.click()
  assert.equal(await editor.inputValue(),draft)
  assert.equal(await quick.getAttribute('aria-expanded'),'false')
  assert.deepEqual(asks,[])
  await preview.click()
  const shown=await content.textContent()
  await editor.press('Control+Enter')
  await page.getByText('saved',{exact:true}).waitFor()
  assert.equal(asks.length,1)
  const sent=asks[0]
  assert.deepEqual(sent.history,[turns[2].request,turns[3].request,turns[5].request])
  assert.equal(sent.previous,turns[5].request)
  assert.equal(sent.shareHistory,false)
  assert.equal(sent.question,draft)
  assert.doesNotMatch(JSON.stringify(sent),/private_code|previous \d|reply \d/)
  const pairs=sent.history.map(key=>turns.find(t=>t.request===key)).map(t=>'Student: '+t.question+'\nTutor: '+t.answer)
  assert.equal(shown,sent.context+'\n\n[Recent chat]\n'+pairs.join('\n\n')+'\n\n'+sent.question)
  assert.deepEqual(unexpected,[])
}

async function materialSession(page,url) {
  let state={lesson:6,tab:'quiz',language:'stack',entries:{
    6:{answer:0,torchSection:5},11:{capstoneSection:5},
  }}
  let revision=0
  const asks=[]
  await page.route('**/api/**',route=>{
    const req=route.request(), path=new URL(req.url()).pathname
    if(path==='/api/journal') {
      if(req.method()==='PUT') {
        state=req.postDataJSON().state
        return route.fulfill({json:{revision:++revision}})
      }
      return route.fulfill({headers:{'X-Studio-Instance':'materials'},json:{state,revision}})
    }
    if(path==='/api/tutor') {
      const session=new URL(req.url()).searchParams.get('session')||null
      return route.fulfill({json:{...emptyChat,session}})
    }
    if(path==='/api/tutor/ask') {
      asks.push(req.postDataJSON())
      return route.fulfill({body:[{type:'start'},{type:'delta',text:'mock reply'},{type:'done'}].map(x=>JSON.stringify(x)+'\n').join('')})
    }
    return route.abort()
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const preview=page.getByRole('button',{name:/上下文预览/})
  const content=page.locator('.tutor-preview pre')
  const prompts=page.locator('.quick-prompts')
  const editor=page.getByLabel('向助教提问')
  async function selectText(locator,endSelector) {
    await locator.evaluate((el,end)=>{
      const range=document.createRange()
      range.selectNodeContents(el)
      if(end) range.setEndAfter(document.querySelector(end))
      const selection=window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
    },endSelector)
    await content.filter({hasText:'[Selection]'}).waitFor()
  }
  const draft='请解释当前实验结果'
  async function openExperiment(lesson,tab='visualizer',entries={}) {
    state={lesson,tab,language:'stack',entries}
    await page.goto(url)
    await button('AI 助教').click()
    await preview.click()
    if(lesson===3 && tab==='visualizer') await button('训练诊断').click()
    if(lesson===8 && tab==='visualizer') await button('掩码检验').click()
    await editor.fill(draft)
  }
  async function checkRequest(current,obsolete,selection) {
    function checkContext(text) {
      assert.ok(text.includes(current))
      assert.ok(!text.includes(obsolete))
      if(selection) assert.ok(text.includes('[Selection]\n'+selection))
      else assert.doesNotMatch(text,/\[Selection\]/)
    }
    await content.filter({hasText:current}).waitFor()
    checkContext(await content.textContent())
    assert.equal(await editor.inputValue(),draft)
    const count=asks.length
    await button('发送').click()
    await page.getByText('mock reply',{exact:true}).waitFor()
    assert.equal(asks.length,count+1)
    assert.equal(asks.at(-1).question,draft)
    checkContext(asks.at(-1).context)
  }
  return {button,preview,content,prompts,editor,selectText,draft,openExperiment,checkRequest,asks,
    get state(){return state},get revision(){return revision}}
}

export async function checkRecallContext(page,url) {
  const {openExperiment,button,content,selectText,editor,draft,checkRequest}=await materialSession(page,url)
  const selected=content.filter({hasText:'[Selection]'})
  for(const id of [12,13]){
    await openExperiment(id,'quiz',{[id]:{answer:0}})
    await selectText(page.locator('.reader .explanation h3'))
    await button('重新作答').click()
    await selected.waitFor({state:'hidden'})
    assert.equal(await editor.inputValue(),draft)
    await page.locator('.tabs').getByRole('button',{name:'复习',exact:true}).click()
    await button('展开要点核对').click()
    await selectText(page.locator('.reader .pair p[lang="zh-CN"]').last())
    await button('收起提示').click()
    await selected.waitFor({state:'hidden'})
    assert.equal(await editor.inputValue(),draft)
    await page.goto('about:blank')
  }
  await openExperiment(3,'concepts')
  await button('本讲目录与选学').click()
  await page.locator('.path-top nav .l4-index button').last().click()
  const task=variations[3]
  const toggle=page.locator('.path-variation>button')
  const choices=page.locator('.variation .answers button')
  const question=content.filter({hasText:task.question[1]})
  const feedback=page.locator('.variation [role=status]')
  assert.equal(await question.count(),0)
  await toggle.click()
  await question.waitFor()
  await choices.first().click()
  await selectText(feedback)
  await choices.nth(task.correct).click()
  await selected.waitFor({state:'hidden'})
  for(const pair of task.feedback) assert.ok(!((await content.textContent()).includes(pair[1])))
  await selectText(feedback)
  await toggle.click()
  await selected.waitFor({state:'hidden'})
  await question.waitFor({state:'hidden'})
  await checkRequest('合上笔记，讲给自己听',task.question[1])
}

export async function checkWorkshopFeedback(page,url) {
  const {openExperiment,selectText,content,checkRequest}=await materialSession(page,url)
  for(const [lesson,key,wrong,right] of [[2,'foundations','0.2','0.4'],[6,'torch','(8,1,8,8)','(2,1,8,8)'],[11,'capstone','f','a']]){
    await openExperiment(lesson,'assignment',{[lesson]:{[key+'Open']:true}})
    const question=page.locator('.workshop .l4-question')
    const choices=question.locator('.answers button')
    await choices.first().waitFor()
    const answer=async value=>{
      const index=(await choices.allTextContents()).findIndex(t=>t.slice(1).trim()===value)
      assert.ok(index>=0, `L${lesson} missing ${value} in ${await choices.allTextContents()}`)
      await choices.nth(index).click()
    }
    const heading=question.locator('.explanation h3')
    await answer(wrong)
    assert.equal(await heading.textContent(),'再试一次')
    await selectText(heading)
    await answer(right)
    assert.equal(await heading.textContent(),'回答正确')
    await content.filter({hasText:'[Selection]'}).waitFor({state:'hidden'})
    const prompt=question.locator('p[lang=en]').first()
    await selectText(prompt)
    await answer(wrong)
    assert.ok((await content.textContent()).includes('[Selection]\n'+await prompt.textContent()))
    await selectText(heading)
    await answer(right)
    await checkRequest(await prompt.textContent(),'再试一次')
    // Flush this page's journal before the next mock lesson replaces it.
    await page.goto('about:blank')
  }
}

export async function checkChangingExamples(page,url) {
  const {button,content,editor,selectText,draft,openExperiment,checkRequest}=await materialSession(page,url)
  const selected=content.filter({hasText:'[Selection]'})
  const lab=page.locator('.study-lab').first()
  async function probe(region,reset) {
    const output=region.locator('output')
    await selectText(output)
    const before=await output.innerText()
    const slider=region.getByRole('slider').first()
    if(await slider.count()){
      const atEnd=await slider.evaluate(el=>el.value===el.max)
      await slider.press(atEnd?'Home':'End')
    }else await region.locator('.l4-switch button[aria-pressed=false]').first().click()
    await selected.waitFor({state:'hidden'})
    await selectText(output)
    await reset.click()
    await selected.waitFor({state:'hidden'})
    assert.equal(await output.innerText(),before)
    assert.equal(await editor.inputValue(),draft)
  }
  await openExperiment(11)
  const reset=lab.getByRole('button',{name:'重置'})
  const modes=page.locator('.lab-modes button')
  await modes.nth(7).waitFor()
  assert.equal(await modes.count(),8)
  for(const mode of await modes.all()){
    await mode.click()
    await probe(lab.locator(':scope > [data-example]'),reset)
  }
  // Never discard a quote from the static prompt on a change in an adjacent experiment.
  const title=lab.locator('strong').first()
  await selectText(title)
  await lab.getByRole('slider').first().press('Home')
  await checkRequest('Gradient g='+Math.fround(1e-10),'Gradient g='+Math.fround(1e-8),await title.innerText())
  await openExperiment(11,'assignment',{11:{capstoneOpen:true,capstoneSection:0}})
  for(const engineering of [false,true]){
    if(engineering) await button('工程选学 · 0/3').click()
    const steps=page.locator('.torch-steps button')
    await steps.first().waitFor()
    assert.equal(await steps.count(),engineering?3:5)
    for(const step of await steps.all()){
      await step.click()
      const regions=lab.locator(':scope > [data-example]')
      await regions.first().waitFor()
      for(const region of await regions.all()) await probe(region,reset)
    }
  }
  const cost=lab.locator('output').first()
  await selectText(cost)
  await lab.getByRole('button',{name:'Top-k'}).click()
  await selected.waitFor()
  await lab.getByRole('slider',{name:'批大小'}).press('Home')
  await checkRequest('B=1 · T=8','B=8 · T=8')
  await openExperiment(12)
  const sim=page.locator('.simulation')
  await probe(sim,sim.getByRole('button',{name:'重置'}))
  await selectText(sim.locator('output'))
  await button('模拟表征坍塌').click()
  await checkRequest('InfoNCE = 1.0986','θ = 45°')
}

export async function checkCollapsedSelections(page,url) {
  const {button,content,editor,selectText,draft,openExperiment}=await materialSession(page,url)
  async function hide(text,control,end) {
    await selectText(text,end)
    // Avoid a pointerdown that would discard the live range before the collapse.
    await control.evaluate(el=>el.click())
    await content.filter({hasText:'[Selection]'}).waitFor({state:'hidden'})
    assert.equal(await page.evaluate(()=>getSelection().toString()),'')
    assert.equal(await editor.inputValue(),draft)
  }
  await openExperiment(2,'concepts')
  const fold=page.locator('.l4-section .path-fold').first()
  await fold.locator('button').first().click()
  await hide(fold.locator('button').first(),fold.locator('button').first(),'.l4-section .path-fold .l4-block')
  await openExperiment(2,'assignment',{2:{foundationsOpen:true}})
  await button('查看答案').click()
  await hide(page.locator('.recall .flash-back'),button('收起答案'))
  for(const lesson of [2,3,4,5,6]){
    await openExperiment(lesson,'assignment')
    if(lesson===6){
      await button('怎样接入本地训练集').click()
      await hide(page.locator('.cifar .path-fold a'),button('怎样接入本地训练集'))
      await page.locator('details.l4-board > summary').click()
    }
    const hints=page.locator('article details:not(.l4-board) > summary').filter({hasText:'提示'})
    await hints.first().waitFor()
    for(const summary of await hints.all()){
      await summary.click()
      const text=summary.locator('..').locator('div[data-example] p').last()
      await text.waitFor()
      await hide(text,summary)
    }
  }
  await openExperiment(1,'quiz')
  await page.locator('.answers button').first().click()
  await Promise.all([
    page.waitForResponse(r=>r.url().endsWith('/api/journal') && r.request().method()==='PUT' &&
      Object.keys(r.request().postDataJSON().state.entries[1].l1Answers).length===0),
    hide(page.locator('.l4-question .answers button').last(),button('重答本题'),'.explanation p'),
  ])
  await openExperiment(1,'review',{1:{l1Known:[1,2,3,4]}})
  await button('查看答案').click()
  await hide(page.locator('.recall .flash-back'),button('再练一次'))
  assert.equal(await page.locator('.number-strip [aria-current]').innerText(),'1')
}

export async function checkTutorStudyMaterials(page,url) {
  const session=await materialSession(page,url)
  const {button,preview,content,prompts,editor,selectText,draft,openExperiment,checkRequest,asks}=session
  // Model the ranges visible during one event, including disjoint selections
  // that Chromium cannot hold natively. Restore the API before the next action.
  async function selectRanges(selectors,source) {
    await page.evaluate(({selectors,source})=>{
      const ranges=selectors.map(selector=>{
        const range=document.createRange()
        range.selectNodeContents(document.querySelector(selector))
        return range
      })
      const original=window.getSelection
      try {
        window.getSelection=()=>({rangeCount:ranges.length,isCollapsed:false,
          getRangeAt:i=>ranges[i],toString:()=>ranges.join('\n')})
        const target=source?document.querySelector(source):document
        target.dispatchEvent(new Event('selectionchange',{bubbles:!!source}))
      } finally {
        window.getSelection=original
      }
    },{selectors,source})
  }
  await page.setViewportSize({width:1440,height:900})
  await page.goto(url)
  await button('开始新版自测').waitFor()
  await button('AI 助教').click()
  await preview.click()
  await content.filter({hasText:'原单题结果已保留'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/F′\(x\)|Question 1|A\. 0.7|My answer/)
  await button('快捷提问').click()
  assert.doesNotMatch(await prompts.innerText(),/先分析题意|定位错因|变式挑战/)
  assert.equal(session.revision,0)
  await Promise.all([
    page.waitForResponse(r=>r.url().endsWith('/api/journal') && r.request().method()==='PUT' && r.ok()),
    button('开始新版自测').click(),
  ])
  await prompts.filter({hasText:'定位错因'}).waitFor()
  await preview.click()
  await content.filter({hasText:'A. 0.7'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/原单题结果已保留|My answer/)
  assert.deepEqual(session.state.entries[6].l6Answers,{0:0})

  for(const [workshop,solution] of [['PyTorch','best_weights = deepcopy'],['Tiny Transformer','params = (2 * V']]) {
    await page.locator('.catalog .workshop-link').filter({hasText:workshop}).click()
    if(workshop==='Tiny Transformer') await button('工程选学 · 0/3').click()
    await button('参考实现').click()
    if(await preview.getAttribute('aria-expanded')!=='true') await preview.click()
    await editor.fill('Explain the next check')
    await selectText(page.locator('article pre code span').filter({hasText:solution}))
    await button('练习 · TODO').click()
    await content.filter({hasText:'raise NotImplementedError'}).waitFor()
    assert.ok(!(await content.textContent()).includes(solution))
    assert.doesNotMatch(await content.textContent(),/\[Selection\]/)
    assert.equal(await editor.inputValue(),'Explain the next check')
    if(workshop==='PyTorch') {
      await button('发送').click()
      await page.getByText('mock reply',{exact:true}).waitFor()
      assert.match(asks[0].context,/raise NotImplementedError/)
      assert.doesNotMatch(asks[0].context,/best_weights = deepcopy|\[Selection\]/)
    }
  }

  await button('展开 · CS336 衔接实验').click()
  const heading=page.locator('.bridge .study-lab strong').first()
  await button('快捷提问').click()
  const bridgePrompt=prompts.locator('button').filter({hasText:'CS336 · '})
  for(const label of ['BPE','RMSNorm','RoPE','SwiGLU','BPE']) {
    await page.locator('.bridge .lab-modes').getByText(label,{exact:true}).click()
    await bridgePrompt.filter({hasText:'CS336 · '+label}).waitFor()
    assert.equal(await bridgePrompt.count(),1)
  }
  await bridgePrompt.click()
  assert.match(await editor.inputValue(),/^Explain the next check\n.*BPE/)
  await button('撤销插入').click()
  assert.equal(await editor.inputValue(),'Explain the next check')
  await preview.click()
  await selectText(heading)
  await page.locator('.bridge').getByText('RMSNorm',{exact:true}).click()
  await content.filter({hasText:'RMSNorm'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/\[Selection\]/)
  await selectText(heading)
  await button('收起 · CS336 衔接实验').click()
  assert.doesNotMatch(await content.textContent(),/\[Selection\]/)
  await button('快捷提问').click()
  assert.equal(await bridgePrompt.count(),0)
  await prompts.filter({hasText:'拆解当前 TODO'}).waitFor()
  await page.locator('.catalog .workshop-link').filter({hasText:'基础补遗'}).click()
  await button('快捷提问').click()
  const foundationPrompt=prompts.locator('button').filter({hasText:'补遗 · 换例推演'})
  await foundationPrompt.filter({hasText:'硬币'}).waitFor()
  // Finish the debounced save before replacing the mock journal on navigation.
  async function openFoundationStep(index) {
    await Promise.all([
      page.waitForResponse(r=>r.url().endsWith('/api/journal') && r.request().method()==='PUT' &&
        r.request().postDataJSON().state.entries[2]?.foundationsSection===index && r.ok()),
      page.locator('.torch-steps button').nth(index).click(),
    ])
  }
  await openFoundationStep(7)
  await foundationPrompt.filter({hasText:'早停'}).waitFor()
  await editor.fill('保留草稿')
  await foundationPrompt.click()
  assert.match(await editor.inputValue(),/^保留草稿\n.*早停/)
  await button('撤销插入').click()
  assert.equal(await editor.inputValue(),'保留草稿')
  assert.equal(asks.length,1)
  await preview.click()
  await content.filter({hasText:'latest=5 (resume)'}).waitFor()
  await selectText(page.locator('.snapshots b').last())
  await button('训练图水平翻转').click()
  await content.filter({hasText:'Horizontal flip=true'}).waitFor()
  assert.match(await content.textContent(),/\[Selection\]\n□ Latest · 5/)
  await page.getByRole('slider',{name:'耐心值'}).press('End')
  await content.filter({hasText:'latest=9 (resume)'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/\[Selection\]|latest=5 \(resume\)/)
  assert.equal(await editor.inputValue(),'保留草稿')

  // The experiment changes inside a single workshop step or bridge topic.
  // A saved quote survives focus moving to the editor, but not a changed reading.
  async function checkReadout(lab,slider,value,marker) {
    const output=lab.locator('output')
    const initial=await output.innerText()
    await selectText(output)
    await editor.focus()
    await lab.getByRole('slider',{name:slider,exact:true}).fill(value)
    await content.filter({hasText:marker}).waitFor()
    assert.notEqual(await output.innerText(),initial,slider)
    assert.doesNotMatch(await content.textContent(),/\[Selection\]/,slider)
    await selectText(output)
    await lab.getByRole('button',{name:'重置'}).click()
    assert.equal(await output.innerText(),initial,slider)
    assert.doesNotMatch(await content.textContent(),/\[Selection\]/,slider+' reset')
    assert.equal(await editor.inputValue(),draft)
  }
  await openExperiment(2,'assignment',{2:{foundationsOpen:true}})
  const foundations=page.locator('.foundations .study-lab')
  await content.filter({hasText:'HHTH, p=0.5,'}).waitFor()
  const derivation=button('深入理解 · 公式与推导')
  const python=button('选学 · 用 Python 验证')
  assert.doesNotMatch(await content.textContent(),/导数在 0.75|def coin\(/)
  await derivation.click()
  await python.click()
  await content.filter({hasText:'def coin('}).waitFor()
  assert.match(await content.textContent(),/导数在 0.75/)
  await selectText(page.locator('.foundation-extra .l4-block').first())
  await derivation.click()
  assert.doesNotMatch(await content.textContent(),/导数在 0.75|\[Selection\]/)
  assert.match(await content.textContent(),/def coin\(/)
  await python.click()
  assert.doesNotMatch(await content.textContent(),/def coin\(/)
  const controls=[
    ['正面 p','0.51','HHTH, p=0.51,'],['r','-2','r=-2\nMSE = 4'],['z₀','3','z=[3,1]'],
    ['p','0.2','Binary p=0.2,'],['阈值','0.9','threshold ≥ 0.9'],
    ['fan in','80','fan in/out=80/32'],['深度','9','depth=9, layer=4'],
  ]
  for(const [i,args] of controls.entries()) {
    if(i) await page.locator('.torch-steps button').nth(i).click()
    await checkReadout(foundations,...args)
    if(i===1){
      await button('选学 · Huber 对照').click()
      await content.filter({hasText:'r=4, δ=1'}).waitFor()
      await button('选学 · Huber 对照').click()
      assert.doesNotMatch(await content.textContent(),/r=4, δ=1/)
    }
  }
  await openFoundationStep(0)
  // A quote spanning the prompt and a reading is invalid as a whole on reset.
  await selectText(foundations.locator('strong').first(),'.foundations .study-lab output')
  await foundations.getByRole('button',{name:'重置'}).evaluate(el=>el.click())
  assert.equal(await page.evaluate(()=>getSelection().toString()),'')
  assert.doesNotMatch(await content.textContent(),/\[Selection\]/)
  await selectText(foundations.locator('output'))
  await foundations.getByRole('slider',{name:'正面 p'}).press('ArrowRight')
  await checkRequest('HHTH, p=0.51,','HHTH, p=0.5,')

  await openExperiment(2,'concepts',{2:{l2Section:6}})
  await button('计算梯度').click()
  await content.filter({hasText:'dW[1,1]=0.5000'}).waitFor()
  await selectText(page.locator('.train-eq').first())
  await button('更新并重新预测').click()
  await content.filter({hasText:'mean loss=0.7160'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/\[Selection\]|dW\[1,1\]=0.5000/)
  // Let the recap bookmark finish saving before replacing the mock journal.
  await Promise.all([
    page.waitForResponse(r=>r.url().endsWith('/api/journal') && r.request().method()==='PUT' &&
      r.request().postDataJSON().state.learningPath?.lessons[2]?.recap && r.ok()),
    page.locator('.section-pages .primary').click(),
  ])
  await content.filter({hasText:'预测外卖'}).waitFor()
  const summary=page.locator('.path-summary>button')
  assert.doesNotMatch(await content.textContent(),/k-NN 让近邻投票/)
  await summary.click()
  await content.filter({hasText:'k-NN 让近邻投票'}).waitFor()
  await selectText(page.locator('.path-summary .path-feedback strong').first())
  await summary.click()
  assert.doesNotMatch(await content.textContent(),/k-NN 让近邻投票|\[Selection\]/)
  await page.locator('.task-choice .answers button').nth(1).click()
  assert.doesNotMatch(await content.textContent(),/绝对误差就是 3 分钟|mean loss=0.7160/)
  await selectText(page.locator('.task-choice [role=status]'))
  await page.locator('.task-choice .answers button').first().click()
  assert.doesNotMatch(await content.textContent(),/\[Selection\]/)
  await page.locator('.task-choice .answers button').nth(1).click()
  await selectText(page.locator('.task-choice .foundation-link'))
  await page.locator('.task-choice .answers button').first().click()
  assert.doesNotMatch(await content.textContent(),/\[Selection\]/)
  const guide=page.locator('.task-guide')
  await guide.locator('summary').click()
  await selectText(guide.locator('dd').last())
  await guide.locator('summary').click()
  assert.doesNotMatch(await content.textContent(),/\[Selection\]/)
  const recall=page.locator('.path-recap .takeaway h3')
  await selectText(recall)
  await page.locator('.task-choice .answers button').nth(1).click()
  await checkRequest('预测外卖','k-NN 让近邻投票',await recall.innerText())

  await openExperiment(5,'concepts',{5:{l5Section:2}})
  await selectText(page.locator('.cnn-readout b').first())
  await button('黄色').click()
  await checkRequest('R+G+B=6','R+G+B=3')
  await openExperiment(6,'concepts',{6:{l6Section:2}})
  const bnDetail=page.locator('.l4-section>.path-fold>button')
  const architecture=page.locator('.code-cell code')
  await bnDetail.click()
  await architecture.waitFor()
  const codeLine=(await architecture.textContent()).trim().split('\n').find(line=>line.includes('BatchNorm2d'))
  assert.ok(codeLine && (await content.textContent()).includes(codeLine))
  await bnDetail.click()
  await selectText(page.locator('.cnn-readout b'))
  await page.getByRole('slider',{name:'样本 B 偏移'}).press('End')
  await checkRequest('shift B=8',codeLine)

  await openExperiment(11,'assignment',{11:{capstoneOpen:true,capstoneSection:5}})
  await button('展开 · CS336 衔接实验').click()
  const bridge=page.locator('.bridge .study-lab')
  for(const [topic,...args] of [
    ['RMSNorm','平移','3','x=[0, 2, 4, 6]'],['RoPE','Q · m','7','RoPE, m=7,'],
    ['SwiGLU','宽度 h','80','h=80, parameters'],['BPE','合并轮数','1','V=257, T=8,'],
  ]) {
    await page.locator('.bridge .lab-modes').getByText(topic,{exact:true}).click()
    await checkReadout(bridge,...args)
  }
  await selectText(heading)
  await bridge.getByRole('slider',{name:'合并轮数'}).press('ArrowRight')
  assert.ok((await content.textContent()).includes('[Selection]\n'+await heading.innerText()))
  await selectText(bridge.locator('output'))
  await content.filter({hasText:'[Selection]\nV = 257'}).waitFor()
  await button('共享权重').click()
  await content.filter({hasText:'V=257, T=8, tied=true'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/\[Selection\]/)
  await selectText(bridge.locator('output'))
  await bridge.getByRole('button',{name:'重置'}).click()
  await checkRequest('V=256, T=12, tied=false','V=257, T=8,')

  await openExperiment(1)
  await content.filter({hasText:'HWC image'}).waitFor()
  await button('广播对齐').click()
  await content.filter({hasText:'S = [[245,138],[38,206]]'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/HWC image/)
  await button('(2,1)').click()
  await selectText(page.locator('.broadcast-grid b').first())
  await button('N=3').click()
  await checkRequest('样本轴冲突','S = [[245,118]')

  await openExperiment(1,'concepts',{1:{l1Section:1}})
  await selectText(page.locator('.pixel-controls .channel-G b'))
  await page.locator('.pixel-controls .channel-G input').press('Home')
  // The prompt still states the original RGB values. Only the live row must change.
  await checkRequest('RGB[0,0] = [255, 0, 32]','RGB[0,0] = [255, 128, 32]')

  await openExperiment(2,'concepts',{2:{l2Section:3}})
  await selectText(page.locator('.multiply figcaption div'))
  await page.locator('.multiply button').last().click()
  await checkRequest('S[1, 2]','S[0, 0]')

  await openExperiment(2,'concepts',{2:{l2Section:4}})
  await selectText(page.locator('.linear-controls .row span').last())
  await page.locator('.linear-controls input').last().press('End')
  await checkRequest('b=0.7','s = [1.02')

  await openExperiment(3,'concepts',{3:{l3Section:7}})
  await selectText(page.locator('.schedule .row.metrics span').first())
  await page.locator('.schedule input').first().press('End')
  await checkRequest('η=0.10000','η(12) = 0.05500')

  await openExperiment(4,'concepts',{4:{l4Section:4}})
  await page.locator('.network button').last().click()
  await selectText(page.locator('.score-change'))
  await page.locator('.weight-step input').press('Home')
  await checkRequest('Δw=0.00000','0 × 0.01681')

  await openExperiment(3,'concepts',{3:{l3Section:8}})
  await content.filter({hasText:'Least-squares line'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/Hessian 矩阵/)
  await button('折线').click()
  await selectText(page.locator('.capacity .metrics'))
  await page.getByRole('slider',{name:'惩罚强度 λ'}).fill('1')
  await checkRequest('validation MSE=0.186','validation MSE=2.417')

  await openExperiment(4,'concepts')
  const extra=page.locator('.l4-section>.path-fold>button')
  await extra.click()
  await button('样本 2').click()
  await content.filter({hasText:'Network sample 2'}).waitFor()
  await extra.click()
  await button('加入 ReLU').click()
  await content.filter({hasText:'correct=4/4'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/Network sample|17 个参数/)

  await openExperiment(4,'concepts',{4:{l4Section:1}})
  await button('步骤 3').click()
  await selectText(page.locator('.trace-explain code'))
  await button('下一步').click()
  await checkRequest('Step 4/6: ∂f/∂f = 1','Step 3/6:')

  await openExperiment(4,'concepts',{4:{l4Section:2}})
  await selectText(page.locator('.signal-row code').first())
  await button('He × 2').click()
  await checkRequest('initial weights = He × 2','initial weights = He × 1')

  await openExperiment(4)
  await button('激活函数').click()
  await button('GELU').click()
  await selectText(page.locator('.curves small'))
  await button('SiLU').click()
  await checkRequest('SiLU, x=1, f(x)=0.7311','GELU · tanh')

  await openExperiment(4,'concepts',{4:{l4Section:2}})
  const paragraph=page.locator('.l4-block .pair p').first()
  await selectText(paragraph)
  await editor.focus() // The saved passage must outlive the browser's native selection.
  await button('GELU').click()
  await page.getByRole('slider',{name:'x',exact:true}).press('Home')
  await checkRequest('x=-5, f(x)=-2.292e-7, slope=-1.546e-6','-0.0000',await paragraph.innerText())

  // A triple-click can end just inside the next experiment, before its first character.
  await openExperiment(4,'concepts',{4:{l4Section:2}})
  const intro=page.locator('.l4-section > .pair p[lang=zh-CN]').first()
  await intro.click({clickCount:3,position:{x:24,y:12}})
  await content.filter({hasText:'[Selection]'}).waitFor()
  assert.equal(await page.evaluate(()=>getSelection().toString().trim()),await intro.innerText())
  await editor.focus()
  await page.getByRole('slider',{name:'x',exact:true}).press('End')
  await checkRequest('x=5, f(x)=5.0000','x=1, f(x)=1.0000',await intro.innerText())

  await openExperiment(7,'concepts',{7:{l7Section:1}})
  await selectText(page.locator('.study-lab output'))
  await page.getByRole('slider',{name:'PAD',exact:true}).press('End')
  await button('照抄输入（错误）').click()
  await checkRequest('aligned=false','aligned=true')

  await openExperiment(8,'concepts',{8:{l8Section:1}})
  const reflection=page.locator('.path-reflection')
  await reflection.locator('button').click()
  const answer=reflection.locator('.path-feedback p').first()
  const solution=await answer.innerText()
  await content.filter({hasText:'图像区域 → K、V'}).waitFor()
  assert.ok(!(await content.innerText()).includes(solution))
  await selectText(answer)
  await reflection.locator('button').click()
  await checkRequest('注意力矩阵乘 V',solution)

  await openExperiment(8,'concepts',{8:{l8Section:2}})
  const fold=page.locator('.path-fold button').filter({hasText:'稳定计算'})
  await fold.click()
  await content.filter({hasText:'单位方差'}).waitFor()
  await selectText(page.locator('.path-fold .l4-block p').first())
  await fold.click()
  await button('3 · 输出').click()
  await page.getByRole('slider',{name:'V₁',exact:true}).press('End')
  await checkRequest('V = [[2], [10]]','单位方差')

  await openExperiment(8)
  const heatmap=page.locator('.study-lab output')
  const width=page.getByRole('slider',{name:'log₂ dₖ'})
  await selectText(heatmap)
  await width.press('End')
  await checkRequest('dₖ = 1024','dₖ = 64','S[1] =')

  // Touch the first character boundary of the independent example, without selecting it.
  await openExperiment(8)
  await heatmap.evaluate(el=>{
    const selection=window.getSelection()
    selection.setBaseAndExtent(document.querySelector('.scaling-demo strong').firstChild,0,el,0)
  })
  await content.filter({hasText:'[Selection]'}).waitFor()
  await width.press('End')
  await checkRequest('dₖ = 1024','dₖ = 64','S[1] =')

  // Keep the native highlight as well as the saved passage when the start
  // just touches the preceding experiment. One extra character must count.
  await openExperiment(8)
  for(const extra of [0,1]) {
    await heatmap.evaluate((el,extra)=>{
      const title=document.querySelector('.scaling-demo strong')
      const last=el.lastChild
      getSelection().setBaseAndExtent(last,last.length-extra,title,title.childNodes.length)
    },extra)
    await content.filter({hasText:extra?'[Selection]\n0':'[Selection]\n维度与权重集中程度'}).waitFor()
    await button(extra?'Q1':'Q0').evaluate(el=>el.click())
    assert.equal(await page.evaluate(()=>getSelection().toString().trim()),extra?'':'维度与权重集中程度 · dₖ = 64')
    assert.equal((await content.textContent()).includes('[Selection]'),!extra)
  }

  // Removing a quote must also retire the live range. Otherwise correcting
  // the boundary after Q1 → Q0 can attach the same text again.
  await openExperiment(8)
  const title=page.locator('.scaling-demo strong')
  await heatmap.evaluate(el=>{
    const heading=document.querySelector('.scaling-demo strong')
    const last=el.lastChild
    getSelection().setBaseAndExtent(heading,heading.childNodes.length,last,last.length)
  })
  await content.filter({hasText:'[Selection]\n'+await title.innerText()}).waitFor()
  await preview.click()
  const remove=button('选中文本')
  await remove.click()
  await remove.waitFor({state:'hidden'})
  assert.equal(await page.evaluate(()=>getSelection().toString()),'')
  await button('Q0').click()
  await preview.click()
  await checkRequest('O[0] =','O[1] =')

  // Reopening the same chat restores a nonempty draft. Its textarea can
  // emit selectionchange without the reader making another selection.
  await openExperiment(8)
  await selectText(page.locator('.study-lab > .pair p').last())
  await button('收起助教').click()
  await button('AI 助教').click()
  await preview.click()
  assert.doesNotMatch(await content.textContent(),/\[Selection\]/)
  // Even if the browser still reports a reader range, a control event is not a new quote.
  await selectRanges(['.study-lab output'],'.tutor-editor textarea')
  await checkRequest('dₖ = 64','dₖ = 1024')

  // A fresh selection made with the tutor closed still belongs to the next question.
  await openExperiment(8)
  await selectText(title)
  await button('收起助教').click()
  assert.equal(await page.evaluate(()=>getSelection().toString()),'')
  await title.evaluate(el=>getSelection().selectAllChildren(el))
  await button('AI 助教').click()
  await preview.click()
  await content.filter({hasText:'[Selection]'}).waitFor()
  await checkRequest('dₖ = 64','dₖ = 1024',await title.innerText())

  await openExperiment(8)
  await selectRanges(['.study-lab output','.scaling-demo strong'])
  await content.filter({hasText:'[Selection]'}).waitFor()
  assert.match(await content.textContent(),/\[Selection\]\nS\[1\].*?\n维度与权重集中程度 · dₖ = 64/s)
  await editor.focus()
  await width.press('End')
  await checkRequest('dₖ = 1024','dₖ = 64')

  await openExperiment(8)
  await selectRanges(['.study-lab output','.crumb'])
  await checkRequest('dₖ = 64','[Selection]')

  await openExperiment(8)
  await selectText(page.locator('.scaling-demo strong'))
  await button('Q2').click()
  await content.filter({hasText:'O[2] ='}).waitFor()
  assert.match(await content.textContent(),/\[Selection\]\n维度与权重集中程度 · dₖ = 64/)
  await width.press('End')
  await content.filter({hasText:'dₖ = 1024'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/\[Selection\]|dₖ = 64/)
  await selectText(heatmap)
  await button('Q0').click()
  assert.doesNotMatch(await content.textContent(),/\[Selection\]/)
  // Changing either end of a passage spanning both examples invalidates it.
  for(const change of [()=>width.press('Home'),()=>button('Q1').click()]) {
    await selectText(heatmap,'.scaling-demo strong')
    await editor.focus()
    await change()
    assert.doesNotMatch(await content.textContent(),/\[Selection\]/)
  }
  await selectText(page.locator('.scaling-demo strong'))
  await page.locator('.study-lab').getByRole('button',{name:'重置'}).click()
  await content.filter({hasText:'dₖ = 64'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/\[Selection\]|dₖ = 2\b/)
  await button('缓存估算').click()
  await selectText(page.locator('.kv-heads output'))
  await button('MQA · 1').click()
  assert.doesNotMatch(await content.textContent(),/dₖ = 1024|MHA · 8/)
  await checkRequest('all KV layers MiB=3','all KV layers MiB=24')

  for(const [lesson,show,feedback,next,current] of [
    [3,'过拟合','验证损失触底后','组 B','Run B'],
    [13,'核对思路','去掉判别器','情境 2','没有要重建的原图'],
  ]) {
    await openExperiment(lesson)
    for(const action of lesson===13?['收起','重置',next]:['重置',next]) {
      await button(show).click()
      await selectText(page.locator('article').getByText(feedback).last())
      await button(action).click()
      const text=await content.textContent()
      assert.ok(!text.includes(feedback))
      assert.doesNotMatch(text,/\[Selection\]/)
      assert.equal(await editor.inputValue(),draft)
    }
    await checkRequest(current,feedback)
  }

  await openExperiment(3)
  await button('过拟合').click()
  const verdict=page.locator('.diagnosis-feedback strong')
  await selectText(verdict)
  await button('高位停滞').click()
  assert.match(await verdict.innerText(),/再对照曲线/)
  await checkRequest('Run A, step 0','判断正确')

  await openExperiment(3)
  const gap=page.locator('.diagnosis .trace-label span').last()
  await selectText(gap)
  await button('下一步').click()
  assert.equal(await gap.innerText(),'差值 0.06')
  await checkRequest('gap (val − train)=0.06','差值 0.00')

  await openExperiment(13)
  const nll=page.locator('.simulation output').last()
  await selectText(nll)
  await page.getByRole('slider',{name:'第二步条件概率'}).press('End')
  assert.equal(await nll.innerText(),'−ln p = 1.6094')
  await checkRequest('−ln p = 1.6094','−ln p = 2.3026')

  await openExperiment(6,'assignment',{6:{torchOpen:true,torchSection:2}})
  await content.filter({hasText:'opt.zero_grad'}).waitFor()
  await selectText(page.locator('.torch-trace [aria-live] p').last())
  await page.locator('.torch-trace button').last().click()
  await content.filter({hasText:'Adam 用这些梯度'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/\[Selection\]/)
  await button('自己写 · TODO').click()
  await checkRequest('raise NotImplementedError','opt.zero_grad')

  await openExperiment(6,'assignment')
  await page.locator('.cifar-epochs button').filter({hasText:'第 4 轮'}).click()
  await selectText(page.locator('.cifar-check [role=status] p').last())
  await page.locator('.cifar-epochs button').filter({hasText:'第 2 轮'}).click()
  await checkRequest('验证 CE 降到 0.82','0.30 是训练损失')

  await openExperiment(6,'assignment')
  const prepare=button('怎样接入本地训练集')
  await prepare.click()
  await content.filter({hasText:'np.savez'}).waitFor()
  assert.doesNotMatch(await content.innerText(),/实现小型残差块/)
  await selectText(page.locator('.cifar .path-fold p').filter({hasText:'已有训练数组'}))
  await prepare.click()
  await button('难分的错例').click()
  await checkRequest('鸟 32%','np.savez')
  assert.doesNotMatch(asks.at(-1).context,/实现小型残差块/)

  await openExperiment(6,'assignment')
  const report=page.locator('.error-analysis')
  await button('按行').click()
  await selectText(report.getByText('10 张猫中有 2 张',{exact:false}))
  await button('按列').click()
  await content.filter({hasText:'Column percentages'}).waitFor()
  assert.match(await content.textContent(),/25\.0%/)
  assert.doesNotMatch(await content.textContent(),/\[Selection\]|Row percentages|np\.add\.at/)
  await button('展开 NumPy').click()
  await content.filter({hasText:'np.add.at'}).waitFor()
  await selectText(report.locator('pre code span').filter({hasText:'np.add.at'}))
  await button('收起 NumPy').click()
  await checkRequest('Column percentages','np.add.at')
}

export async function checkVisiblePrompts(page,url) {
  const {button,openExperiment,prompts,preview,content}=await materialSession(page,url)
  const derive=prompts.getByText('逐步推导',{exact:false})
  const quick=button('快捷提问')
  await openExperiment(2,'assignment',{2:{foundationsOpen:true}})
  await quick.click()
  await prompts.getByText(/补遗 · 换例推演/).first().waitFor()
  assert.equal(await derive.count(),0)
  const fold=button('深入理解 · 公式与推导')
  await fold.click()
  await derive.waitFor()
  await fold.click()
  await derive.waitFor({state:'hidden'})
  await page.locator('.catalog .workshop-link').filter({hasText:'PyTorch'}).click()
  await page.locator('.torch-trace').waitFor()
  await quick.click()
  for(const i of [1,3]){
    await page.locator('.torch-steps button').nth(i).click()
    await prompts.getByText(/读懂当前行/).first().waitFor()
    assert.doesNotMatch(await prompts.innerText(),/逐步推导|只提示下一步|核对参考实现/)
    await preview.click()
    const line=await page.locator('.torch-trace [aria-pressed=true] code').innerText()
    assert.ok((await content.textContent()).includes('Active line · '+line))
    await quick.click()
    await button('自己写 · TODO').click()
    await prompts.getByText(/拆解当前 TODO/).first().waitFor()
    await button('完整代码').click()
    await prompts.getByText(/核对参考实现/).first().waitFor()
    assert.doesNotMatch(await prompts.innerText(),/读懂当前行|拆解当前 TODO/)
  }
  await page.locator('.tabs').getByRole('button',{name:'核心概念'}).click()
  await button('本讲目录与选学').click()
  await page.locator('.path-top nav .l4-index button').last().click()
  await prompts.getByText(/听我复述/).first().waitFor()
  assert.equal(await derive.count(),0)
  assert.doesNotMatch(await prompts.innerText(),/手算一个例子/)
}

export async function checkTutorPrompts(page,url) {
  const asks=[],unexpected=[]
  await page.route('**/api/**',route=>{
    const req=route.request(), path=new URL(req.url()).pathname
    if (path==='/api/journal') return route.fulfill({headers:{'X-Studio-Instance':'test'},json:{revision:0,state:concepts}})
    if (path==='/api/tutor') return route.fulfill({json:emptyChat})
    if (path==='/api/tutor/ask') {
      asks.push(req.postDataJSON())
      return route.fulfill({body:[{type:'start'},{type:'delta',text:'saved'},{type:'done'}].map(x=>JSON.stringify(x)+'\n').join('')})
    }
    unexpected.push(path)
    return route.abort()
  })
  await page.setViewportSize({width:1440,height:900})
  await page.goto(url)
  const button=name=>page.getByRole('button',{name,exact:true})
  const tab=name=>page.locator('.tabs').getByRole('button',{name,exact:true}).click()
  const quick=button('快捷提问')
  const prompt=name=>page.locator('.quick-prompts button').filter({hasText:name})
  const mode=page.getByLabel('教学模式')
  const editor=page.getByLabel('向助教提问')
  const preview=page.getByRole('button',{name:/上下文预览/})
  const content=page.locator('.tutor-preview pre')
  await button('AI 助教').click()
  await editor.fill('保留我的草稿')
  const originalMode=await mode.inputValue()
  for(const [week,expected] of [[3,'socratic'],[6,'socratic'],[10,'socratic'],[11,'interview']]) {
    await quick.click()
    await page.locator('.quick-prompts summary').click()
    await prompt(week===11?'选学 · L11':'第 '+week+' 周').click()
    assert.equal(await mode.inputValue(),expected)
    assert.match(await editor.inputValue(),week===10?/^保留我的草稿\n.*预测.*等我解释/:/^保留我的草稿\n.*等我说出假设/)
    if(week===11) assert.equal(await page.getByLabel('回答语言').inputValue(),'en')
    if(week===10) assert.ok(await page.getByLabel('回答语言').isEnabled())
    await button('撤销插入').click()
    assert.equal(await mode.inputValue(),originalMode)
    assert.equal(await editor.inputValue(),'保留我的草稿')
  }
  assert.deepEqual(asks,[])
  await editor.fill('')
  await quick.click()
  await prompt('逐步推导').click()
  assert.equal(await mode.inputValue(),'derive')
  assert.match(await editor.inputValue(),/张量形状/)
  await quick.click()
  await page.getByRole('button',{name:'本讲目录与选学'}).click()
  await page.locator('.path-option').filter({hasText:'代码验证'}).click()
  await prompt('跟踪张量形状').waitFor()
  await tab('编程作业')
  await prompt('只提示下一步').click()
  assert.equal(await mode.inputValue(),'hint')
  assert.equal(await page.getByLabel('提示等级').inputValue(),'1')
  await quick.click()
  await tab('自测')
  await prompt('先分析题意').waitFor()
  const options=page.locator('.reader .answers button')
  async function checkVisibleOptions() {
    const texts=await options.allTextContents()
    assert.deepEqual(texts.map(t=>t[0]),['A','B','C'])
    const lines=texts.map(t=>t[0]+'. '+t.slice(1)).join('\n')
    await preview.click()
    assert.ok((await content.textContent()).includes(lines))
    await quick.click()
  }
  await checkVisibleOptions()
  await options.filter({hasText:'3,072 × 10'}).click()
  await prompt('定位错因').waitFor()
  await button('重答本题').click()
  await prompt('先分析题意').waitFor()
  await options.filter({hasText:'10 × 3,072'}).click()
  await prompt('变式挑战').waitFor()
  await tab('复习')
  await prompt('换个例子考我').waitFor()
  await button('查看答案').click()
  await prompt('复述后追问').waitFor()
  const back=await page.locator('.flash-back').innerText()
  await preview.click()
  assert.ok(back && !((await content.textContent()).includes(back.split('\n')[0])))
  await quick.click()
  await tab('交互实验')
  await editor.fill('')
  await prompt('先预测再验证').waitFor()
  assert.equal(await prompt('跟踪张量形状').count(),0)
  await prompt('先预测再验证').click()
  assert.equal(await mode.inputValue(),'socratic')
  assert.deepEqual(asks,[])
  await preview.click()
  assert.equal(await page.locator('.sources input:checked').count(),2)
  const plot=page.locator('.knn svg[role=group]')
  const count=page.locator('.context-title strong')
  await content.filter({hasText:'point=(0.00, 0.00)'}).waitFor()
  const before=parseInt(await count.innerText())
  await plot.press('ArrowLeft')
  await content.filter({hasText:'point=(-0.25, 0.00)'}).waitFor()
  assert.equal(parseInt(await count.innerText()),before+1)
  await preview.click()
  await plot.press('ArrowLeft')
  await button('发送').click()
  await page.getByText('saved',{exact:true}).waitFor()
  assert.equal(asks.length,1)
  assert.equal(asks[0].mode,'socratic')
  assert.match(asks[0].question,/预测结果/)
  assert.match(asks[0].context,/point=\(-0\.50, 0\.00\)/)
  assert.doesNotMatch(asks[0].context,/\[(Notes|Pasted code|Quiz history)\]/)
  await page.locator('.catalog .workshop-link').filter({hasText:'PyTorch'}).click()
  await button('选学 · 完整七步').click()
  await page.locator('.cnn .torch-steps button').nth(5).click()
  await quick.click()
  await prompt('拆解当前 TODO').waitFor()
  await checkVisibleOptions()
  await preview.click()
  await content.filter({hasText:'raise NotImplementedError'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/best_weights = deepcopy/)
  await page.locator('.cnn .l4-switch').getByText('参考实现').click()
  await content.filter({hasText:'best_weights = deepcopy'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/raise NotImplementedError/)
  await quick.click()
  await prompt('核对参考实现').waitFor()
  await tab('交互实验')
  await page.locator('.cnn .lab-modes button').filter({hasText:'归一化反传'}).click()
  await preview.click()
  const affine=page.locator('.cnn-readout span')
  await content.filter({hasText:await affine.innerText()}).waitFor()
  await page.locator('.cnn-range input').press('End')
  await content.filter({hasText:await affine.innerText()}).waitFor()
  await page.locator('.catalog .workshop-link').filter({hasText:'Tiny Transformer'}).click()
  await page.locator('.tiny .code-cell').waitFor()
  await quick.click()
  await checkVisibleOptions()
  await prompt('拆解当前 TODO').waitFor()
  await page.locator('.tiny').getByText('参考实现',{exact:true}).click()
  await prompt('核对参考实现').click()
  assert.equal(await mode.inputValue(),'debug')
  await editor.fill('manually revised')
  assert.equal(await button('撤销插入').count(),0)
  await preview.click()
  await page.getByLabel('当前概念',{exact:true}).uncheck()
  await preview.click()
  await page.getByText('未附加代码',{exact:false}).waitFor()
  await editor.fill('')
  assert.equal(await button('检查上下文').count(),0)
  await tab('自测')
  for (const [id,expected] of [[12,['A0','B1','C−1']],[13,['A0.9','B0.2','C0.1']]]) {
    await page.locator('.catalog .outline-item').filter({has:page.getByText(String(id),{exact:true})}).click()
    await tab('自测')
    await options.first().waitFor()
    assert.deepEqual(await options.allTextContents(),expected)
    await checkVisibleOptions()
  }

  // Preview the current readings. A hidden prompt solution or a card back stays private.
  const choose=id=>page.locator('.catalog .outline-item:not(.workshop-link)')
    .filter({has:page.getByText(String(id).padStart(2,'0'),{exact:true})}).click()
  await tab('交互实验')
  await preview.click()
  await content.filter({hasText:'−ln p = 2.3026'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/去掉判别器/)
  await button('核对思路').click()
  await content.filter({hasText:'去掉判别器'}).waitFor()
  await button('情境 2').click()
  await content.filter({hasText:'现在没有要重建的原图'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/去掉判别器|从先验中采样 z/)
  await choose(12)
  await tab('交互实验')
  await button('模拟表征坍塌').click()
  await preview.click()
  await content.filter({hasText:'InfoNCE = 1.0986'}).waitFor()
  await tab('核心概念')
  await content.filter({hasText:'假负样本'}).waitFor()
  await tab('复习')
  await button('展开要点核对').click()
  await content.filter({hasText:'如何检验编码器'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/假负样本|随机特征的线性探测/)
  await choose(3)
  await tab('交互实验')
  await page.locator('.l3 .lab-modes button').filter({hasText:'训练诊断'}).click()
  await preview.click()
  await content.filter({hasText:'Run A, step 0'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/保留最佳检查点/)
  await page.locator('.diagnosis input').press('End')
  await content.filter({hasText:'gap (val − train)=0.82'}).waitFor()
  await choose(5)
  await tab('交互实验')
  await page.locator('.cnn .lab-modes button').last().click()
  await button('dY = j − i').click()
  await preview.click()
  await content.filter({hasText:'dX[2, 2] = -6 from 9 windows'}).waitFor()
  assert.doesNotMatch(await content.textContent(),/Run A, step/)
  assert.equal(asks.length,1)
  assert.deepEqual(unexpected,[])
}

export async function checkTutorDraftRecovery(page,url) {
  const asks=[]
  const session='a'.repeat(32)
  const turns=['codex','other'].map((provider,i)=>({provider,request:String(i).repeat(32),
    question:'local '+i,answer:'old '+i,mode:'explain'}))
  await page.route('**/api/**',route=>{
    const req=route.request(),u=new URL(req.url())
    if (u.pathname==='/api/journal') return route.fulfill({headers:{'X-Studio-Instance':'test'},json:{revision:0,state:concepts}})
    if (u.pathname==='/api/tutor') {
      const current=u.searchParams.get('session')||session
      return route.fulfill({json:{...emptyChat,session:current,sessions:[{session,title:'old',count:2}],
        turns:current===session?turns:[]}})
    }
    if (u.pathname==='/api/tutor/ask') {
      asks.push(req.postDataJSON())
      return route.fulfill({status:409,json:'limit'})
    }
    return route.abort()
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const select=name=>page.getByRole('combobox',{name,exact:true})
  const check=name=>page.getByRole('checkbox',{name})
  const preview=page.getByRole('button',{name:/上下文预览/})
  const editor=page.getByLabel('向助教提问')
  const derive=page.locator('.quick-prompts button').filter({hasText:'逐步推导'})
  await page.setViewportSize({width:360,height:680})
  await page.goto(url)
  await button('AI 助教').click()
  await editor.fill('original draft')
  await select('教学模式').selectOption('hint')
  await select('提示等级').selectOption('3')
  await select('回答语言').selectOption('both')
  await preview.click()
  await button('仅发送当前概念').click()
  await select('最近对话轮数').selectOption('1')
  await check('当前概念').uncheck()
  await button('快捷提问').click()
  await derive.click()
  await button('检查上下文').click()
  assert.ok(!await check('当前概念').isChecked())
  await button('撤销插入').click()
  assert.equal(await page.getByText(/未附加当前概念/).count(),0)
  assert.equal(await editor.inputValue(),'original draft')
  assert.equal(await select('提示等级').inputValue(),'3')
  await button('快捷提问').click()
  await derive.click()
  await editor.press('End')
  await editor.press('Space')
  assert.equal(await button('撤销插入').count(),0)
  await button('收起助教').click()
  await button('AI 助教').click()
  await button('检查上下文').click()
  assert.ok(!await check('当前概念').isChecked())
  await check('当前概念').check()
  assert.equal(await page.getByText(/未附加当前概念/).count(),0)
  await check('作业代码').check()
  await page.getByLabel('粘贴作业代码').fill('private_code()')
  await check(/仅本轮允许/).check()
  await button('快捷提问').click()
  await derive.click()
  const expected=await editor.inputValue()
  await button('收起助教').click()
  await button('AI 助教').click()
  await preview.click()
  assert.equal(await editor.inputValue(),expected)
  assert.equal(await select('教学模式').inputValue(),'derive')
  assert.equal(await select('回答语言').inputValue(),'both')
  assert.equal(await select('最近对话轮数').inputValue(),'1')
  assert.ok(!await check(/仅本轮允许/).isChecked())
  assert.ok(!await check('作业代码').isChecked())
  await button('新建对话').click()
  await editor.fill('other draft')
  assert.equal(await select('教学模式').inputValue(),'explain')
  await select('本讲对话').selectOption(session)
  await button('附加代码').waitFor()
  assert.equal(await editor.inputValue(),expected)
  assert.equal(await button('发送').evaluate(el=>getComputedStyle(el).height),'30px')
  assert.ok(await page.locator('.tutor').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await button('发送').click()
  await page.getByRole('alert').filter({hasText:'额度'}).waitFor()
  assert.equal(asks.length,1)
  assert.equal(asks[0].mode,'derive')
  assert.equal(asks[0].language,'both')
  assert.deepEqual(asks[0].history,[])
  assert.equal(asks[0].shareHistory,false)
  assert.match(asks[0].context,/^\[Concept\]/)
  assert.doesNotMatch(asks[0].context,/private_code|\[Lecture\]/)
  assert.ok(!await page.evaluate(()=>/private_code|original draft/.test(JSON.stringify(localStorage))))
}

export async function checkTutorSwitchAndQuota(page,url) {
  const slow=Promise.withResolvers(), refresh=Promise.withResolvers()
  const model={id:'m+1',name:'Example',efforts:['low','high'],defaultEffort:'high'}
  const requests=[],asks=[]
  let login=false,legacy=false
  const now=Date.UTC(2026,10,1)
  await page.clock.install({time:new Date(now)})
  await page.route('**/api/**',async route=>{
    const req=route.request(),u=new URL(req.url()),provider=u.searchParams.get('provider')
    if (u.pathname==='/api/journal') return route.fulfill({headers:{'X-Studio-Instance':'test'},json:{revision:0,state:null}})
    if (u.pathname==='/api/tutor') return route.fulfill({json:{...emptyChat,providers:[codex,other]}})
    if (u.pathname==='/api/tutor/providers') {
      if (provider==='other') await slow.promise
      const row=provider==='other'?other:codex
      return route.fulfill({json:[login && provider==='other'?{...row,models:[],error:'login'}:{...row,models:[model]}]})
    }
    if (u.pathname==='/api/tutor/quota') {
      requests.push([provider,u.searchParams.get('refresh')])
      if (legacy) return route.fulfill({status:404,body:'no route'})
      if (u.searchParams.has('refresh')) await refresh.promise
      return route.fulfill({json:{checked:now/1000,windows:[{period:'5h',remaining:provider==='other'?19.98:4.98,reset:now/1000+120}]}})
    }
    if (u.pathname==='/api/tutor/ask') {
      asks.push(req.postDataJSON())
      return route.fulfill({status:409,json:'limit'})
    }
    return route.abort()
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const select=name=>page.getByRole('combobox',{name,exact:true})
  await page.goto(url)
  await button('AI 助教').click()
  await page.getByLabel('向助教提问').fill('synthetic')
  await button('发送').click()
  await button('切换至 Example AI').click()
  try {
    assert.equal(await select('供应商').inputValue(),'other')
    assert.ok(await button('应用').isDisabled())
    await button('查询额度').click()
    await page.locator('.quota-window[data-level=low] b').filter({hasText:'<5%'}).waitFor()
    assert.ok(await button('刷新额度').isDisabled())
    assert.deepEqual(requests,[['codex',null]])
    await select('供应商').selectOption('codex')
    await select('模型').selectOption('m+1')
    await select('思考强度').selectOption('low')
    slow.resolve()
    await page.locator('.quota-window[data-level=warn] b').filter({hasText:'<20%'}).waitFor()
    assert.equal(await select('供应商').inputValue(),'codex')
    assert.equal(await select('思考强度').inputValue(),'low')
    await page.clock.fastForward(135000)
    await page.getByText(/已到重置时间/).first().waitFor()
    assert.equal(requests.length,2)
    await button('刷新额度').click()
    assert.ok(await button('刷新额度').isDisabled())
    refresh.resolve()
    await page.locator('.quota-window').nth(1).waitFor()
    assert.equal(requests.length,4)
    assert.ok(requests.slice(2).every(([,force])=>force==='1'))
    login=true
    await button('刷新模型列表').click()
    await page.getByText(/登录后刷新模型列表/).waitFor()
    assert.equal(await page.locator('.quota-window').count(),1)
    assert.equal(requests.length,4)
    legacy=true
    await button('刷新额度').click()
    await page.getByText(/重启学习平台以查询额度/).waitFor()
    assert.deepEqual(requests.slice(4),[['codex','1']])
    await button('应用').click()
    assert.equal(asks.length,1)
    await button('发送').click()
    await button('切换至 Example AI').waitFor()
    assert.equal(asks[1].provider,'codex')
    assert.equal(asks[1].model,'m+1')
    assert.equal(asks[1].effort,'low')
  } finally {
    slow.resolve()
    refresh.resolve()
  }
}

export async function checkTutorInvalidPreferences(page,url) {
  const asks=[]
  await page.addInitScript(()=>localStorage.setItem('studio.tutor.v1.study','{'))
  await page.route('**/api/**',route=>{
    const req=route.request(),u=new URL(req.url())
    if (u.pathname==='/api/journal') return route.fulfill({headers:{'X-Studio-Instance':'test'},json:{revision:0,state:null}})
    if (u.pathname==='/api/tutor') return route.fulfill({json:emptyChat})
    if (u.pathname==='/api/tutor/providers') return route.fulfill({json:[{...codex,models:[]}]})
    if (u.pathname==='/api/tutor/ask') asks.push(req.postDataJSON())
    return route.abort()
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  await page.goto(url)
  await button('AI 助教').click()
  await page.getByLabel('向助教提问').fill('choose first')
  await page.getByRole('alert').getByRole('button',{name:'选择模型'}).click()
  assert.ok(await button('应用').isDisabled())
  await page.getByRole('combobox',{name:'供应商',exact:true}).selectOption('codex')
  await button('应用').click()
  assert.ok(await button('发送').isEnabled())
  assert.deepEqual(asks,[])
}

export async function checkTutorModelRecovery(page,url) {
  const probes=[],unexpected=[]
  const session='a'.repeat(32)
  const model={id:'saved',name:'Saved',efforts:['low','high'],defaultEffort:'high'}
  let available=true
  await page.route('**/api/**',route=>{
    const u=new URL(route.request().url())
    if (u.pathname==='/api/journal') return route.fulfill({headers:{'X-Studio-Instance':'isolated'},json:{revision:0,state:null}})
    if (u.pathname==='/api/tutor') {
      const current=u.searchParams.get('session')||session
      return route.fulfill({json:{...emptyChat,providers:[codex,other],session:current,
        sessions:[{session,title:'Saved chat',count:1}],turns:current===session?
          [{provider:'other',request:'b'.repeat(32),question:'Earlier',answer:'Reply',mode:'explain'}]:[]}})
    }
    if (u.pathname==='/api/tutor/providers') {
      const id=u.searchParams.get('provider')
      probes.push([id,u.searchParams.get('refresh')])
      const row=id==='other'?other:codex
      return route.fulfill({json:[{...row,models:available?[model]:[]}]})
    }
    unexpected.push(u.pathname)
    return route.abort()
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const click=name=>button(name).click()
  const ready=async()=>{
    await page.getByLabel('向助教提问').fill('synthetic')
    await page.locator('.tutor-editor button:enabled').waitFor()
    assert.match(await button('选择助教模型').innerText(),/Example AI · saved · Low/)
  }
  await page.setViewportSize({width:1440,height:900})
  await page.goto(url)
  await page.evaluate(()=>localStorage.setItem('studio.tutor.v1.study',JSON.stringify({
    active:'other',choices:[{provider:'other',model:'saved',effort:'low'}],mode:'explain',reply:'zh'})))
  await page.reload()
  await click('AI 助教')
  await ready()
  await click('收起助教')
  await click('AI 助教')
  await ready()
  await click('新建对话')
  await ready()
  await page.getByRole('combobox',{name:'本讲对话'}).selectOption(session)
  await ready()
  for (const n of [0,1]) {
    await page.locator('.catalog .outline-item').nth(n).click()
    await ready()
  }
  assert.deepEqual(probes,[['other',null]])

  // The picker can invalidate a previously good choice even if closed without Apply.
  await click('选择助教模型')
  await page.locator('dialog .primary:enabled').waitFor()
  available=false
  await click('刷新模型列表')
  await page.getByRole('dialog').getByText(/无法读取模型列表/).first().waitFor()
  await page.locator('dialog select option[value=other]:disabled').waitFor({state:'attached'})
  await page.keyboard.press('Escape')
  await page.getByRole('alert').getByText('选择模型').waitFor()
  assert.ok(await button('发送').isDisabled())
  assert.ok(probes.some(([id,force])=>id==='other' && force==='1'))
  const count=probes.length
  await click('收起助教')
  await click('AI 助教')
  await page.getByRole('alert').getByText('选择模型').waitFor()
  assert.ok(await button('发送').isDisabled())
  assert.equal(probes.length,count)
  available=true
  await click('选择助教模型')
  await click('应用')
  await ready()
  const beforeReload=probes.length
  await page.reload()
  await click('AI 助教')
  await ready()
  assert.deepEqual(probes.slice(beforeReload),[['other',null]])
  assert.deepEqual(unexpected,[])
}

export async function checkTutorModePreferences(page,url) {
  const asks=[]
  await page.route('**/api/**',route=>{
    const req=route.request(),u=new URL(req.url())
    if (u.pathname==='/api/journal') return route.fulfill({headers:{'X-Studio-Instance':'test'},json:{revision:0,state:concepts}})
    if (u.pathname==='/api/tutor') return route.fulfill({json:{...emptyChat,session:u.searchParams.get('session')||null}})
    if (u.pathname==='/api/tutor/providers') return route.fulfill({json:[{...codex,
      models:[{id:'demo',name:'Demo',efforts:['high'],defaultEffort:'high'}]}]})
    if (u.pathname==='/api/tutor/ask') {
      asks.push(req.postDataJSON())
      return route.fulfill({body:[{type:'start'},{type:'delta',text:'saved'},{type:'done'}].map(x=>JSON.stringify(x)+'\n').join('')})
    }
    return route.abort()
  })
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  const select=name=>page.getByRole('combobox',{name,exact:true})
  const mode=select('教学模式')
  const derive=async()=>{
    await click('快捷提问')
    await page.locator('.quick-prompts button').filter({hasText:'逐步推导'}).click()
    assert.equal(await mode.inputValue(),'derive')
  }
  // Queue reads behind the preference write, including under browser load.
  const saved=()=>page.evaluate(()=>navigator.locks.request('studio.tutor.v1.study',lock=>{
    const {mode,reply}=JSON.parse(localStorage.getItem(lock.name))
    return [mode,reply]
  }))
  await page.goto(url)
  await click('AI 助教')
  await mode.selectOption('hint')
  await derive()
  await click('选择助教模型')
  await page.getByLabel(/在此浏览器记住/).check()
  await click('应用')
  assert.deepEqual(await saved(),['hint','zh'])
  await select('回答语言').selectOption('both')
  assert.deepEqual(await saved(),['hint','both'])
  await click('撤销插入')
  assert.equal(await mode.inputValue(),'hint')
  await derive()
  await click('收起助教')
  await click('AI 助教')
  await page.locator('.tutor-editor button:enabled').waitFor()
  assert.equal(await mode.inputValue(),'derive')
  await click('选择助教模型')
  await select('模型').selectOption('demo')
  await click('应用')
  assert.deepEqual(await saved(),['hint','both'])
  await click('发送')
  await page.getByText('saved',{exact:true}).waitFor()
  assert.equal(asks[0].mode,'derive')
  await click('新建对话')
  await page.locator('.tutor-editor textarea:not([readonly])').waitFor()
  assert.equal(await mode.inputValue(),'hint')
  await mode.selectOption('quiz')
  await derive()
  await select('回答语言').selectOption('en')
  assert.deepEqual(await saved(),['quiz','en'])
  await page.reload()
  await click('AI 助教')
  await page.locator('.tutor-editor textarea:not([readonly])').waitFor()
  assert.equal(await mode.inputValue(),'quiz')
  assert.equal(await select('回答语言').inputValue(),'en')
  assert.equal(asks.length,1)
}

export async function checkTutorTabPreferences(page,url) {
  const key='studio.tutor.v1.study'
  const providers=[codex,other]
  const model={id:'demo',name:'Demo',efforts:['high'],defaultEffort:'high'}
  const open=async tab=>{
    await tab.route('**/api/**',route=>{
      const u=new URL(route.request().url())
      if (u.pathname==='/api/journal') return route.fulfill({headers:{'X-Studio-Instance':'test'},json:{revision:0,state:null}})
      if (u.pathname==='/api/tutor') return route.fulfill({json:{...emptyChat,providers}})
      if (u.pathname==='/api/tutor/providers') return route.fulfill({json:[
        {...providers.find(p=>p.id===u.searchParams.get('provider')),models:[model]}]})
      return route.abort()
    })
    await tab.goto(url)
    const click=name=>tab.getByRole('button',{name,exact:true}).click()
    await click('AI 助教')
    await tab.locator('.tutor-editor textarea:not([readonly])').waitFor()
    return {click,remember:tab.getByLabel(/在此浏览器记住/)}
  }
  const a=await open(page)
  async function choose(id) {
    await a.click('选择助教模型')
    await page.locator('dialog select option[value="'+id+'"]:enabled').waitFor({state:'attached'})
    await page.getByRole('combobox',{name:'供应商',exact:true}).selectOption(id)
  }
  await choose('other')
  await a.remember.check()
  await a.click('应用')
  await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k))?.active==='other',key)
  const tab=await page.context().newPage()
  try {
    const b=await open(tab)
    await choose('codex')
    await a.click('应用')
    await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k))?.active==='codex',key)
    await Promise.all([tab.getByLabel('回答语言').selectOption('both'),page.getByLabel('教学模式').selectOption('quiz')])
    await page.waitForFunction(k=>{
      const saved=JSON.parse(localStorage.getItem(k))
      return saved.mode==='quiz' && saved.reply==='both'
    },key)
    assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).active,key),'codex')
    assert.match(await tab.locator('.tutor-choice').innerText(),/Example AI/)
    await b.click('选择助教模型')
    assert.ok(await b.remember.isChecked())
    await a.click('选择助教模型')
    await a.remember.uncheck()
    await a.click('应用')
    await tab.locator('.remember-choice input:not(:checked)').waitFor()
    await b.click('应用')
    await tab.getByLabel('教学模式').selectOption('hint')
    await tab.evaluate(k=>navigator.locks.request(k,()=>{}),key)
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null)
  } finally { await tab.close() }
}

export async function checkTutorTurnRecovery(page,url) {
  const asks=[], turns=[]
  let release, failedRead=false
  const session='a'.repeat(32)
  await page.route('**/api/**',async route=>{
    const req=route.request(),u=new URL(req.url())
    if (u.pathname==='/api/journal') return route.fulfill({headers:{'X-Studio-Instance':'test'},json:{revision:0,state:null}})
    if (u.pathname==='/api/tutor') {
      if (failedRead) {
        failedRead=false
        return route.fulfill({status:500,json:'storage'})
      }
      return route.fulfill({json:{...emptyChat,session,turns,sessions:[{session,title:'Test',count:turns.length}]}})
    }
    if (u.pathname==='/api/tutor/cancel') {
      assert.equal(req.postDataJSON().request,asks.at(-1).request)
      if (asks.length===2) return route.abort()
      return route.fulfill({json:{cancelled:false}})
    }
    if (u.pathname==='/api/tutor/ask') {
      const data=req.postDataJSON()
      asks.push(data)
      if (asks.length===4) return route.fulfill({status:409,json:'stale'})
      if (asks.length!==2) turns.push({request:data.request,question:data.question,answer:'saved '+asks.length,mode:data.mode})
      if (asks.length<=2) await new Promise(resolve=>{release=resolve})
      // Connection lost after commit, no done event.
      return route.fulfill({body:'{"type":"start"}\n'})
    }
    return route.abort()
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const editor=page.getByLabel('向助教提问')
  const send=()=>Promise.all([page.waitForRequest('**/api/tutor/ask'),button('发送').click()])
  await page.goto(url)
  await button('AI 助教').click()
  await editor.fill('same question')
  await page.getByRole('button',{name:/上下文预览/}).click()
  await page.getByLabel('作业代码',{exact:true}).check()
  await page.getByLabel('粘贴作业代码').fill('only_once()')
  await send()
  await button('停止').click()
  await page.getByText('saved 1',{exact:true}).waitFor()
  release()
  assert.equal(await editor.inputValue(),'')
  assert.equal(await button('附加代码').count(),0)
  assert.ok(await button('发送').isDisabled())

  await editor.fill('same question')
  await send()
  await button('停止').click()
  await page.getByRole('alert').filter({hasText:'暂未查到本轮记录'}).waitFor()
  release()
  assert.equal(await editor.inputValue(),'same question')
  assert.equal(await page.locator('.exchange').count(),1)
  assert.doesNotMatch(asks[1].context,/only_once/)
  failedRead=true
  await send()
  await button('重新载入').waitFor()
  assert.equal(await editor.inputValue(),'same question')
  assert.ok(await button('发送').isDisabled())
  await button('重新载入').click()
  await page.getByText('saved 3',{exact:true}).waitFor()
  assert.equal(await editor.inputValue(),'')
  assert.equal(await page.locator('.exchange').count(),2)
  await editor.fill('next question')
  await send()
  await page.getByRole('alert').filter({hasText:'会话已经更新'}).waitFor()
  assert.ok(await button('发送').isDisabled())
  await editor.press('Control+Enter')
  await editor.press('Meta+Enter')
  await button('重新载入').click()
  await page.locator('.tutor-editor button:enabled').waitFor()
  assert.equal(await editor.inputValue(),'next question')
  assert.equal(asks.length,4)
}

export async function checkElectiveContext(page,url) {
  const {openExperiment,selectText,button,content,editor,draft}=await materialSession(page,url)
  const selected=content.filter({hasText:'[Selection]'})
  await openExperiment(13)
  await selectText(page.locator('article h2').first())
  await page.locator('.simulation input[type=range]').press('ArrowRight')
  assert.ok((await content.innerText()).includes('[Selection]'))
  await button('阅读语言').click()
  await button('中文').click()
  await selected.waitFor({state:'hidden'})
  assert.equal(await editor.inputValue(),draft)
  for(const id of [12,13]){
    await page.goto('about:blank')
    await openExperiment(id,'assignment')
    const task=await page.locator('article .pair p[lang=en]').first().textContent()
    assert.ok(task.length>5)
    await content.filter({hasText:task}).waitFor()
  }
}
