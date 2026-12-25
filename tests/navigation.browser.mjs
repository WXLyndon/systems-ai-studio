import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'
import {lessons} from '../content/cs231n/lessons.ts'

// Extend only this Vite instance's in-memory modules, before loading each lesson.
export async function expandedNavigation() {
  const vite=await createServer({configFile:false,envDir:false,server:{middlewareMode:true,ws:false,watch:null},
    optimizeDeps:{noDiscovery:true}})
  const fixtures=[]
  try {
    const {chapterFor}=await vite.ssrLoadModule('/frontend/chapters.ts')
    for (const [id,page,total,wide,compact] of [
      [6,'cnn/VisionChapter',10,5,5],[8,'l8/Attention',11,6,4],[11,'l11/Distributed',12,6,4],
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
        fixtures.push({name:'L'+id+' '+tab,html,total,concepts,wide:concepts?wide:total,compact:concepts?compact:wide})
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
  const css=['studio','l4/lecture','cnn/vision','studyChapter'].map(file=>
    readFileSync(new URL('../frontend/'+file+'.css',import.meta.url),'utf8')).join('\n')
  await page.setContent('<style>'+css+'</style><main class="scroll"><article class="reader">'+
    cases.map(c=>c.html).join('')+'</article></main>')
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
