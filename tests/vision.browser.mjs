import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {starter} from '../frontend/starter.ts'
import {checkNotebookSteps,notebookSource} from './notebook.mjs'

export async function checkConvolutionNotebook(page,url) {
  await page.route('**/api/journal',route=>route.fulfill({headers:{'X-Studio-Instance':'conv'},
    json:{state:{lesson:5,language:'zh',tab:'assignment',entries:{}},revision:0}}))
  await page.goto(url)
  const [file]=await Promise.all([page.waitForEvent('download'),
    page.getByRole('button',{name:'下载完整 Notebook',exact:true}).click()])
  assert.equal(file.suggestedFilename(),'CS231n-L5-Convolution.ipynb')
  const {cells}=JSON.parse(await readFile(await file.path(),'utf8'))
  checkNotebookSteps(cells,await readFile(new URL('../content/cs231n/l5/convolution.py',import.meta.url),'utf8'))
  const notes=cells.filter(cell=>cell.cell_type==='markdown')
  assert.deepEqual(notes.map(cell=>cell.source.match(/\$\$.+?\$\$/g)?.length),[3,2,3])
}

// Use a fresh local Playwright page. All writes go to this in-memory pre-expansion record.
export async function checkVisionWorkshop(page,url) {
  let revision=0
  let state={lesson:6,tab:'concepts',language:'stack',entries:{6:{
    l6Section:7,l6Answers:{0:2,1:0,2:1,3:2,4:0,5:2,6:1,7:0},l6Known:[0,1,2,3,4,5,6,7],
    torchSection:4,torchAnswers:{0:1,1:0,2:2,3:1,4:0},torchKnown:[0,1,2,3,4],
  }}}
  await page.route('**/api/**',route=>{
    const req=route.request()
    if(new URL(req.url()).pathname!=='/api/journal') return route.abort()
    if(req.method()==='PUT') {
      state=req.postDataJSON().state
      return route.fulfill({json:{revision:++revision}})
    }
    return route.fulfill({headers:{'X-Studio-Instance':'test'},json:{state,revision}})
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const tab=name=>page.locator('.tabs').getByRole('button',{name,exact:true}).click()
  const code=page.locator('.cnn .code-cell code')
  async function narrow() {
    await page.setViewportSize({width:320,height:740})
    await page.locator('aside.outline').waitFor({state:'hidden'})
    await page.locator('aside.journal').waitFor({state:'hidden'})
    const overflow=await page.locator('main .scroll,.lab-modes button,.cnn-tiles>*,.dropout-values td,.torch-steps button,.error-tables td,.error-tables th,.error-analysis .code-controls button')
      .evaluateAll(nodes=>nodes.filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className))
    assert.deepEqual(overflow,[])
    await page.setViewportSize({width:1440,height:900})
    await page.locator('aside.outline').waitFor()
  }
  const python=file=>readFile(new URL('../content/cs231n/l6/'+file,import.meta.url),'utf8')
  async function notebook(label,name,source) {
    const [file]=await Promise.all([page.waitForEvent('download'),button(label).click()])
    assert.equal(file.suggestedFilename(),name)
    const {cells}=JSON.parse(await readFile(await file.path(),'utf8'))
    return checkNotebookSteps(cells,source)
  }
  await page.setViewportSize({width:1440,height:900})
  await page.goto(url)
  const menu=button('本讲目录与选学')
  const section=n=>page.locator('.cnn .l4-index button,.cnn .path-option').filter({hasText:new RegExp('(?:^|\\D)'+String(n).padStart(2,'0')+'\\D')})
  const more=page.locator('.l4-section>.path-fold>button')
  await menu.click()
  assert.equal(await section(8).getAttribute('aria-current'),'step')
  await menu.click()
  assert.equal(await code.count(),0)
  await more.click()
  const arch=await notebook('下载完整 Notebook','CS231n-L6-Architecture.ipynb',await python('architecture.py'))
  assert.equal(arch.length,5)
  for(const [i,index] of [2,6,7,8,9].entries()) {
    await menu.click()
    await section(index+1).click()
    if(await more.count()) await more.click()
    assert.equal((await code.textContent()).trim(),arch[i])
  }
  await tab('交互实验')
  const modes=page.locator('.cnn .lab-modes button')
  assert.equal(await modes.first().innerText(),'BN / LN')
  assert.equal(await modes.first().getAttribute('aria-pressed'),'true')
  await modes.filter({hasText:'归一化反传'}).click()
  const dx=page.locator('.cnn-grid').last().locator('.cnn-tiles span')
  assert.deepEqual(await dx.allTextContents(),['0.134','-0.179','0','0','-0.045','0.089','0','0'])
  await button('LN').click()
  await page.locator('.cnn-tiles button').last().click()
  assert.deepEqual((await dx.allTextContents()).map(Number).map(Boolean),[false,false,false,false,true,true,true,true])
  await page.getByRole('slider').press('Home')
  assert.equal((await dx.allTextContents()).at(-1),'-0.299')
  await narrow()
  await modes.filter({hasText:'随机失活'}).click()
  const values=()=>page.locator('.dropout-values tr').last().locator('td').allTextContents()
  assert.deepEqual(await values(),['2','0','4','0'])
  await narrow()
  await button('eval').click()
  assert.ok(await button('重新采样').isDisabled())
  assert.deepEqual(await values(),['1','-1','2','-2'])
  await button('train').click()
  await page.getByRole('slider').press('End')
  assert.deepEqual(await values(),['0','0','0','0'])
  await button('重新采样').click()
  await page.getByRole('slider').press('Home')
  assert.deepEqual(await values(),['1','-1','2','-2'])

  await tab('编程作业')
  const report=page.locator('.error-analysis')
  const matrix=report.locator('table').first()
  const mistakes=matrix.locator('tbody tr').first().locator('td').nth(1)
  assert.equal(await report.locator('table').last().isVisible(),false)
  await report.locator('summary').click()
  await report.getByText('Accuracy 72.7% · Macro-F1 71.1%').waitFor()
  assert.equal(await mistakes.textContent(),'2')
  await button('按行').click()
  assert.equal(await mistakes.textContent(),'20.0%')
  await button('按列').click()
  assert.equal(await mistakes.textContent(),'25.0%')
  assert.deepEqual(await report.locator('table').last().locator('tbody tr').first().locator('td').allTextContents(),
    ['88.9%','80.0%','84.2%'])
  const [analysis]=await notebook('下载错例分析 Notebook','CS231n-CIFAR10-Errors.ipynb',await python('errors.py'))
  await button('展开 NumPy').click()
  assert.equal((await code.textContent()).trim(),analysis)
  await narrow()
  await button('收起 NumPy').click()
  assert.equal(await code.count(),0)
  assert.deepEqual([state.entries[6].l6Section,state.entries[6].torchSection],[9,4])

  await tab('自测')
  await page.getByText('8 / 10 答对').waitFor()
  const answer=text=>page.locator('.cnn .answers button').filter({hasText:text}).click()
  await answer('Same feature across samples')
  await button('下一道待练题').click()
  await answer('4')
  await page.getByText('10 / 10 · 已通过').waitFor()
  await tab('复习')
  for(const i of [9,10]) {
    assert.equal(await button('卡片 '+i).getAttribute('aria-current'),'step')
    await button('查看答案').click()
    await button('已掌握').click()
  }

  await page.locator('.catalog .workshop-link').filter({hasText:'PyTorch'}).click()
  await page.locator('.torch-steps .score').filter({hasText:'5 / 7'}).waitFor()
  const source=await python('workshop.py')
  const exercise=await notebook('练习版 Notebook','CS231n-PyTorch-Exercise.ipynb',starter(source))
  const solved=await notebook('参考版 Notebook','CS231n-PyTorch-Workshop.ipynb',source)
  const restore=source.indexOf('# %% Restore and compare')
  const resume=await notebook('接着练 · 直跑 1–4，练 5–7','CS231n-PyTorch-Resume.ipynb',
    source.slice(0,restore)+starter(source.slice(restore)))
  assert.deepEqual(resume.slice(4),exercise.slice(4))
  assert.equal(resume.slice(0,4).join('').includes('# TODO:'),false)
  assert.doesNotMatch(exercise[0],/def check_splits|assert /)
  assert.doesNotMatch(exercise.slice(4).join(''),/def check_snapshot|def train_epoch|\.load_state_dict\(.*optimizer|rates\[|p\.ndim|nn\.Sequential/)
  assert.equal(exercise.length,7)
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copiedStep=text}}})
  })
  const fullSteps=starter(source).split(/^# %% /m).slice(1).map(part=>part.split('\n').slice(1).join('\n').trim())
  for(const [i,cell] of exercise.entries()) {
    await page.locator('.torch-steps button').nth(i).click()
    assert.equal((await code.textContent()).trim(),cell)
    await page.locator('.code-cell button').click()
    assert.equal(await page.evaluate(()=>window.copiedStep),fullSteps[i])
    await button('参考实现').click()
    assert.equal((await code.textContent()).trim(),solved[i])
    if(i>=5) {
      const confirm=button('我已运行并核对结果')
      assert.ok(await confirm.isDisabled())
      await answer(i===5?'2 / 4':'Optimizer parameter IDs')
      await confirm.click()
    }
  }
  const finished=page.locator('.workshop p.score').filter({hasText:'7/7 ·'})
  await finished.waitFor()
  await narrow()
  await page.getByText('已保存到本地',{exact:true}).waitFor()
  await page.reload()
  await finished.waitFor()
  const record=state.entries[6]
  assert.deepEqual([record.l6Section,record.l6Known.length,record.torchSection,record.torchKnown.length],[9,10,6,7])
  assert.deepEqual([record.l6Answers[8],record.l6Answers[9],record.torchAnswers[5],record.torchAnswers[6]],[1,2,0,1])
}

