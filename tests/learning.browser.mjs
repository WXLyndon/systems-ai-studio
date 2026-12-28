import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {lessons} from '../content/cs231n/lessons.ts'
import {notes} from '../content/cs231n/electives.ts'

export async function checkElectiveNotes(page,url) {
  let state,revision=0
  await page.route('**/api/journal',route=>{
    if(route.request().method()==='PUT') {
      state=route.request().postDataJSON().state
      return route.fulfill({json:{revision:++revision}})
    }
    return route.fulfill({headers:{'X-Studio-Instance':'notes-test'},json:{state,revision}})
  })
  for(const [id,language] of [[12,'zh'],[13,'en'],[12,'split'],[13,'stack']]) {
    const lesson=lessons.find(l=>l.id===id)
    state={lesson:id,tab:'concepts',language,entries:{[id]:{note:'my notes',answer:lesson.quiz.correct}}}
    await page.goto(url)
    await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/journal') && r.request().method()==='PUT'),
      page.locator('article .excerpt').click()])
    const note=await page.locator('#notes').inputValue()
    assert.ok(note.startsWith('my notes\n\n> '))
    assert.equal(state.entries[id].note,note)
    assert.equal(state.entries[id].answer,lesson.quiz.correct)
    for(const pair of [lesson.topic,lesson.lead,lesson.example,...notes[id].flatMap(n=>[n.title,n.text])]) {
      assert.equal(note.includes(pair[0]),language!=='zh')
      assert.equal(note.includes(pair[1]),language!=='en')
    }
    for(const math of [lesson.formula,...notes[id].map(n=>n.math).filter(Boolean)])
      assert.ok(note.includes('$$'+math+'$$'))
    await page.locator('.note-mode').click()
    await page.locator('.note-preview blockquote .katex').nth(1).waitFor()
    assert.equal(await page.locator('.note-preview .katex-error').count(),0)
    await page.reload()
    assert.equal(await page.locator('#notes').inputValue(),note)
  }
}

