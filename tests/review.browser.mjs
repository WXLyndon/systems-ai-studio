import assert from 'node:assert/strict'
import {quizOptions} from '../frontend/quizOptions.ts'
import {questions as l1} from '../content/cs231n/l1/practice.ts'
import {questions as l2} from '../content/cs231n/l2/practice.ts'
import {checks as foundations,cards} from '../content/cs231n/l2/workshop.ts'
import {checks as torch} from '../content/cs231n/l6/workshop.ts'
import {checks as capstone} from '../content/cs231n/l11/workshop.ts'

// The mock journal deliberately mixes legacy and chapter grading. Use a fresh page.
export async function checkDailyReview(page,url) {
  const old={0:0,1:2,2:0,3:1,4:0,5:2,6:1,7:2,8:0,9:1}
  let state={lesson:2,tab:'concepts',language:'stack',entries:{
    1:{answer:0,watched:true,read:true,l1Known:[0,1]},
    2:{answer:0,l2Answers:old,read:true,l2Section:2,l2Known:[0,1],foundationsKnown:[0],note:'untouched'},
    6:{torchKnown:[1,2]},11:{capstoneKnown:[0]},12:{watched:true},
  }}
  let writes=0,revision=0,conflict=false
  const unexpected=[]
  await page.route('**/api/**',route=>{
    const req=route.request()
    if(new URL(req.url()).pathname!=='/api/journal') {
      unexpected.push(req.url())
      return route.abort()
    }
    if(req.method()==='PUT') {
      writes++
      if(writes===1) return route.fulfill({status:503})
      if(conflict) return route.fulfill({status:409})
      const data=req.postDataJSON()
      assert.equal(data.revision,revision)
      assert.equal(req.headers()['x-studio-instance'],'review')
      state=data.state
      return route.fulfill({json:{revision:++revision}})
    }
    return route.fulfill({headers:{'X-Studio-Instance':'review'},json:{state,revision}})
  })
  const dialog=page.getByRole('dialog')
  const button=name=>dialog.getByRole('button',{name,exact:true})
  const link=page.locator('.daily-link')
  const saved=()=>dialog.getByText('进度已同步到本地').waitFor()
  const origin=async()=> (await dialog.locator('.daily-origin').innerText()).match(/^L(\d+) · .* · (?:题目|卡片) (\d+)$/).slice(1).map(Number)
  await page.setViewportSize({width:1440,height:900})
  await page.goto(url)
  await link.click()
  assert.deepEqual(await link.locator('b').allTextContents(),['0/8','3/9'])
  assert.deepEqual((await dialog.locator('.daily-overview b').allTextContents()).slice(4),['1 / 8','2 / 4','1 / 5'])
  assert.deepEqual((await dialog.locator('.daily-overview b').allTextContents()).slice(0,4),['0 / 8','1 / 8','0 / 8','0 / 8'])
  assert.deepEqual(await dialog.locator('.daily-mix b').allTextContents(),['1','2','2','1','1','1'])
  await dialog.locator('.daily-browse').click()
  for(let i=0;i<9;i++){
    assert.equal(await dialog.locator('.daily-feedback').count(),0)
    await button('展开参考思路').click()
    await dialog.getByText('继续追问').waitFor()
    if(i<8) await button('下一题').click()
  }
  assert.ok(await button('下一题').isDisabled())
  await button('返回').click()
  await button('开始复习').click()
  assert.equal(writes,0)
  const known={1:[0,1],2:[0,1]}
  async function card(mastered) {
    const [lesson,number]=await origin()
    assert.ok(lesson===1 || lesson===2)
    const i=number-1
    assert.equal(known[lesson].includes(i),!mastered)
    if(mastered) known[lesson].push(i)
    else known[lesson]=known[lesson].filter(x=>x!==i)
    assert.equal(await dialog.locator('.daily-feedback').count(),0)
    await button('查看答案').click()
    await button(mastered?'已掌握':'再练一次').click()
  }
  await card(true)
  await button('重试').click()
  await saved()
  await card(true)
  const beforeOral=writes
  await button('核对口述').click()
  await button('可以独立解释').click()
  assert.equal(writes,beforeOral)
  for(let i=0;i<2;i++){
    const [lesson,number]=await origin()
    assert.equal(number,1)
    const q=(lesson===1?l1:l2)[0]
    const options=dialog.locator('.answers button')
    const order=quizOptions('l'+lesson,0,q.options).choices
    assert.deepEqual(await options.allTextContents(),order.map(c=>c.label+c.text))
    assert.equal(await dialog.locator('.answers .wrong,.answers .correct').count(),0)
    await options.nth(order.findIndex(c=>c.index===2)).click()
    await saved()
    assert.equal(lesson===1?state.entries[1].answer:state.entries[2].l2Answers[0],2)
    await button('重答本题').click()
    assert.equal(await dialog.locator('.answers .wrong,.answers .correct,.daily-feedback').count(),0)
    await options.nth(order.findIndex(c=>c.index===q.correct)).click()
    await button('继续').click()
  }
  await saved()
  const before=writes
  await dialog.getByText(cards[0].front[1],{exact:true}).waitFor()
  await button('查看答案').click()
  await button('能复述').click()
  assert.equal(writes,before)
  await card(false)
  await dialog.getByText('L1 × L2').waitFor()
  await button('展开参考思路').click()
  await button('可以独立解释').click()
  await dialog.getByText('本轮完成').waitFor()
  await saved()
  await dialog.getByText(/改答通过 2/).waitFor()
  assert.equal(state.entries[1].answer,1)
  assert.ok(!('l1Answers' in state.entries[1]))
  assert.equal(state.entries[2].answer,0)
  assert.deepEqual(state.entries[2].l2Answers,{...old,0:1})
  for(const id of [1,2]) {
    assert.deepEqual(state.entries[id]['l'+id+'Known'],known[id])
    assert.ok(!('reviewed' in state.entries[id]))
  }
  assert.equal(state.entries[2].note,'untouched')
  assert.deepEqual(state.entries[2].foundationsKnown,[0])
  assert.deepEqual([state.lesson,state.tab,state.entries[2].l2Section],[2,'concepts',2])
  await button('再来一轮').click()
  assert.equal(await dialog.locator('.daily-overview b').nth(2).innerText(),'2 / 8')
  assert.equal(await dialog.locator('.daily-mix div').filter({hasText:'错题重练'}).locator('b').innerText(),'0')
  await page.keyboard.press('Escape')
  await dialog.waitFor({state:'detached'})
  await page.reload()
  await link.waitFor()
  assert.deepEqual(await link.locator('b').allTextContents(),['0/8','3/9'])
  await page.getByRole('button',{name:'本讲目录与选学',exact:true}).click()
  await page.locator('.l4-index button:nth-child(3)[aria-current=step]').waitFor()
  conflict=true
  await link.click()
  await button('开始复习').click()
  await button('查看答案').click()
  await button('已掌握').click()
  await dialog.getByText(/保存受阻/).waitFor()
  await button('查看答案').click()
  assert.ok(await button('已掌握').isDisabled())
  await button('关闭复习').click()
  await page.getByText('导出当前记录').waitFor()
  assert.deepEqual(unexpected,[])
}

