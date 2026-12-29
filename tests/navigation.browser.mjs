import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'
import {lessons} from '../content/cs231n/lessons.ts'

export async function checkCodeReading(page,url) {
  let state,revision=0
  await page.route('**/api/journal',route=>{
    if(route.request().method()==='PUT') {
      state=route.request().postDataJSON().state
      return route.fulfill({json:{revision:++revision}})
    }
    return route.fulfill({headers:{'X-Studio-Instance':'reading'},json:{state,revision}})
  })
  for(const [id,section,targets] of [[7,8,[[4,9],[5,10]]],[8,10,[[5,11]]],[11,10,[[4,11],[5,12]]]]) {
    const key='l'+id,language=id===8?'en':'stack'
    const entry={[key+'Section']:section-1,[key+'Answers']:{0:1},[key+'Known']:[0]}
    state={lesson:id,language,tab:'concepts',entries:{[id]:entry}}
    await page.setViewportSize({width:id===7?320:1440,height:760})
    await page.goto(url)
    const links=page.locator('.l4-block .cell-reading')
    const jump=async (button,keyboard)=>Promise.all([
      page.waitForResponse(r=>r.url().endsWith('/api/journal') && r.request().method()==='PUT'),
      keyboard?button.press('Enter'):button.click(),
    ])
    for(const [cell,target] of targets) {
      const link=page.locator('.l4-block').nth(cell-1).locator('.cell-reading')
      await link.waitFor()
      assert.equal(await links.count(),targets.length)
      assert.ok((await link.innerText()).includes(String(target).padStart(2,'0')))
      assert.ok(await link.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      for(const keyboard of [false,true]) {
        await jump(link,keyboard)
        assert.equal(state.entries[id][key+'Section'],target-1)
        const heading=page.locator('.l4-section > h2')
        assert.ok(await heading.evaluate(el=>{
          const rect=el.getBoundingClientRect(), pane=el.closest('.scroll').getBoundingClientRect()
          return document.activeElement===el && rect.top>=pane.top-1 && rect.bottom<=pane.bottom+1
        }),'L'+id+' section '+target+' should focus the visible heading')
        await page.keyboard.press('Tab')
        assert.ok(await page.locator('.l4-section').evaluate(el=>el.contains(document.activeElement)))
        await jump(page.locator('.takeaway .cell-reading'),keyboard)
        assert.deepEqual(state.entries[id],entry)
        assert.equal(await link.evaluate(el=>document.activeElement===el && el.getBoundingClientRect().top<innerHeight),true)
        assert.equal(await page.locator('.code-cell').count(),5)
      }
    }
  }
}

// Extend only this Vite instance's in-memory modules, before loading each lesson.
export async function expandedNavigation() {
  const vite=await createServer({configFile:false,envDir:false,server:{middlewareMode:true,ws:false,watch:null},
    optimizeDeps:{noDiscovery:true}})
  const fixtures=[]
  try {
    const {chapterFor}=await vite.ssrLoadModule('/frontend/chapters.ts')
    for (const [id,page,total,wide,compact] of [
      [5,'cnn/VisionChapter',8,4,4],[6,'cnn/VisionChapter',10,5,5],[8,'l8/Attention',11,6,4],[11,'l11/Distributed',12,6,4],
    ]) {
      const {sections}=await vite.ssrLoadModule('/content/cs231n/l'+id+'/sections.ts')
      const {questions,cards}=chapterFor(id)
      for (const list of [sections,questions,cards]) {
        while (list.length<total) list.push(list[0])
      }
      const {default:Page}=await vite.ssrLoadModule('/frontend/'+page+'.tsx')
      const lesson=lessons.find(l=>l.id===id)
      for (const tab of ['concepts','quiz','review']) {
        const html=renderToStaticMarkup(createElement(Page,{lesson,tab,language:'en',entry:{},progress:{}}))
        const concepts=tab==='concepts'
        const guided=concepts && chapterFor(id).guided
        fixtures.push({name:'L'+id+' '+tab,html,total,concepts,core:guided?.core,
          wide:guided?4:concepts?wide:total,compact:guided?4:concepts?compact:wide})
      }
    }
    return fixtures
  } finally {
    await vite.close()
  }
}

// Use a fresh Playwright page. Vary the reading pane without resizing the window.
export async function checkChapterNavigation(page) {
  const cases=await expandedNavigation()
  const css=['studio','l4/lecture','cnn/vision','studyChapter','lectureGuide'].map(file=>
    readFileSync(new URL('../frontend/'+file+'.css',import.meta.url),'utf8')).join('\n')
  await page.setContent('<style>'+css+'</style><main class="scroll"><article class="reader">'+
    cases.map(c=>c.html).join('')+'</article></main>')
  await page.locator('.path-top nav').evaluateAll(nodes=>nodes.forEach(node=>node.hidden=false))
  for (const width of [940,700,320]) {
    await page.locator('main').evaluate((el,w)=>{el.style.width=w+'px'},width)
    const grids=await page.locator('.l4-index,.number-strip').evaluateAll(elements=>elements.map(el=>({
      columns:getComputedStyle(el).gridTemplateColumns.split(' ').length,
      overflow:[el,...el.children].some(item=>item.scrollWidth>item.clientWidth+1),
    })))
    assert.equal(grids.length,cases.length)
    for (const [i,{name,concepts,wide,compact}] of cases.entries()) {
      const columns=concepts?(width===320?2:width===700?compact:wide):(width===320?compact:wide)
      assert.deepEqual(grids[i],{columns,overflow:false},name+' at '+width)
    }
  }
}
