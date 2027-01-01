import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {starter} from '../frontend/starter.ts'
import {checkNotebookSteps} from './notebook.mjs'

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
    if(source.includes('class TinyLM')) {
      const code=book.cells.filter(c=>c.cell_type==='code')
      assert.ok(code.some(c=>c.metadata.jupyter?.source_hidden && c.source.includes('def check_block')))
      const resume=source.includes('# Task:') && source.includes('# TODO:')
      if(resume) assert.equal(file.suggestedFilename(),'CS231n-Tiny-Resume.ipynb')
      if(source.includes('# TODO:') && !resume) for(const cell of code) {
        assert.doesNotMatch(cell.source,/valid_keys\[:, None, None, :\]|u = z \+ block\.attn|u \+ block\.ff/)
      }
    }
    return checkNotebookSteps(book.cells,source)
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
    await button('本讲目录与选学').click()
    const options=page.locator('.path-option')
    const current=options.filter({hasText:String(old).padStart(2,'0')+' ·'})
    assert.equal(await current.getAttribute('aria-current'),'step')
    await button('本讲目录与选学').click()
    const cells=await notebook('下载完整 Notebook',await script('l'+id+'/'+file+'.py'))
    assert.equal(cells.length,5)
    assert.deepEqual((await code.allTextContents()).map(c=>c.trim()),cells)
    await button('本讲目录与选学').click()
    await options.last().click()
    await page.locator('.formula .katex').first().waitFor()
    assert.equal(await code.count(),0)
    await tab('交互实验')
    await modes.nth(3).waitFor()
    if(id===7) {
      await button('嵌入累加').click()
      assert.match(await output.innerText(),/dog → \[4, 1\]/)
      await button('dog · EOS · EOS').click()
      assert.match(await output.innerText(),/EOS → \[3, 4\]/)
      await narrow()
      await button('困惑度').click()
      await button('当前词').click()
      assert.match(await output.innerText(),/PPL = 25.88/)
      const comparison=page.locator('.study-lab .guide').filter({hasText:'错误聚合'})
      assert.match(await comparison.innerText(),/= 36.39$/)
      await narrow()
      await slider('分数差').press('Home')
      assert.match(await output.innerText(),/PPL = 4$/)
      assert.match(await comparison.innerText(),/= 4$/)
    } else {
      await button('交叉注意力').click()
      assert.match(await output.innerText(),/2.4067/)
      await button('遮住区域 2').click()
      const before=await output.innerText()
      await slider('Δ V[2,0]').press('End')
      assert.equal(await output.innerText(),before)
      await narrow()
      await button('正弦位置编码').click()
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
  await steps.nth(2).waitFor()
  // A legacy six-step journal should resume the new basic training task.
  assert.equal(await steps.count(),5)
  assert.match(await steps.nth(3).innerText(),/^4 · 训练/)
  assert.equal(await steps.nth(3).getAttribute('aria-current'),'step')
  await button('工程选学 · 3/3').click()
  assert.equal(await steps.nth(1).getAttribute('aria-current'),'step')
  const tiny=await script('l11/tiny.py')
  const exercise=await notebook('练习版 Notebook',starter(tiny))
  const reference=await notebook('参考版 Notebook',tiny)
  const start=tiny.indexOf('# %% Overfit')
  const resume=await notebook('接着练 · 直跑 1–3，练 4–6',tiny.slice(0,start)+starter(tiny.slice(start)))
  assert.equal(resume.slice(0,3).join('').includes('# TODO:'),false)
  assert.equal(resume.slice(3).join('').match(/# TODO:/g).length,6)
  assert.deepEqual(resume.slice(3),exercise.slice(3))
  assert.equal(await steps.count(),3)
  assert.equal((await code.textContent()).trim(),exercise[4])
  const shares=()=>page.locator('.tiny-weights tbody td:last-child').allTextContents()
  assert.deepEqual(await shares(),['48%','48%','4%'])
  await slider('样本 7 长度').press('Home')
  await slider('样本 8 长度').press('Home')
  assert.deepEqual(await shares(),['50%','50%','0%'])
  await narrow()
  await button('基础 · 3/5').click()
  assert.equal(await steps.nth(3).getAttribute('aria-current'),'step')
  const basic=tiny.split(/^# %% /m).slice(0,4).join('# %% ')+await script('l11/tiny_basic.py')
  assert.equal(await button('接着练 · 直跑 1–3，练 4–6').count(),0)
  const basicExercise=await notebook('练习版 Notebook',starter(basic))
  assert.equal(basicExercise.length,5)
  assert.equal(basicExercise.join('').match(/# TODO:/g).length,7)
  await notebook('参考版 Notebook',basic)
  await steps.nth(2).click()
  assert.equal((await code.textContent()).trim(),basicExercise[2])
  assert.doesNotMatch(basicExercise[2],/check_block|Automatic checks/)
  // The preview is short. Both clipboard paths must still give a runnable step.
  const fullStep=starter(basic).split(/^# %% /m)[3].split('\n').slice(1).join('\n').trim()
  const copy=page.locator('.code-cell button')
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'clipboard',{
      configurable:true,value:{writeText:async text=>{window.copiedStep=text}},
    })
  })
  await copy.click()
  assert.equal(await page.evaluate(()=>window.copiedStep),fullStep)
  assert.equal((await code.textContent()).trim(),basicExercise[2])
  await page.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw new Error('denied')}})
  await copy.click()
  await page.locator('.code-cell [role=alert]').waitFor()
  assert.equal((await code.textContent()).trim(),fullStep)
  await page.evaluate(()=>{delete navigator.clipboard;delete window.copiedStep})
  await steps.last().click()
  assert.match(await code.textContent(),/aeaf.+bebf/)
  assert.doesNotMatch(await code.textContent(),/Automatic checks/)
  await steps.nth(1).click()
  await slider('有效长度').press('Home')
  assert.match(await output.innerText(),/\[1, 0, 0, 0, 0, 0, 0, 0\]/)
  await button('工程选学 · 3/3').click()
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
  await page.locator('.workshop p.score').filter({hasText:'3/3'}).waitFor()
  assert.equal(await steps.last().getAttribute('aria-current'),'step')
  await button('基础 · 3/5').click()
  assert.equal(await steps.nth(1).getAttribute('aria-current'),'step')
  for(const [id,n] of [[7,10],[8,11]]){
    const entry=state.entries[id]
    assert.equal(entry['l'+id+'Section'],n-1)
    assert.equal(entry['l'+id+'Known'].length,n)
    assert.equal(Object.keys(entry['l'+id+'Answers']).length,n)
  }
}