// Restore a mixed journal. Experiments and recall prompts must not write quiz scores.
async function learningSession(page,url,lesson,entries) {
  let state={lesson,tab:'concepts',language:'stack',entries},revision=0
  await page.route('**/api/**',route=>{
    const request=route.request()
    if(new URL(request.url()).pathname!=='/api/journal') return route.abort()
    if(request.method()==='PUT'){
      state=request.postDataJSON().state
      return route.fulfill({json:{revision:++revision}})
    }
    return route.fulfill({headers:{'X-Studio-Instance':'learning-test'},json:{state,revision}})
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const tab=name=>page.locator('.tabs').getByRole('button',{name,exact:true}).click()
  const choose=id=>page.locator('.catalog .outline-item:not(.workshop-link)')
    .filter({has:page.getByText(String(id).padStart(2,'0'),{exact:true})}).click()
  const slider=name=>page.getByRole('slider',{name,exact:true})
  const modes=page.locator('.lab-modes button')
  async function narrow(){
    await page.setViewportSize({width:320,height:740})
    await page.locator('aside.outline').waitFor({state:'hidden'})
    await page.locator('aside.journal').waitFor({state:'hidden'})
    const issues=await page.locator('main .scroll,.lab-modes button,.cnn-tiles>*,.diagnosis,.cnn-readout,.simulation,.sampling-checks button,.broadcast,.curves,.scaling-demo,.study-lab,.study-bars>div')
      .evaluateAll(nodes=>nodes.filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className))
    assert.deepEqual(issues,[])
    await page.setViewportSize({width:1440,height:900})
    await page.locator('aside.outline').waitFor()
  }
  await page.setViewportSize({width:1440,height:900})
  await page.goto(url)
  return {button,tab,choose,slider,modes,narrow,saved:()=>state.entries}
}

export async function checkLecturePath(page,url) {
  const old={note:'keep',l2Answers:{0:1},l2Known:[0]}
  const {button,slider,narrow,saved}=await learningSession(page,url,2,{2:old})
  const next=page.locator('.section-pages .primary')
  const menu=button('本讲目录与选学')
  const savedWhen=predicate=>page.waitForResponse(r=>r.url().endsWith('/api/journal') &&
    r.request().method()==='PUT' && predicate(r.request().postDataJSON().state.entries[2]))
  await page.locator('.path-goal').waitFor()
  for(let i=1;i<=7;i++) {
    assert.equal(await page.locator('.path-tools strong').innerText(),'核心必学 0'+i+' / 07')
    assert.equal(await menu.getAttribute('aria-expanded'),'false')
    const more=page.locator('.path-fold>button')
    assert.equal(await more.getAttribute('aria-expanded'),'false')
    await more.press('Enter')
    await page.locator('.path-fold .l4-block').first().waitFor()
    assert.equal(await page.locator('.katex-error').count(),0)
    if(i===6) {
      const bars=page.locator('.p-bar')
      const probabilities=await bars.allTextContents()
      await button('全部平移 +1000').click()
      assert.deepEqual(await bars.allTextContents(),probabilities)
    }
    if(i===7) {
      const metrics=page.locator('.scores [aria-live=polite]')
      assert.match(await metrics.textContent(),/狗.*1\.4076/)
      for(let k=0;k<5;k++) await slider('飞机 logit').press('ArrowRight')
      assert.match(await metrics.textContent(),/狗.*1\.05/)
    }
    await next.click()
  }
  const recap=page.locator('.path-recap')
  assert.equal(await recap.locator('.path-feedback').count(),0)
  await narrow()
  const questions=recap.locator('.path-fold:not(.path-summary)>button')
  assert.equal(await questions.count(),4)
  await questions.last().press('Enter')
  await recap.locator('.path-feedback button').click()
  await page.locator('.loss-curve').waitFor()
  await next.click()
  await button('展开本讲总结核对').click()
  await button('摘录本讲总结').click()
  await Promise.all([savedWhen(e=>e.read),button('已读完本讲概念').click()])
  assert.ok(saved()[2].note.startsWith('keep\n\n> '))
  assert.deepEqual(saved()[2].l2Answers,old.l2Answers)
  assert.deepEqual(saved()[2].l2Known,old.l2Known)
  assert.equal(saved()[2].l2Section,6)
  await menu.press('Enter')
  const extras=page.locator('.path-option')
  assert.equal(await extras.count(),3)
  await extras.first().click()
  await next.click()
  await Promise.all([savedWhen(e=>e.l2Section===9),next.click()])
  await page.reload()
  await page.locator('.code-cell').first().waitFor()
  assert.equal(await page.locator('.code-cell').count(),3)
  assert.equal(await page.locator('#notes').inputValue(),saved()[2].note)
}

export async function checkLearningLabs(page,url) {
  const entries={
    3:{l3Section:8,l3Known:[0,9],l3Answers:{0:2}},
    5:{l5Section:6,l5Answers:{7:2},note:'input'},
    12:{answer:0,reviewed:true},13:{answer:1,lab:true},
  }
  const {button,tab,choose,slider,modes,narrow,saved}=await learningSession(page,url,3,entries)
  await page.locator('.l3 .l4-section .diagnosis').waitFor()
  await tab('交互实验')
  await modes.nth(4).click()
  const feedback=page.locator('.diagnosis-feedback')
  assert.equal(await feedback.count(),0)
  await slider('步数').press('End')
  assert.match(await page.locator('.diagnosis .trace-label').textContent(),/差值 0.82/)
  await button('高位停滞').click()
  assert.match(await feedback.innerText(),/再对照曲线 · 过拟合/)
  for(const [letter,answer,best] of [['A','过拟合',4],['B','高位停滞',4],['C','同步改善',8],['D','训练不稳',3]]){
    await button('组 '+letter).click()
    assert.equal(await feedback.count(),0)
    assert.equal(await slider('步数').inputValue(),'0')
    await button(answer).click()
    const text=await feedback.innerText()
    assert.ok(text.includes('判断正确 · '+answer) && text.includes('第 '+best+' 步'))
  }
  await narrow()
  await page.locator('.diagnosis .icon[aria-label="重置"]').click()
  assert.equal(await feedback.count(),0)

  await choose(5)
  await tab('核心概念')
  await page.locator('.cnn .l4-section .input-gradient').waitFor()
  const [file]=await Promise.all([page.waitForEvent('download'),button('下载完整 Notebook').click()])
  const {cells}=JSON.parse(await readFile(await file.path(),'utf8'))
  const script=await readFile(new URL('../content/cs231n/l5/convolution.py',import.meta.url),'utf8')
  const sources=script.trim().split(/^# %% /m).slice(1).map(s=>s.split('\n').slice(1).join('\n').trim())
  assert.equal(sources.length,3)
  assert.deepEqual(cells.filter(c=>c.cell_type==='code').map(c=>c.source),sources)
  assert.equal((await page.locator('.code-cell code').textContent()).trim(),sources[0])
  await tab('交互实验')
  await modes.nth(3).click()
  const result=page.locator('.cnn-readout b')
  const paths=page.locator('.input-gradient .cnn-grid:nth-child(2) .lit')
  assert.equal(await result.textContent(),'dX[2, 2] = 0')
  assert.equal(await paths.count(),9)
  await button('dY = j − i').click()
  assert.equal(await result.textContent(),'dX[2, 2] = -6')
  await page.locator('.input-gradient button').first().click()
  assert.equal(await paths.count(),1)
  await button('P = 1').click()
  assert.equal(await paths.count(),4)
  await narrow()
  await button('S = 2').click()
  assert.equal(await paths.count(),1)
  await button('P = 0').click()
  await button('dX [2, 2] = -2').click()
  assert.equal(await paths.count(),4)
  await page.locator('.cnn-demo .icon[aria-label="重置"]').click()
  assert.equal(await result.textContent(),'dX[2, 2] = 0')
  assert.equal(await paths.count(),9)

  await choose(12)
  await tab('核心概念')
  await page.locator('.worked .katex').waitFor()
  assert.match(await page.locator('.reader').innerText(),/线性探测/)
  await tab('交互实验')
  const value=page.locator('.simulation output')
  await button('模拟表征坍塌').click()
  assert.equal(await value.textContent(),'InfoNCE = 1.0986')
  await slider('温度 τ').press('Home')
  assert.equal(await value.textContent(),'InfoNCE = 1.0986')
  await slider('负样本数 K').press('End')
  assert.equal(await value.textContent(),'InfoNCE = 2.3979')
  await slider('夹角（度）').press('End')
  assert.equal(await value.textContent(),'InfoNCE = 22.3026')
  await narrow()
  await button('重置').click()
  assert.equal(await value.textContent(),'InfoNCE = 0.8423')
  await choose(13)
  await tab('交互实验')
  assert.equal(await value.textContent(),'−ln p = 2.3026')
  await slider('第二步条件概率').press('Home')
  assert.equal(await value.textContent(),'−ln p = ∞')
  for(const [i,model] of ['GAN','VAE','自回归'].entries()){
    await button('情境 '+(i+1)).click()
    await button('核对思路').click()
    assert.ok((await page.locator('.simulation .pair').last().innerText()).includes(model+' ·'))
  }
  await narrow()
  await tab('核心概念')
  await page.locator('.worked .katex').waitFor()
  assert.match(await page.locator('.reader').innerText(),/重参数化/)
  await tab('复习')
  await button('展开要点核对').click()
  await choose(12)
  await page.locator('.simulation output').waitFor()
  await tab('复习')
  await button('展开要点核对').waitFor()
  await tab('自测')
  await page.getByText('回答正确',{exact:true}).waitFor()
  await choose(13)
  await button('展开要点核对').waitFor()
  await tab('自测')
  await page.locator('.reader .answers .correct').filter({hasText:'0.2'}).waitFor()
  await page.getByText('已保存到本地',{exact:true}).waitFor()
  assert.deepEqual(saved(),entries)
  await page.reload()
  await page.locator('.reader .answers .correct').filter({hasText:'0.2'}).waitFor()
}

export async function checkCoreLabs(page,url) {
  const entries={
    1:{l1Section:4,l1Answers:{4:1},l1Known:[2],note:'keep'},
    2:{foundationsOpen:true,foundationsSection:7,foundationsAnswers:{7:2},foundationsKnown:[7]},
    4:{l4Section:2,l4Answers:{1:0}},8:{l8Section:8,l8Known:[8]},
  }
  const {button,tab,choose,slider,modes,narrow,saved}=await learningSession(page,url,1,entries)
  const scores=page.locator('.broadcast-grid b')
  await page.locator('.l4-section .broadcast').waitFor()
  const search=page.getByRole('textbox',{name:'搜索课程或知识点'})
  for(const [term,id] of [['广播对齐','01'],['Latest','02'],['梯度裁剪','03'],['SiLU','04'],
    ['GradScaler','06'],['gqa','08'],['Online Softmax','08'],['集合通信','11']]){
    await search.fill(term)
    assert.ok((await page.locator('.catalog .number').allTextContents()).includes(id),term)
  }
  await search.clear()
  assert.deepEqual(await scores.allTextContents(),['245  138','38  206'])
  await tab('交互实验')
  await slider('R').press('Home')
  await button('广播对齐').click()
  assert.deepEqual(await scores.allTextContents(),['245  138','38  206'])
  await button('(2,1)').click()
  assert.deepEqual(await scores.allTextContents(),['245  118','58  206'])
  await button('N=3').click()
  assert.equal(await scores.count(),0)
  assert.match(await page.locator('.broadcast [role=status]').innerText(),/样本轴冲突/)
  await button('(1,2)').click()
  assert.equal(await scores.last().textContent(),'54  122')
  await narrow()
  await button('重置形状').click()
  assert.equal(await button('(2,)').getAttribute('aria-pressed'),'true')
  assert.equal(await scores.count(),2)
  await modes.first().click()
  assert.equal(await slider('R').inputValue(),'0')

  await choose(4)
  await tab('交互实验')
  await button('激活函数').click()
  const metrics=page.locator('.curves .metrics')
  await button('GELU').click()
  assert.match(await metrics.innerText(),/0\.8412/)
  await slider('x').press('Home')
  assert.deepEqual(await metrics.locator('span').allTextContents(),['f(x) = -2.292e-7','f′(x) = -1.546e-6'])
  await narrow()
  await slider('x').fill('-4.3')
  assert.deepEqual(await metrics.locator('span').allTextContents(),['f(x) = -1.547e-5','f′(x) = -0.0001'])
  await slider('x').fill('0')
  assert.deepEqual(await metrics.locator('span').allTextContents(),['f(x) = 0.0000','f′(x) = 0.5000'])
  await slider('x').fill('1')
  await button('SiLU').click()
  assert.match(await metrics.innerText(),/0\.7311/)
  await button('LeakyReLU').click()
  await slider('x').fill('0')
  assert.match(await metrics.innerText(),/不存在/)
  assert.equal(await page.locator('.curves path[stroke="#ffa069"]').count(),0)
  await slider('x').fill('-2')
  assert.match(await metrics.innerText(),/0\.0100/)
  await narrow()

  await choose(8)
  await tab('交互实验')
  const output=page.locator('.study-lab output')
  const fixed=await output.textContent()
  const comparison=page.locator('.scaling-demo code')
  await slider('log₂ dₖ').press('Home')
  const scaled=await comparison.last().textContent()
  await slider('log₂ dₖ').press('End')
  assert.match(await comparison.first().textContent(),/e-13 nat/)
  assert.equal(await comparison.last().textContent(),scaled)
  assert.equal(await output.textContent(),fixed)
  await narrow()
  await button('缓存估算').click()
  const sizes=page.locator('.study-bars code')
  for (const [choice,mib] of [['GQA · 4',12],['GQA · 2',6],['MQA · 1',3]]){
    await button(choice).click()
    assert.deepEqual(await sizes.allTextContents(),['16 MiB',mib+' MiB'])
  }
  await slider('log₂ T').press('End')
  assert.deepEqual(await sizes.allTextContents(),['16384 MiB','96 MiB'])
  await narrow()
  await page.locator('.study-lab').getByRole('button',{name:'重置'}).click()
  assert.deepEqual(await sizes.allTextContents(),['16 MiB','24 MiB'])

  await page.locator('.catalog .workshop-link').filter({hasText:'基础补遗'}).click()
  const validation=page.locator('.foundations .study-lab')
  await slider('耐心值').waitFor()
  for(const [k,best,latest,stopped] of [[1,3,4,true],[2,3,5,true],[3,6,9,true],[5,6,9,false]]){
    await slider('耐心值').fill(String(k))
    assert.match(await validation.innerText(),new RegExp('Best · '+best))
    assert.match(await validation.innerText(),new RegExp('Latest · '+latest))
    assert.ok((await output.textContent()).includes('停止 = '+(stopped?latest:'未触发')))
    assert.equal(await validation.locator('polyline[stroke-dasharray]').count(),Number(latest<9))
  }
  await narrow()
  await page.getByText('已保存到本地',{exact:true}).waitFor()
  assert.deepEqual(saved(),entries)
  await page.reload()
  assert.equal(await slider('耐心值').inputValue(),'2')
  assert.match(await validation.innerText(),/Latest · 5/)
}
