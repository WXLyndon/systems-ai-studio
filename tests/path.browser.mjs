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

export async function checkQuizReturn(page,url) {
  const {button,tab,save,state,checkWidth}=await session(page,url,{
    lesson:2,tab:'quiz',language:'zh',entries:{2:{l2Section:6,note:'keep'}},
    learningPath:{lessons:{2:{recap:true}}}
  })
  await page.setViewportSize({width:320,height:740})
  await page.locator('.reader .answers button').filter({hasText:'3,072 × 10'}).click()
  await checkWidth()
  await button('回看第 4 节').click()
  await page.locator('.path-top').waitFor()
  await checkWidth()
  // The desktop save indicator is hidden in the narrow header.
  await page.setViewportSize({width:1440,height:900})
  await save()
  assert.equal(state().entries[2].l2Section,3)
  assert.equal(state().learningPath.lessons[2].recap,false)
  await tab('自测')
  await button('重答本题').waitFor()
  await button('题目 5').click()
  await page.locator('.reader .answers button').first().click()
  await button('回看第 6 节 · 进阶拓展').click()
  assert.equal(await page.locator('.path-fold button').filter({hasText:'比较温度'}).getAttribute('aria-expanded'),'true')
  await page.getByRole('slider',{name:'温度 T'}).waitFor()
  await page.getByText(/温度 T 是一个正数/).first().waitFor()
  await tab('自测')
  await button('题目 9').click()
  await page.locator('.reader .answers button').first().click()
  await button('选学 · 回看第 9 节').click()
  await page.locator('.path-top').waitFor()
  await save()
  assert.equal(state().entries[2].l2Section,8)
  await tab('自测')
  await button('核心 · 理解检查与复述').click()
  await page.locator('.path-recap').waitFor()
  await save()
  await page.reload()
  await page.locator('.path-recap').waitFor()
  await tab('自测')
  assert.equal(await button('题目 9').getAttribute('aria-current'),'step')
  assert.equal(state().entries[2].note,'keep')
  assert.deepEqual(Object.keys(state().entries[2].l2Answers),['0','4','8'])
  assert.equal(state().entries[2].read,undefined)
}