export async function checkWorkshopReview(page,url) {
  const banks={2:['foundations',foundations],6:['torch',torch],11:['capstone',capstone]}
  const entries=Object.fromEntries(Object.entries(banks).map(([id,[key,questions]])=>[id,{
    [key+'Answers']:{0:(questions[0].correct+1)%3,1:questions[1].correct},
    [key+'Known']:[1],[key+'Section']:1,note:'keep',
  }]))
  let state={lesson:6,tab:'assignment',language:'en',entries},revision=0
  await page.route('**/api/**',route=>{
    const request=route.request()
    if(new URL(request.url()).pathname!=='/api/journal') return route.abort()
    if(request.method()==='PUT') {
      state=request.postDataJSON().state
      return route.fulfill({json:{revision:++revision}})
    }
    return route.fulfill({headers:{'X-Studio-Instance':'workshop-review'},json:{state,revision}})
  })
  await page.setViewportSize({width:320,height:700})
  await page.goto(url)
  const button=name=>page.getByRole('button',{name,exact:true})
  const dialog=page.getByRole('dialog')
  async function open(){
    await button('Course outline').click()
    await button('Daily review').click()
    await button('Start review').click()
  }
  await open()
  const seen=new Set()
  for(let i=0;i<4;i++) {
    const origin=await dialog.locator('.daily-origin').innerText()
    assert.equal(await dialog.evaluate(node=>node.scrollWidth>node.clientWidth+1),false)
    if(origin.endsWith('Card 2')) {
      await dialog.getByText(cards[1].front[0],{exact:true}).waitFor()
      await button('Reveal answer').click()
      await button('Revisit').click()
      continue
    }
    const id=origin.match(/^L(\d+) · .* · Question 1$/)[1]
    seen.add(id)
    const [key,questions]=banks[id], q=questions[0]
    await dialog.getByText(q.ask[0],{exact:true}).waitFor()
    const choices=quizOptions(key,0,q.options).choices
    const options=dialog.locator('.answers button')
    assert.deepEqual(await options.allTextContents(),choices.map(c=>c.label+c.text))
    await options.nth(choices.findIndex(c=>c.index===q.correct)).click()
    await dialog.getByText('Progress saved locally').waitFor()
    await button('Continue').click()
    entries[id][key+'Answers'][0]=q.correct
  }
  await dialog.getByText('Round complete').waitFor()
  assert.deepEqual(seen,new Set(Object.keys(banks)))
  assert.equal(revision,3)
  assert.deepEqual(state.entries,entries)
  await page.reload()
  await open()
  await dialog.getByText(cards[1].front[0],{exact:true}).waitFor()
  await button('Reveal answer').click()
  await button('Recalled').click()
  await dialog.getByText('Round complete').waitFor()
  assert.equal(revision,3)

  // No workshop page or grading feedback is visible to supply the batch sizes.
  state={lesson:1,tab:'lecture',language:'split',entries:{6:{torchAnswers:{3:0}}}}
  await page.reload()
  await button('课程目录').click()
  await button('每日复习').click()
  await button('开始复习').click()
  const prompt=dialog.locator('.daily-body .pair')
  assert.match(await prompt.innerText(),/8, 8 and 2/)
  assert.match(await prompt.innerText(),/8、8、2/)
  assert.equal(await dialog.locator('.daily-feedback').count(),0)
  await dialog.locator('.answers button').filter({hasText:'4/3'}).click()
  await dialog.getByText('回答正确').waitFor()
  await dialog.getByText('进度已同步到本地').waitFor()
  assert.deepEqual(state.entries,{6:{torchAnswers:{3:1}}})

  // Display route numbering, but save the original journal indices.
  for(const [index,track,number] of [[6,'基础',4],[7,'基础',5],[4,'工程选学',5]]){
    state={lesson:8,tab:'concepts',language:'zh',entries:{11:{capstoneAnswers:{[index]:0}}}}
    await page.reload()
    await button('课程目录').click()
    await button('每日复习').click()
    await dialog.locator('.daily-overview').getByText(/Tiny Transformer.*基础/).waitFor()
    await button('开始复习').click()
    assert.ok((await dialog.locator('.daily-origin').innerText()).endsWith(track+' · 题目 '+number))
    const q=capstone[index]
    await dialog.getByText(q.ask[1],{exact:true}).waitFor()
    const {choices}=quizOptions('capstone',index,q.options)
    await dialog.locator('.answers button').nth(choices.findIndex(c=>c.index===q.correct)).click()
    await dialog.getByText('进度已同步到本地').waitFor()
    assert.deepEqual(state.entries[11],{capstoneAnswers:{[index]:q.correct}})
  }
}