export async function checkTinyBasics(page,url) {
  let state={lesson:8,tab:'concepts',language:'zh',entries:{8:{l8Section:9}},
    learningPath:{lessons:{8:{recap:true}}}}, revision=0
  await page.route('**/api/journal',route=>{
    const req=route.request()
    if(req.method()==='PUT'){
      state=req.postDataJSON().state
      return route.fulfill({json:{revision:++revision}})
    }
    return route.fulfill({headers:{'X-Studio-Instance':'tiny'},json:{state,revision}})
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  await page.goto(url)
  await button('综合实践 · Tiny Transformer').click()
  await button('基础 · 0/5').waitFor()
  assert.equal(await page.locator('.torch-steps button').count(),5)
  const choices=[/a$/,/4$/,/U$/,/拟合了原顺序/,/末行/]
  for(const [i,answer] of choices.entries()){
    if(i) await button('下一步').click()
    assert.match(await page.locator('.torch-steps [aria-current=step]').innerText(),new RegExp('^'+(i+1)))
    await page.locator('.workshop .answers button').filter({hasText:answer}).click()
    await button('我已运行并核对结果').click()
    await button('基础 · '+(i+1)+'/5').waitFor()
  }
  await page.getByText('已保存到本地',{exact:true}).waitFor()
  assert.deepEqual(state.entries[11].capstoneKnown,[0,1,2,6,7])
  assert.ok(!state.entries[11].read)
  await page.reload()
  await button('基础 · 5/5').waitFor()
  await button('工程选学 · 0/3').waitFor()
  await button('已验证 · 撤销').click()
  await button('基础 · 4/5').waitFor()
  await page.locator('.workshop-back').click()
  await page.locator('.path-recap').waitFor()
  await button('综合实践 · Tiny Transformer').click()
  const active=page.locator('.torch-steps [aria-current=step]')
  assert.match(await active.innerText(),/^5 · /)
  await button('工程选学 · 0/3').click()
  await page.locator('.torch-steps button').nth(2).click()
  await page.locator('.workshop-back').click()
  await button('综合实践 · Tiny Transformer').click()
  assert.match(await active.innerText(),/^5 · /)
  await button('工程选学 · 0/3').click()
  assert.match(await active.innerText(),/^6 · /)
  for(const trigger of ['.workshop-switch [aria-pressed=true]','.catalog .workshop-link[aria-current=page]']){
    await page.locator(trigger).click()
    assert.match(await active.innerText(),/^6 · /)
  }
  await button('基础 · 4/5').click()
  assert.match(await active.innerText(),/^5 · /)
}

export async function checkSequencePath(page,url) {
  let state, revision=0
  await page.route('**/api/journal',route=>{
    const req=route.request()
    if(req.method()==='PUT'){
      state=req.postDataJSON().state
      return route.fulfill({json:{revision:++revision}})
    }
    return route.fulfill({headers:{'X-Studio-Instance':'seq-path'},json:{state,revision}})
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const slider=name=>page.getByRole('slider',{name,exact:true})
  const out=()=>page.locator('.study-lab output').innerText()
  const next=page.locator('.section-pages .primary')
  for(const lesson of [7,8]) {
    const key='l'+lesson, known=[0,lesson+1], answers={0:1}
    const entry={note:'keep',[key+'Known']:known,[key+'Answers']:answers}
    state={lesson,tab:'concepts',language:'zh',entries:{[lesson]:entry}}
    await page.setViewportSize({width:320,height:740})
    await page.goto(url)
    for(let i=1;i<=lesson;i++){
      const count=page.locator('.path-tools strong')
      assert.match(await count.innerText(),new RegExp('核心必学 0'+i+' / 0'+lesson))
      assert.equal(await page.locator('.code-cell,.katex-error,.path-fold [aria-expanded=true],.scaling-demo,.kv-heads').count(),0)
      const takeaway=page.locator('.takeaway .pair')
      assert.doesNotMatch(await takeaway.innerText(),/[?？]/)
      const reflection=page.locator('.path-reflection')
      assert.equal(await reflection.locator('.path-feedback').count(),0)
      await reflection.locator('button').press('Enter')
      await reflection.locator('.path-feedback').waitFor()
      const formulas=await page.locator('.formula').count()
      if(formulas) await page.locator('.formula .katex').nth(formulas-1).waitFor()
      const wide=await page.locator('.formula,.path-compare,.path-reflection,.backward-path>div')
        .evaluateAll(async nodes=>{
          await document.fonts.ready
          return nodes.filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.textContent)
        })
      assert.deepEqual(wide,[])
      if(lesson===7){
        if(i===1) {
          await slider('w').fill('0')
          const old=(await out()).split(' → ').at(-1)
          await slider('x₁').press('End')
          assert.equal((await out()).split(' → ').at(-1),old)
        } else if(i===2) {
          await slider('PAD').press('End')
          assert.match(await out(),/4 \/ 7/)
          await button('照抄输入（错误）').click()
          assert.match(await out(),/复制/)
        } else if(i===3) {
          assert.match(await out(),/部分和/)
          const step=page.locator('.backward-step')
          assert.match(await step.innerText(),/h₃ − 1[\s\S]*≈ -0\.1178/)
          await button('3 → 2').press('Enter')
          assert.match(await step.innerText(),/∂L\/∂h₃[\s\S]*≈ -0\.1429/)
          await button('3 → 2 → 1').press('Enter')
          assert.match(await step.innerText(),/∂L\/∂h₂[\s\S]*≈ -0\.07574/)
          assert.match(await out(),/∂L\/∂w.*≈ -0\.336/)
          await slider('w').fill('0')
          assert.match(await out(),/\(0\.06464\) \+ \(0\) \+ \(0\) ≈ 0\.06464/)
          await button('3').click()
          assert.match(await step.innerText(),/h₂ ≈ -0\.09967[\s\S]*w = 0。/)
          await page.locator('.study-lab').getByRole('button',{name:'重置'}).click()
          assert.equal(await slider('w').inputValue(),'0.8')
          assert.match(await out(),/部分和 = -0\.1178/)
        } else if(i===5) {
          await slider('f').press('End')
          await slider('o').press('Home')
          assert.match(await out(),/c₁₀ = 1 · h₁₀ = 0/)
        } else if(i===6) {
          await slider('z').fill('0.5')
          assert.match(await out(),/= 0$/)
        }
      } else {
        if(i===1) {
          await slider('2 的权重 (%)').press('End')
          assert.match(await out(),/= 2$/)
        } else if(i===3) {
          await button('2 · 权重').click()
          const weights=await out()
          assert.match(weights,/0\.6698, 0\.3302/)
          await button('3 · 输出').click()
          await slider('V₁').fill('8')
          assert.match(await out(),/3\.9814/)
          await button('2 · 权重').click()
          assert.equal(await out(),weights)
        } else if(i===4) {
          await button('K0 是 PAD').click()
          assert.match(await out(),/O\[1\] = \[0, 8\]/)
          await button('Q0').click()
          assert.match(await out(),/零向量/)
          await button('双向').click()
          assert.doesNotMatch(await out(),/零向量|NaN/)
        } else if(i===5) {
          await button('两个头').click()
          const red=page.locator('.split-heads .row-matrix').last().locator('div').nth(1)
          assert.deepEqual(await red.locator('span').allTextContents(),['7','8'])
        } else if(i===6) {
          const original=await out()
          await button('cat 在前').click()
          assert.equal(await out(),original)
          await button('加上位置').click()
          const positioned=await out()
          await button('dog 在前').click()
          assert.notEqual(await out(),positioned)
        } else if(i===7) {
          await button('逐词加工').press('Enter')
          assert.match(await page.locator('.block-flow .active').innerText(),/FFN[\s\S]*\+ U/)
        }
      }
      await button('标记本节已读').click()
      if(i===lesson) {
        const saved=page.waitForResponse(r=>r.url().endsWith('/api/journal') && r.request().method()==='PUT' &&
          r.request().postDataJSON().state.learningPath.lessons[lesson]?.recap===true)
        await next.press('Enter')
        assert.ok((await saved).ok())
      } else await next.press('Enter')
    }
    const checks=page.locator('.path-recap .path-check>button')
    assert.equal(await checks.count(),5)
    await checks.nth(1).press('Enter')
    if(lesson===8) assert.match(await page.locator('.path-feedback').innerText(),/3\.98.*6\.02/)
    await button('展开本讲总结核对').click()
    await page.reload()
    await page.locator('.path-recap').waitFor()
    assert.equal(await page.locator('.path-feedback').count(),0)
    assert.deepEqual(state.learningPath.lessons[lesson].sections,Array.from({length:lesson},(_,i)=>i))
    assert.deepEqual(state.entries[lesson],{...entry,[key+'Section']:lesson-1})
    await checks.nth(1).press('Enter')
    const returned=page.waitForResponse(r=>r.url().endsWith('/api/journal') && r.request().method()==='PUT' &&
      r.request().postDataJSON().state.learningPath.lessons[lesson]?.recap===false)
    await page.locator('.path-feedback button').click()
    assert.ok((await returned).ok())
    assert.match(await page.locator('.path-tools strong').innerText(),lesson===7?/02 \/ 07/:/03 \/ 08/)
  }
}