export async function checkStudyNavigation(page,url) {
  const {button,tab,save,state,checkWidth}=await session(page,url,null)
  await button('我已看完视频，开始巩固').waitFor()
  assert.equal(await page.locator('.progress b').textContent(),'0 / 8')
  assert.equal(await page.locator('.catalog [aria-current] .number').textContent(),'01')
  assert.equal(state(),null)
  await page.setViewportSize({width:320,height:740})
  await checkWidth()
  await button('我已看完视频，开始巩固').press('Enter')
  const menu=button('本讲目录与选学')
  await menu.click()
  await page.locator('.l4-index button').nth(2).click()
  await button('标记本节已读').press('Enter')
  await checkWidth()
  await page.setViewportSize({width:1440,height:900})
  await save()
  assert.deepEqual(state().entries[1],{watched:true,l1Section:2})
  assert.deepEqual(state().learningPath.lessons[1].sections,[2])
  await page.reload()
  await menu.click()
  await page.locator('.l4-index [aria-current=step] svg').waitFor()
  await menu.click()
  await button('本节已读 · 撤销').click()
  await menu.click()
  await page.locator('.l4-index button').last().click()
  for(const name of ['已读完本讲概念','已动手验证','能独立复述'])
    await page.locator('.core-marks').getByRole('button',{name,exact:true}).click()
  await menu.click()
  await page.locator('.l4-index button').nth(2).click()
  await save()
  assert.equal(await page.locator('.daily-link b').first().innerText(),'1/8')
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
  await menu.click()
  await page.locator('.l4-index button:nth-child(3)[aria-current=step]').waitFor()
  await tab('自测')
  await button('题目 3').click()
  await save()
  await page.reload()
  await page.locator('.number-strip [aria-current=step][aria-label="题目 3"]').waitFor()
  assert.equal(state().entries[1].l1Answers,undefined)
  await page.locator('.daily-link').click()
  await button('开始复习').click()
  for(let i=0;i<4;i++){
    const oral=i===2
    await page.getByRole('dialog').getByRole('button',{name:oral?'核对口述':'查看答案'}).click()
    await button(oral?'可以独立解释':'已掌握').click()
  }
  await page.getByRole('dialog').getByRole('button',{name:'下一讲 · L2'}).click()
  await page.locator('.lecture-video').waitFor()
  await save()
  assert.deepEqual([...state().entries[1].l1Known].sort(),[0,1,3])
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
  async function importBackup(data,verify,expected=data) {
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
    assert.deepEqual(state(),expected)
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
  await importBackup(backup,text=>assert.match(text,/续读位置将更改或清除/))
  await button('关闭').click()
  await page.locator('.path-recap').waitFor()
  await button('返回正文').click()
  await button('本节已读 · 撤销').waitFor()
  assert.equal(await page.locator('#notes').inputValue(),'legacy')

  const old={lesson:6,language:'zh',tab:'assignment',entries:{6:{
    torchOpen:true,torchSection:5,torchAnswers:{4:0},torchKnown:[4],note:'keep',
  }},learningPath:{lessons:{6:{torchExtended:false,torchOther:5}}}}
  await save()
  await button('全部笔记与备份').click()
  await button('备份与恢复').click()
  await importBackup(old,text=>assert.match(text,/两个书签都指向选学/),
    {...old,learningPath:{lessons:{6:{torchExtended:true,torchOther:0}}}})
  await button('关闭').click()
  const steps=page.locator('.torch-steps button')
  await steps.nth(6).click()
  await save()
  assert.equal(state().learningPath.lessons[6].torchOther,0)
  await page.reload()
  await page.locator('.torch-steps button:nth-child(7)[aria-current=step]').waitFor()
  await button('基础四步').click()
  await steps.nth(2).click()
  await button('选学 · 完整七步').click()
  await button('L6 作业').click()
  await save()
  assert.equal(state().learningPath.lessons[6].torchOther,2)
  assert.deepEqual(state().entries[6],{...old.entries[6],torchSection:6,torchOpen:false})
}

export async function checkReadingOrder(page,url) {
  for(const language of ['zh','en','split','stack']){
    for(const [lesson,section,topic,folded] of [[2,3,'k&1&3&7',false],[3,9,'J_{10}',true],
      [4,1,'W_1=',true],[4,4,'X=',false]]) {
      const {checkWidth}=await session(page,url,{lesson,language,tab:'concepts',
        entries:{[lesson]:{['l'+lesson+'Section']:section-1}}})
      await page.setViewportSize({width:320,height:760})
      if(folded) await page.locator('.l4-section>.path-fold:not(.path-reflection)>button').click()
      const blocks=page.locator('.l4-section .l4-block')
      const block=blocks.filter({has:page.locator('annotation').filter({hasText:topic})})
      await block.locator(':scope > .formula + .pair').waitFor()
      if(section===4){
        for(const [symbol,en,zh] of [['dW=','Changing W','改变 W'],['dX=','input coordinate','输入坐标'],['db_j=','shared bias','共享偏置']]){
          const row=blocks.filter({has:page.locator('annotation').filter({hasText:symbol})})
          await row.locator(':scope > .pair + .formula').waitFor()
          const text=await row.locator('.pair').innerText()
          if(language!=='zh') assert.ok(text.includes(en))
          if(language!=='en') assert.ok(text.includes(zh))
        }
      }
      await checkWidth()
      await page.unroute('**/api/**')
    }
  }
}

export async function checkLectureBridges(page,url) {
  for(const [lesson,section,steps] of [[3,9,[5]],[4,3,[6,7]],[6,10,[]]]) {
    const entry={['l'+lesson+'Section']:section-1,note:'keep'}
    const {button,tab,save,state,checkWidth}=await session(page,url,{
      lesson,tab:'concepts',language:'zh',entries:{[lesson]:entry},
      learningPath:{lessons:{[lesson]:{recap:lesson===6}}},
    })
    await page.setViewportSize({width:320,height:760})
    async function saveAndReturnToNarrow() {
      // The saved indicator lives in the desktop notes pane.
      await page.setViewportSize({width:1440,height:900})
      await save()
      await page.setViewportSize({width:320,height:760})
      await page.locator('aside.journal').waitFor({state:'hidden'})
    }
    for(const [i,step] of steps.entries()) {
      await page.locator('.foundation-link').nth(i).press('Enter')
      await page.locator('.torch-steps button:nth-child('+step+')[aria-current=step]').waitFor()
      await saveAndReturnToNarrow()
      await page.reload()
      await page.locator('.workshop-back').press('Enter')
      await page.locator('.foundation-link').first().waitFor()
      await saveAndReturnToNarrow()
      assert.equal(state().lesson,lesson)
      assert.deepEqual(state().entries[lesson],entry)
      await checkWidth()
    }
    if(lesson===6) {
      await button('第 6 周 · PyTorch 专项').waitFor()
      await checkWidth()
      await button('第 6 周 · PyTorch 专项').click()
      await page.locator('.torch-steps').waitFor()
      await page.locator('.workshop-back').click()
      await button('CIFAR-10 对照实验').click()
      await page.locator('.cifar').first().waitFor()
      await tab('核心概念')
      await page.locator('.path-recap').waitFor()
      await saveAndReturnToNarrow()
      assert.equal(state().entries[6].note,'keep')
    }
    await page.unroute('**/api/**')
  }
}

export async function checkRecapBookmark(page,url) {
  for(const [id,section] of [[7,2],[8,3]]) {
    const entry={['l'+id+'Section']:section,note:'keep'}
    const initial={lesson:id,language:'zh',tab:'concepts',entries:{[id]:entry},
      learningPath:{lessons:{[id]:{sections:[section]}}}}
    const {button,tab,state,save}=await session(page,url,initial)
    const current=page.locator('.path-tools strong')
    const title=await current.innerText()
    assert.match(title,new RegExp('核心必学 0'+(section+1)))
    for(const from of ['sidebar','outline','experiment']) {
      if(from==='sidebar') await page.locator('.task-name').filter({hasText:'能独立复述'}).press('Enter')
      else {
        if(from==='outline') await button('本讲目录与选学').click()
        else await tab('交互实验')
        await button('理解检查与复述').press('Enter')
      }
      await page.locator('.path-recap').waitFor()
      await save()
      assert.deepEqual(state().entries[id],entry)
      assert.equal(state().learningPath.lessons[id].recap,true)
      if(from==='sidebar') await page.reload()
      await button('返回正文').press('Enter')
      await button('本节已读 · 撤销').waitFor()
      assert.equal(await current.innerText(),title)
      assert.equal(await page.locator('#notes').inputValue(),'keep')
      await save()
      assert.equal(state().learningPath.lessons[id].recap,false)
    }
    const takeaway=await page.locator('.takeaway .pair').innerText()
    await page.locator('.path-reflection button').click()
    const answer=await page.locator('.path-reflection .path-feedback').innerText()
    await button('摘录本节要点').click()
    await save()
    const note=state().entries[id].note
    assert.ok(note.startsWith('keep\n\n> ') && note.includes(takeaway))
    assert.ok(!note.includes(answer))
    assert.doesNotMatch(note,/[?？]/)
    await page.unroute('**/api/**')
  }
}

export async function checkCoreRecallShortcuts(page,url) {
  const {button,tab,state,save}=await session(page,url,{lesson:1,language:'zh',tab:'concepts',entries:{}})
  const task=name=>page.locator('.checklist .task-name').filter({hasText:name})
  const recap=page.locator('.path-recap')
  const check=page.getByRole('checkbox',{name:'能独立复述',exact:true})
  for(const id of [1,2,3,4]){
    if(id===1) await button('本讲目录与选学').click()
    if(id===2){
      await page.locator('.catalog .workshop-link').filter({hasText:'基础补遗'}).click()
      await page.locator('.torch-steps').waitFor()
    }
    if(id===3) await tab('自测')
    if(id===4) await tab('复习')
    await task('能独立复述').press('Enter')
    await recap.waitFor()
    assert.equal(await button('本讲目录与选学').getAttribute('aria-expanded'),'false')
    await save()
    assert.equal(await check.getAttribute('aria-checked'),'false')
    assert.equal(state().tab,'concepts')
    assert.equal(state().lesson,id)
    // An unseen lesson stays at its first section even after a direct recap.
    assert.equal(state().entries[id]?.['l'+id+'Section'],undefined)
    assert.equal(state().learningPath.lessons[id].recap,true)
    assert.equal(state().learningPath.returnTo,undefined)
    if(id===2) assert.equal(state().entries[id].foundationsOpen,false)
    await task('阅读核心概念').press('Enter')
    await page.locator('.l4-section').waitFor()
    assert.match(await page.locator('.path-tools strong').innerText(),/核心必学 01/)
    await page.locator('.path-top:focus').waitFor()
    await tab('交互实验')
    await button('理解检查与复述').press('Enter')
    await recap.waitFor()
    await save()
    if(id<4) await button('下一讲').click()
  }
  await page.reload()
  await recap.waitFor()
  await check.press('Space')
  await save()
  assert.equal(state().entries[4].reviewed,true)
  assert.equal(state().entries[4].read,undefined)
  await tab('复习')
  await button('卡片 5').click()
  await button('查看答案').click()
  await button('再练一次').click()
  await save()
  assert.deepEqual(state().learningPath.lessons[4].revisit,[4])
  const current=state().learningPath.lessons[4].review
  await page.reload()
  await button('全部笔记与备份').click()
  await button('备份与恢复').click()
  const {learningPath,...legacy}=state()
  await page.locator('input[type=file]').setInputFiles({
    name:'old.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacy)),
  })
  await page.locator('.import-review').getByText('将清除再练标记 · 5',{exact:true}).waitFor()
  await button('关闭').click()
  await page.locator('.daily-link').click()
  await button('开始复习').click()
  const dialog=page.getByRole('dialog')
  assert.match(await dialog.locator('.daily-origin').innerText(),/L4 .*卡片 5/)
  await dialog.getByRole('button',{name:'查看答案'}).click()
  await dialog.getByRole('button',{name:'已掌握'}).click()
  await button('关闭复习').click()
  await save()
  assert.deepEqual(state().entries[4].l4Known,[4])
  assert.deepEqual(state().learningPath.lessons[4].revisit,[])
  assert.equal(state().learningPath.lessons[4].review,current)
}

export async function checkKeyboardEndpoints(page,url){
  const {tab,save,state}=await session(page,url,{lesson:6,language:'zh',tab:'assignment',entries:{
    6:{torchOpen:true,torchSection:2},4:{l4Section:1},
  }})
  await page.locator('.workshop').getByRole('button',{name:'下一步',exact:true}).press('Enter')
  await page.locator('.torch-steps button:nth-child(4)[aria-current=step]:focus').waitFor()
  await tab('编程作业')
  await page.locator('.cifar').first().waitFor()
  await save()
  assert.equal(state().entries[6].torchOpen,false)
  assert.equal(state().entries[6].torchSection,3)
  await page.locator('.catalog .outline-item').filter({has:page.getByText('04',{exact:true})}).click()
  const graph=page.locator('.trace-board')
  await graph.getByRole('button',{name:'下一步',exact:true}).press('Enter')
  await graph.getByRole('button',{name:'上一步',exact:true}).press('Enter')
  await graph.locator('button:focus[aria-disabled=true]').waitFor()
}
