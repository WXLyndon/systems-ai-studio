import assert from 'node:assert/strict'

// Run with a fresh Playwright Page against a local build. Intercept every API
// call before navigation so the test cannot access a real journal or tutor.
export async function checkTutorPanel(page, url) {
  const cancelled=[]
  const asks=[]
  await page.route('**/api/**',async route=>{
    const req=route.request()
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
}
