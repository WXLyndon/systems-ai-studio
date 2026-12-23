import assert from 'node:assert/strict'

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
        return route.fulfill({json:{available:true,sessions:[],turns:[]}})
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
  let restarted=false
  const legacy={request:'a'.repeat(32),mode:'explain',question:'old question',answer:'old private reply'}
  const options=[
    {id:'codex',name:'Codex',models:[{id:'custom',name:'Custom',efforts:['low','high'],defaultEffort:'low'}]},
    {id:'other',name:'Other',models:[{id:'small',name:'Small',efforts:[],defaultEffort:null}]},
  ]
  await page.route('**/api/**',async route=>{
    const req=route.request()
    const path=new URL(req.url()).pathname
    if (path==='/api/journal') return route.fulfill({headers:{'X-Studio-Instance':'isolated'},json:{revision:0,state:null}})
    assert.equal(req.headers()['x-studio-instance'],'isolated')
    if (path==='/api/tutor/providers') {
      probes.push(req.url())
      if (restarted) return route.fulfill({status:409,json:"instance"})
      return route.fulfill({json:options})
    }
    if (path==='/api/tutor') return route.fulfill({json:{session:'b'.repeat(32),available:true,
      sessions:[{session:'b'.repeat(32),title:'old question',count:1}],turns:[legacy]}})
    if (path==='/api/tutor/ask') {
      const data=req.postDataJSON()
      asks.push(data)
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
  assert.ok(probes.at(-1).endsWith('?refresh=1'))
  assert.match(await picker.innerText(),/custom · Low/)
  await input.fill('new question')
  await preview.click()
  await page.getByRole('checkbox',{name:'作业代码'}).check()
  await page.getByLabel('粘贴作业代码').fill('SECRET')
  await picker.click()
  await select('供应商').selectOption('other')
  assert.ok(await select('思考强度').isDisabled())
  await button('应用').click()
  const context=page.locator('.tutor-preview pre')
  assert.doesNotMatch(await context.innerText(),/old private reply|SECRET/)
  await page.getByRole('checkbox',{name:/仅本轮允许/}).check()
  assert.match(await context.innerText(),/old private reply/)
  await send.click()
  await page.getByRole('alert').filter({hasText:'额度'}).waitFor()
  assert.equal(asks.length,1)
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
  await select('模型').selectOption('custom')
  await select('思考强度').selectOption('low')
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
  await input.fill('retain this draft')
  restarted=true
  await picker.click()
  await page.getByRole('alert').filter({hasText:'本机服务已重启'}).waitFor()
  assert.equal(await input.inputValue(),'retain this draft')
  assert.ok(await send.isDisabled())
  assert.ok(await picker.isDisabled())
}