export async function checkFirstTrainingRun(page,url) {
  let revision=0
  let state={lesson:6,tab:'assignment',language:'zh',entries:{6:{
    torchOpen:true,torchSection:6,torchKnown:[6],torchAnswers:{6:1},note:'保留原笔记',
  }}}
  await page.route('**/api/journal',route=>{
    const req=route.request()
    if(req.method()==='PUT') {
      state=req.postDataJSON().state
      return route.fulfill({json:{revision:++revision}})
    }
    return route.fulfill({headers:{'X-Studio-Instance':'first-run'},json:{state,revision}})
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const score=text=>page.locator('.torch-steps .score').filter({hasText:text}).waitFor()
  async function notebook(label,name) {
    const [file]=await Promise.all([page.waitForEvent('download'),button(label).click()])
    assert.equal(file.suggestedFilename(),'CS231n-'+name+'.ipynb')
    const {cells}=JSON.parse(await readFile(await file.path(),'utf8'))
    const code=cells.filter(c=>c.cell_type==='code')
    assert.ok(cells.every(c=>c.source.trim()))
    assert.equal(cells.filter(c=>c.cell_type==='markdown').length,name.startsWith('PyTorch')?4:7)
    assert.ok(code.some(c=>c.metadata.jupyter?.source_hidden && c.source.startsWith('#@title Automatic checks')))
    if(name.startsWith('CIFAR')) {
      const instructions=cells.filter(c=>c.cell_type==='markdown').map(c=>c.source).join('\n')
      assert.equal(instructions.includes('TODO'),name==='CIFAR10-Practice')
      assert.match(instructions,/排除/)
      assert.ok(code.some(c=>c.source.includes('chart(1)')))
      assert.ok(code.at(-1).source.includes('test_path = None'))
    }
    return code.map(notebookSource).join('\n')
  }
  await page.goto(url)
  await score('1 / 7')
  await button('基础四步').click()
  await score('0 / 4')
  const first=await notebook('先跑示例 Notebook','PyTorch-First-Run')
  const practice=await notebook('练习版 Notebook','PyTorch-Practice')
  assert.match(first,/saved.load_state_dict/)
  assert.equal(practice.match(/# TODO:/g).length,5)
  assert.doesNotMatch(practice,/opt\.step\(\)/)
  const answers=['(2,1,8,8)','logits + int64 labels','step()','4/3']
  for(const [i,text] of answers.entries()) {
    const lines=page.locator('.torch-trace button')
    await lines.first().waitFor()
    for(const line of await lines.all()) {
      await line.click()
      assert.equal(await line.getAttribute('aria-pressed'),'true')
      assert.ok(first.includes(await line.locator('code').innerText()))
    }
    await button('自己写 · TODO').click()
    const code=page.locator('.cnn .code-cell code')
    assert.ok(practice.includes((await code.textContent()).trim()))
    await button('完整代码').click()
    assert.ok(first.includes((await code.textContent()).trim()))
    const confirm=button('我已运行并核对结果')
    if(i===2) {
      await page.locator('.cnn .answers button').filter({hasText:'backward()'}).click()
      await page.locator('.explanation').filter({hasText:'再试一次'}).waitFor()
      assert.ok(await confirm.isDisabled())
    }
    await page.locator('.cnn .answers button').filter({hasText:text}).click()
    await confirm.click()
    if(i<3) await button('下一步').click()
  }
  await score('4 / 4')
  await button('已验证 · 撤销').click()
  assert.equal(await button('进入 CIFAR-10 对照实验 →').count(),0)
  await button('我已运行并核对结果').click()
  await button('选学 · 完整七步').click()
  await score('5 / 7')
  assert.match(await page.locator('.torch-steps button[aria-current]').innerText(),/排障/)
  await button('基础四步').click()
  assert.match(await page.locator('.torch-steps button[aria-current]').innerText(),/验证/)
  await score('4 / 4')
  await page.getByText('已保存到本地',{exact:true}).waitFor()
  await page.reload()
  await button('选学 · 完整七步').click()
  assert.match(await page.locator('.torch-steps button[aria-current]').innerText(),/排障/)
  await page.locator('.torch-steps button').nth(1).click()
  await page.getByText('已保存到本地',{exact:true}).waitFor()
  await page.reload()
  await score('5 / 7')
  assert.match(await page.locator('.torch-steps button[aria-current]').innerText(),/模型/)
  await button('基础四步').click()
  await button('进入 CIFAR-10 对照实验 →').click()
  await button('从条纹改到 RGB 十分类 · 10–15 分钟').click()
  await button('核对修改').click()
  await page.locator('.cifar').filter({hasText:'torch.randn(8,3,32,32)'}).waitFor()
  await page.locator('.cifar').filter({hasText:'net.train()'}).filter({hasText:'AdaptiveAvgPool2d(4)'}).waitFor()
  const reference=await notebook('下载对照参考版','CIFAR10-Comparison')
  await page.getByText(/官方 A2 Q4 可另选做/).first().waitFor()
  const independent=await notebook('下载独立练习','CIFAR10-Practice')
  assert.match(reference,/fit\("B", flip=True\)/)
  assert.equal(independent.match(/# TODO:/g).length,3)
  for(const code of [reference,independent]) {
    assert.match(code,/def error_analysis/)
    assert.match(code,/val_ids\[i\]/)
    assert.doesNotMatch(code,/Toy example only/)
  }
  await page.setViewportSize({width:320,height:740})
  await page.locator('.cifar-epochs button').filter({hasText:'第 4 轮'}).click()
  const feedback=page.locator('.cifar-check [role=status]')
  assert.match(await feedback.innerText(),/训练损失/)
  await page.locator('.cifar-epochs button').filter({hasText:'第 2 轮'}).click()
  assert.match(await feedback.innerText(),/过拟合/)
  await button('难分的错例').click()
  assert.match(await page.locator('.error-analysis').innerText(),/鸟 32%/)
  assert.deepEqual(await page.locator('main .scroll,.cifar-epochs button,.cifar button.secondary').evaluateAll(
    els=>els.filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className)),[])
  await page.setViewportSize({width:1440,height:900})
  await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/journal') && r.request().method()==='PUT'),
    button('把实验记录模板加入笔记').click()])
  const record=state.entries[6]
  assert.match(record.note,/^保留原笔记[\s\S]*独立训练验收[\s\S]*是否过拟合/)
  assert.deepEqual(record.torchKnown.slice().sort(),[0,1,2,3,6])
  assert.equal(record.torchAnswers[6],1)
  assert.ok(!record.practice && !record.torchOpen)
  await button('从 PyTorch 第一步开始').click()
  await score('4 / 4')
  assert.equal(await page.locator('.torch-steps button').first().getAttribute('aria-current'),'step')
}
