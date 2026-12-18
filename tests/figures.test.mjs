import test from 'node:test'
import assert from 'node:assert/strict'
import {createElement as h, Fragment} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'

function figureServer() {
  return createServer({configFile:false,envDir:false,server:{middlewareMode:true,ws:false,watch:null},
    optimizeDeps:{noDiscovery:true}})
}

test('the Tiny Transformer learning-rate plot spans the grid and highlights update 30',async()=>{
  const vite=await figureServer()
  try {
    const {Experiment}=await vite.ssrLoadModule('/frontend/capstone/Experiments.tsx')
    const html=renderToStaticMarkup(h(Experiment,{index:3,en:true}))
    const points=html.match(/<polyline points="([^"]+)"/)[1].split(' ').map(p=>p.split(',').map(Number))
    assert.equal(points.length,80)
    // At updates 1, 5, 30 and 80 the rate is 20%, 100%, 75% and 0% of peak.
    for(const [step,y] of [[1,118],[5,22],[30,52],[80,142]]) {
      assert.ok(Math.abs(points[step-1][1]-y)<1e-6,'update '+step)
    }
    const marker=html.match(/<circle cx="([^"]+)" cy="([^"]+)"/)
    assert.deepEqual(marker.slice(1).map(Number),points[29])
  } finally {
    await vite.close()
  }
})

test('each copy of an interactive figure references only its own SVG definitions',async()=>{
  const vite=await figureServer()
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
