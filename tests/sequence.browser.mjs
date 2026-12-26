import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {starter} from '../frontend/starter.ts'

// Run against a local build with a fresh Playwright page. Keep the old scores in memory.
export async function checkSequenceLabs(page,url) {
  let revision=0
  let state={lesson:7,tab:'concepts',language:'stack',entries:{
    7:{l7Section:7,l7Answers:{0:0,1:1,2:2,3:1,4:0,5:2,6:1,7:0},l7Known:[0,1,2,3,4,5,6,7]},
    8:{l8Section:9,l8Answers:{0:1,1:0,2:2,3:1,4:0,5:2,6:1,7:0,8:2,9:1},l8Known:[0,1,2,3,4,5,6,7,8,9]},
    11:{capstoneSection:4,capstoneKnown:[0,1,2,3,4,5]},
  }}
  await page.route('**/api/**',route=>{
    const req=route.request()
    if(new URL(req.url()).pathname!=='/api/journal') return route.abort()
    if(req.method()==='PUT'){
      state=req.postDataJSON().state
      return route.fulfill({json:{revision:++revision}})
    }
    return route.fulfill({headers:{'X-Studio-Instance':'test'},json:{state,revision}})
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const tab=name=>page.locator('.tabs').getByRole('button',{name,exact:true}).click()
  const code=page.locator('.code-cell code')
  const output=page.locator('.study-lab output')
  const slider=name=>page.getByRole('slider',{name,exact:true})
  const modes=page.locator('.lab-modes button')
  const script=file=>readFile(new URL('../content/cs231n/'+file,import.meta.url),'utf8')
  async function notebook(label,source) {
    const [file]=await Promise.all([page.waitForEvent('download'),button(label).click()])
    const book=JSON.parse(await readFile(await file.path(),'utf8'))
    const cells=source.trim().split(/^# %% /m).slice(1).map(s=>s.split('\n').slice(1).join('\n').trim())
    assert.deepEqual(book.cells.filter(c=>c.cell_type==='code').map(c=>c.source),cells)
    return cells
  }
  async function narrow() {
    await page.setViewportSize({width:320,height:740})
    await page.locator('aside.outline').waitFor({state:'hidden'})
    await page.locator('aside.journal').waitFor({state:'hidden'})
    const overflow=await page.locator('main .scroll,.lab-modes button,.study-cells>div,.study-lab output,.tiny-weights td')
      .evaluateAll(nodes=>nodes.filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className))
    assert.deepEqual(overflow,[])
    await page.setViewportSize({width:1440,height:900})
    await page.locator('aside.outline').waitFor()
  }
  await page.setViewportSize({width:1440,height:900})
  await page.goto(url)
  for(const [id,old,total,file,answers] of [[7,8,10,'sequence',['[4, 1]','4']],[8,10,11,'attention',['Unchanged']]]) {
    if(id===8) {
      await page.locator('.catalog .outline-item').filter({has:page.getByText('08',{exact:true})}).click()
      await tab('核心概念')
    }
    const sections=page.locator('.l4-index button')
    await sections.nth(old-1).waitFor()
    assert.equal(await sections.nth(old-1).getAttribute('aria-current'),'step')
    const cells=await notebook('下载完整 Notebook',await script('l'+id+'/'+file+'.py'))
    assert.equal(cells.length,5)
    assert.deepEqual((await code.allTextContents()).map(c=>c.trim()),cells)
    await sections.last().click()
    await page.locator('.formula .katex').first().waitFor()
    assert.equal(await code.count(),0)
    await tab('交互实验')
    await modes.nth(3).waitFor()
    if(id===7) {
      await modes.nth(3).click()
      assert.match(await output.innerText(),/dog → \[4, 1\]/)
      await button('dog · EOS · EOS').click()
      assert.match(await output.innerText(),/EOS → \[3, 4\]/)
      await narrow()
      await modes.nth(4).click()
      await button('当前词').click()
      assert.match(await output.innerText(),/PPL = 25.88/)
      const comparison=page.locator('.study-lab .guide').filter({hasText:'错误聚合'})
      assert.match(await comparison.innerText(),/= 36.39$/)
      await narrow()
      await slider('分数差').press('Home')
      assert.match(await output.innerText(),/PPL = 4$/)
      assert.match(await comparison.innerText(),/= 4$/)
    } else {
      await modes.nth(4).click()
      assert.match(await output.innerText(),/2.4067/)
      await button('遮住区域 2').click()
      const before=await output.innerText()
      await slider('Δ V[2,0]').press('End')
      assert.equal(await output.innerText(),before)
      await narrow()
      await modes.nth(5).click()
      const dot=async()=>(await output.innerText()).split(' = ').at(-1)
      const initial=await dot()
      await slider('t').press('End')
      assert.equal(await dot(),initial)
      await slider('Δ').press('Home')
      assert.equal(await dot(),'2')
    }
    await narrow()
    await tab('自测')
    await page.getByText(old+' / '+total+' 答对').waitFor()
    for(const [i,answer] of answers.entries()){
      if(i) await button('下一道待练题').click()
      await page.locator('.l4-question .answers button').filter({hasText:answer}).click()
    }
    await page.getByText(total+' / '+total+' · 已通过').waitFor()
    await tab('复习')
    for(let i=old+1;i<=total;i++){
      assert.equal(await button('卡片 '+i).getAttribute('aria-current'),'step')
      await button('查看答案').click()
      await button('已掌握').click()
    }
  }

  await page.locator('.catalog .workshop-link').filter({hasText:'Tiny Transformer'}).click()
  const steps=page.locator('.torch-steps button')
  await steps.nth(4).waitFor()
  const tiny=await script('l11/tiny.py')
  const exercise=await notebook('练习版 Notebook',starter(tiny))
  const reference=await notebook('参考版 Notebook',tiny)
  assert.equal(await steps.count(),6)
  assert.equal((await code.textContent()).trim(),exercise[4])
  const shares=()=>page.locator('.tiny-weights tbody td:last-child').allTextContents()
  assert.deepEqual(await shares(),['48%','48%','4%'])
  await slider('样本 7 长度').press('Home')
  await slider('样本 8 长度').press('Home')
  assert.deepEqual(await shares(),['50%','50%','0%'])
  await narrow()
  await steps.nth(1).click()
  await slider('有效长度').press('Home')
  assert.match(await output.innerText(),/\[1, 0, 0, 0, 0, 0, 0, 0\]/)
  await steps.last().click()
  await button('参考实现').click()
  assert.equal((await code.textContent()).trim(),reference[5])
  assert.match(await output.last().innerText(),/acbe/)
  await button('Top-k').click()
  await slider('k').press('Home')
  assert.match(await output.last().innerText(),/候选词 = a ·/)
  await narrow()
  await button('重置').click()
  assert.match(await output.last().innerText(),/acbe/)
  await page.getByText('已保存到本地',{exact:true}).waitFor()
  await page.reload()
  await page.locator('.workshop p.score').filter({hasText:'6/6'}).waitFor()
  for(const [id,n] of [[7,10],[8,11]]){
    const entry=state.entries[id]
    assert.equal(entry['l'+id+'Section'],n-1)
    assert.equal(entry['l'+id+'Known'].length,n)
    assert.equal(Object.keys(entry['l'+id+'Answers']).length,n)
  }
}
