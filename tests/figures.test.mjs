import test from 'node:test'
import assert from 'node:assert/strict'
import {createElement as h, Fragment} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'

test('each copy of an interactive figure references only its own SVG definitions',async()=>{
  const vite=await createServer({configFile:false,envDir:false,server:{middlewareMode:true,ws:false,watch:null},
    optimizeDeps:{noDiscovery:true}})
  try {
    const seen=new Set()
    for (const [path,name,props] of [
      ['Classifier','Classifier',{english:true}],
      ['l2/Figures','Neighbors',{en:true}],
      ['l4/Graph','Graph',{language:'en'}],
    ]) {
      const Figure=(await vite.ssrLoadModule('/frontend/'+path+'.tsx'))[name]
      const html=renderToStaticMarkup(h(Fragment,null,h(Figure,props),h(Figure,props)))
      const diagrams=Array.from(html.matchAll(/<svg\b[^>]*>[\s\S]*?<\/svg>/g),m=>m[0]).filter(svg=>svg.includes('<defs>'))
      assert.equal(diagrams.length,2,name)
      for (const svg of diagrams) {
        const ids=Array.from(svg.matchAll(/\bid="([^"]+)"/g),m=>m[1])
        const references=Array.from(svg.matchAll(/url\(#([^)]+)\)/g),m=>m[1])
        assert.ok(references.length>0,name)
        for (const ref of references) assert.ok(ids.includes(ref),ref)
        for (const id of ids) {
          assert.ok(!seen.has(id),id)
          seen.add(id)
        }
      }
    }
  } finally {
    await vite.close()
  }
})
