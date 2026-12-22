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