export async function checkRoundFollowUp(page,url) {
  let state={lesson:1,tab:'lecture',language:'zh',entries:{2:{l2Answers:{0:0},note:'keep'},6:{torchAnswers:{3:0}}},
    learningPath:{lessons:{2:{recap:true},6:{torchExtended:true}}}}
  let revision=0
  await page.route('**/api/journal',route=>{
    if(route.request().method()==='PUT'){
      state=route.request().postDataJSON().state
      return route.fulfill({json:{revision:++revision}})
    }
    return route.fulfill({headers:{'X-Studio-Instance':'round'},json:{state,revision}})
  })
  const dialog=page.getByRole('dialog')
  const button=name=>page.getByRole('button',{name,exact:true})
  await page.setViewportSize({width:320,height:740})
  await page.goto(url)
  await button('课程目录').click()
  await button('每日复习').click()
  await button('开始复习').click()
  for(let i=0;i<2;i++){
    const label=await dialog.locator('.daily-origin').innerText()
    if(label.startsWith('L6')) assert.ok(label.endsWith('基础 · 题目 4'))
    await dialog.locator('.answers button').filter({hasText:label.startsWith('L6')?'4/3':'3,072 × 10'}).click()
    await button('继续').click()
  }
  await dialog.getByText('进度已同步到本地').waitFor()
  assert.equal(state.lesson,1)
  assert.equal(state.entries[6].torchKnown,undefined)
  assert.equal(await dialog.locator('.daily-return button').count(),2)
  assert.equal(await dialog.locator('.daily-body').evaluate(el=>el.scrollWidth>el.clientWidth+1),false)
  await button('只重练薄弱项').click()
  assert.match(await dialog.locator('.daily-origin').innerText(),/^L2/)
  assert.equal(await dialog.locator('.daily-feedback').count(),0)
  await dialog.locator('.answers button').filter({hasText:'10 × 3,072'}).click()
  await button('继续').click()
  assert.equal(await button('只重练薄弱项').count(),0)
  await button('L2 · 第 4 节').click()
  await page.locator('.path-top').waitFor()
  await page.setViewportSize({width:1440,height:900})
  await page.getByText('已保存到本地',{exact:true}).waitFor()
  assert.deepEqual([state.lesson,state.tab,state.entries[2].l2Section,state.learningPath.lessons[2].recap],[2,'concepts',3,false])
  assert.deepEqual(state.entries[2].l2Answers,{0:l2[0].correct})
  assert.equal(state.entries[2].note,'keep')
  assert.equal(state.entries[6].torchAnswers[3],1)
  assert.equal(state.entries[2].reviewed,undefined)
}

