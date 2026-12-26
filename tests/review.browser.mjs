import assert from 'node:assert/strict'
import {quizOptions} from '../frontend/quizOptions.ts'
import {questions as l1} from '../content/cs231n/l1/practice.ts'
import {questions as l2} from '../content/cs231n/l2/practice.ts'

// The mock journal deliberately mixes legacy and chapter grading. Use a fresh page.
export async function checkDailyReview(page,url) {
  const old={0:0,1:2,2:0,3:1,4:0,5:2,6:1,7:2,8:0,9:1}
  let state={lesson:2,tab:'concepts',language:'stack',entries:{
    1:{answer:0,watched:true,l1Known:[0,1]},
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
  assert.deepEqual(await link.locator('b').allTextContents(),['2/54','4/21'])
  assert.deepEqual(await dialog.locator('.daily-mix b').allTextContents(),['3','2','2','1'])
  await dialog.locator('.daily-browse').click()
  for(let i=0;i<6;i++){
    assert.equal(await dialog.locator('.daily-feedback').count(),0)
    await button('展开参考思路').click()
    await dialog.getByText('继续追问').waitFor()
    if(i<5) await button('下一题').click()
  }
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
  await card(true)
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
    await options.nth(order.findIndex(c=>c.index===q.correct)).click()
    await button('继续').click()
  }
  await card(false)
  await card(false)
  await dialog.getByText('L1 × L2').waitFor()
  await button('展开参考思路').click()
  await button('可以独立解释').click()
  await dialog.getByText('本轮完成').waitFor()
  await saved()
  assert.equal(state.entries[1].answer,1)
  assert.ok(!('l1Answers' in state.entries[1]))
  assert.equal(state.entries[2].answer,0)
  assert.deepEqual(state.entries[2].l2Answers,{...old,0:1})
  for(const id of [1,2]) {
    assert.deepEqual(state.entries[id]['l'+id+'Known'],known[id])
    assert.ok(!('reviewed' in state.entries[id]))
  }
  assert.equal(state.entries[2].note,'untouched')
  assert.deepEqual([state.lesson,state.tab,state.entries[2].l2Section],[2,'concepts',2])
  await button('再来一轮').click()
  assert.equal(await dialog.locator('.daily-mix b').nth(1).innerText(),'0')
  await page.keyboard.press('Escape')
  await dialog.waitFor({state:'detached'})
  await page.reload()
  await link.waitFor()
  assert.deepEqual(await link.locator('b').allTextContents(),['4/54','4/21'])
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
