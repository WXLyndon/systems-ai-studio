import assert from 'node:assert/strict'

// Always use a fresh page. Only the mock journal can receive study data.
async function session(page,url,initial) {
  let state=initial,revision=0
  await page.route('**/api/**',route=>{
    const request=route.request()
    const path=new URL(request.url()).pathname
    if(path==='/api/journal/preview') return route.fulfill({json:{state:request.postDataJSON(),normalized:false}})
    if(path!=='/api/journal') return route.abort()
    if(request.method()==='PUT'){
      const data=request.postDataJSON()
      assert.equal(data.revision,revision)
      state=data.state
      return route.fulfill({json:{revision:++revision}})
    }
    return route.fulfill({headers:{'X-Studio-Instance':'path-test'},json:{revision,state}})
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const tab=name=>page.locator('.tabs').getByRole('button',{name,exact:true}).click()
  const save=()=>page.getByText('已保存到本地',{exact:true}).waitFor()
  const checkWidth=async()=>{
    const issues=await page.locator('main .scroll,.core-check,.core-marks,.l4-index button,.path-tools,.study-start')
      .evaluateAll(nodes=>nodes.filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className||el.textContent))
    assert.deepEqual(issues,[])
  }
  await page.setViewportSize({width:1440,height:900})
  await page.goto(url)
  return {button,tab,save,state:()=>state,checkWidth}
}

export async function checkStudyNavigation(page,url) {
  const {button,tab,save,state,checkWidth}=await session(page,url,null)
  await button('我已看完视频，开始巩固').waitFor()
  assert.equal(await page.locator('.progress b').textContent(),'0 / 9')
  assert.equal(await page.locator('.catalog [aria-current] .number').textContent(),'01')
  assert.equal(state(),null)
  await page.setViewportSize({width:320,height:740})
  await checkWidth()
  await button('我已看完视频，开始巩固').press('Enter')
  await page.locator('.l4-index button').nth(2).click()
  await button('标记本节已读').press('Enter')
  await checkWidth()
  await page.setViewportSize({width:1440,height:900})
  await save()
  assert.deepEqual(state().entries[1],{watched:true,l1Section:2})
  assert.deepEqual(state().learningPath.lessons[1].sections,[2])
  await page.reload()
  await page.locator('.l4-index [aria-current=step] svg').waitFor()
  await button('本节已读 · 撤销').click()
  for(const name of ['已读完本讲概念','已动手验证','能独立复述'])
    await page.locator('.core-marks').getByRole('button',{name,exact:true}).click()
  await save()
  assert.equal(await page.locator('.daily-link b').first().innerText(),'1/9')
  assert.deepEqual(state().entries[1],{watched:true,l1Section:2,read:true,lab:true,reviewed:true})
  assert.deepEqual(state().learningPath.lessons[1].sections,[])
  await tab('交互实验')
  await page.locator('.study-hint').filter({hasText:'实验已确认'}).waitFor()
  await tab('复习')
  await button('卡片 4').click()
  await button('下一讲 · L2').click()
  await page.locator('.lecture-video').waitFor()
  await save()
  assert.deepEqual([state().lesson,state().tab],[2,'lecture'])
  assert.equal(state().entries[2],undefined)
  await button('上一讲').click()
  await page.locator('.number-strip [aria-current=step][aria-label="卡片 4"]').waitFor()
  await tab('核心概念')
  await page.locator('.l4-index button:nth-child(3)[aria-current=step]').waitFor()
  await tab('自测')
  await button('题目 3').click()
  await save()
  await page.reload()
  await page.locator('.number-strip [aria-current=step][aria-label="题目 3"]').waitFor()
  assert.equal(state().entries[1].l1Answers,undefined)
  await page.locator('.daily-link').click()
  await button('开始复习').click()
  for(let i=0;i<5;i++){
    await page.getByRole('dialog').getByRole('button',{name:'查看答案'}).click()
    await button('已掌握').click()
  }
  await page.getByRole('dialog').getByRole('button',{name:'下一讲 · L2'}).click()
  await page.locator('.lecture-video').waitFor()
  await save()
  assert.equal(state().entries[1].l1Known.length,5)
  assert.equal(state().lesson,2)
}

export async function checkStudyRestore(page,url) {
  const legacy={lesson:2,tab:'concepts',language:'stack',entries:{
    2:{l2Section:6,note:'legacy',answer:1,l2Known:[0],l2Answers:{1:2}},
    6:{torchSection:1,torchKnown:[0],note:'lab'},
  }}
  const {button,save,state,checkWidth}=await session(page,url,legacy)
  await button('标记本节已读').click()
  await page.locator('.section-pages .primary').click()
  await page.locator('.path-recap').waitFor()
  await page.locator('.catalog .workshop-link').filter({hasText:'PyTorch'}).click()
  await page.locator('.torch-steps button').nth(3).click()
  await save()
  assert.deepEqual([state().lesson,state().tab,state().learningPath.returnTo],[6,'assignment',2])
  await page.setViewportSize({width:320,height:740})
  await page.reload()
  await page.locator('.torch-steps button:nth-child(4)[aria-current=step]').waitFor()
  await checkWidth()
  await page.locator('.workshop-back').press('Enter')
  await page.locator('.path-recap').waitFor()
  await checkWidth()
  await page.setViewportSize({width:1440,height:900})
  await save()
  await page.reload()
  await page.locator('.path-recap').waitFor()
  assert.deepEqual(state().entries[2],legacy.entries[2])
  assert.equal(state().entries[6].torchSection,3)
  assert.equal(state().entries[6].torchOpen,false)
  const backup=state()
  await page.locator('.catalog .workshop-link').filter({hasText:'基础补遗'}).click()
  await page.locator('.torch-steps').waitFor()
  await save()
  await button('全部笔记与备份').click()
  await button('备份与恢复').click()
  async function importBackup(data,verify) {
    await page.locator('input[type=file]').setInputFiles({
      name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data)),
    })
    const preview=page.locator('.import-review')
    await preview.waitFor()
    if(verify) await verify(await preview.innerText())
    const [download]=await Promise.all([page.waitForEvent('download'),button('先下载当前备份').click()])
    assert.equal(download.suggestedFilename(),'studio-backup.json')
    await page.locator('.import-confirm input').check()
    await button('确认替换并恢复').click()
    await page.locator('.import-success').waitFor()
    assert.deepEqual(state(),data)
  }
  await importBackup(legacy,text=>{
    assert.match(text,/将清除已读小节 · 7/)
    assert.match(text,/专项返回位置将更改或清除 · L2/)
    assert.match(text,/续读位置将更改或清除/)
  })
  await button('关闭').click()
  await page.locator('.loss-curve').waitFor()
  assert.equal(await page.locator('#notes').inputValue(),'legacy')
  await button('全部笔记与备份').click()
  await button('备份与恢复').click()
  await importBackup(backup)
  await button('关闭').click()
  await page.locator('.path-recap').waitFor()
  await button('返回正文').click()
  await button('本节已读 · 撤销').waitFor()
  assert.equal(await page.locator('#notes').inputValue(),'legacy')
}