export async function checkFoldedReview(page,url) {
  let state={lesson:1,tab:'lecture',language:'zh',entries:{4:{l4Known:[3],note:'keep'}}},revision=0
  await page.route('**/api/journal',route=>{
    if(route.request().method()==='PUT'){
      state=route.request().postDataJSON().state
      return route.fulfill({json:{revision:++revision}})
    }
    return route.fulfill({headers:{'X-Studio-Instance':'folds'},json:{state,revision}})
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const dialog=page.getByRole('dialog')
  await page.setViewportSize({width:320,height:740})
  await page.goto(url)
  for(const label of ['课程目录','每日复习','开始复习']) await button(label).click()
  for(const label of ['已掌握抽查','未掌握卡片']){
    if(label==='未掌握卡片') await button('只重练薄弱项').click()
    await dialog.locator('.daily-pages').getByText(label).waitFor()
    await button('查看答案').click()
    await button('再练一次').click()
    await dialog.getByText('进度已同步到本地').waitFor()
    assert.deepEqual(state.learningPath.lessons[4].revisit,[3])
    assert.ok(!state.entries[4].l4Known?.includes(3))
    await button('L4 · 第 3 节 · 深入理解').waitFor()
    assert.ok(await dialog.locator('.daily-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  }
  await button('L4 · 第 3 节 · 深入理解').click()
  const fold=page.locator('.path-fold button').filter({hasText:'六种激活函数'})
  await fold.waitFor()
  assert.equal(await fold.getAttribute('aria-expanded'),'true')
  await fold.click()
  assert.equal(await fold.getAttribute('aria-expanded'),'false')
  await page.setViewportSize({width:1440,height:900})
  await page.getByText('已保存到本地',{exact:true}).waitFor()
  assert.equal(state.entries[4].l4Section,2)
  assert.equal(state.entries[4].note,'keep')
}

export async function checkEmptyReview(page,url) {
  let writes=0
  await page.route('**/api/**',route=>{
    if(route.request().method()!=='GET') writes++
    return route.fulfill({headers:{'X-Studio-Instance':'empty'},json:{revision:0,
      state:{lesson:1,tab:'review',language:'en',entries:{1:{favorite:true}}}}})
  })
  await page.setViewportSize({width:320,height:568})
  await page.goto(url)
  const button=name=>page.getByRole('button',{name,exact:true})
  await button('Course outline').click()
  await button('Daily review').click()
  await page.getByText(/No core material/).waitFor()
  assert.equal(await button('Start review').count(),0)
  await page.locator('.daily-browse').click()
  await button('Compare approaches').click()
  const overflow=await page.locator('.daily,.daily-body,.daily-actions,.daily-feedback').evaluateAll(
    nodes=>nodes.filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.className))
  assert.deepEqual(overflow,[])
  await page.keyboard.press('Escape')
  await button('Daily review').waitFor()
  assert.equal(writes,0)
}
