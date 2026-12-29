import test from 'node:test'
import assert from 'node:assert/strict'
import katex from 'katex'
import { activate, check, defaults, network, reverse, scalar, switches, weightExperiment } from '../frontend/l4/model.ts'
import { signals } from '../frontend/foundations/model.ts'
import { sections } from '../content/cs231n/l4/sections.ts'
import { path } from '../content/cs231n/l4/path.ts'
import { cards, questions } from '../content/cs231n/l4/practice.ts'

function close(actual, expected, tolerance=1e-8) {
  assert.ok(Math.abs(actual-expected)<tolerance, `${actual} should be near ${expected}`)
}

test('gradients of each editable scalar input match independent central differences', () => {
  assert.equal(scalar(defaults, false).f, -12)
  assert.equal(reverse({...defaults,z:-1},true).x, 0)
  for(const skip of [true,false]) {
    for(const x of [-8,0,5,8]) for(const y of [-8,0,6,8]) for(const z of [-8,-1,0,8]) {
      for(const k of ['x','y','z']) {
        const {analytic,numeric} = check({x,y,z},skip,k,1e-5)
        close(analytic,numeric)
      }
    }
  }
})

test('XOR compares a single boundary with the same pair of differences before and after ReLU',()=>{
  for(const u of [0,1])for(const v of [0,1]){
    const linear=switches(u,v,'linear')
    const active=switches(u,v,'relu')
    assert.equal(switches(u,v,'line').prediction,u|v)
    assert.deepEqual(linear.hidden,[u-v,v-u])
    assert.equal(linear.score,0)
    assert.equal(active.prediction,u^v)
    assert.equal(active.label,u^v)
    assert.equal(active.hidden.filter(v=>v>0).length,u^v)
  }
})

test('changing only the weight scale preserves gates and scales each signal once per traversed layer',()=>{
  const depth=8
  const base=signals(3,depth)
  for(const gain of [.5,1,2]){
    const {forward,backward}=signals(3,depth,gain)
    for(let i=0;i<=depth;i++){
      assert.ok(base.forward[i]>0 && base.backward[i]>0)
      close(forward[i]/base.forward[i],gain**i)
      close(backward[i]/base.backward[i],gain**(depth-i))
    }
  }
})

test('activation slopes agree with central differences away from corners',()=>{
  assert.equal(activate('ReLU',0).slope,null)
  assert.equal(activate('LeakyReLU',0).slope,null)
  assert.deepEqual(activate('LeakyReLU',-2),{value:-.02,slope:.01})
  for (const fn of ['SiLU','GELU']) {
    assert.deepEqual(activate(fn,0),{value:0,slope:.5})
    assert.ok(activate(fn,-2).slope<0)
  }
  close(activate('SiLU',1).value,.7310585786)
  close(activate('GELU',1).value,.8411919906) // GELU(approximate='tanh')
  assert.equal(activate('Sigmoid',0).slope,0.25)
  assert.equal(activate('Tanh',0).slope,1)
  const h=1e-5
  for (const fn of ['ReLU','Sigmoid','Tanh','LeakyReLU','GELU','SiLU']) for(const x of [-5,-2,-0.1,1,4]) {
    close(activate(fn,x).slope,(activate(fn,x+h).value-activate(fn,x-h).value)/(2*h))
  }
})

test('MLP figures and one-coordinate descent match the NumPy reference',()=>{
  assert.deepEqual(network(0).a,[0.25,-3,1.25])
  assert.deepEqual(network(1).h,[0,2,0])
  assert.deepEqual(network(0).scores,[1,0])
  assert.deepEqual(network(1).scores,[0,1])
  const {before, after, grad, updated} = weightExperiment(0.1)
  close(before,0.3132616875)
  close(grad,-0.1680883884)
  const h=1e-5
  close(grad,(network(0,h).loss-network(0,-h).loss)/(4*h))
  close(updated,0.61680883884)
  close(weightExperiment(0).after,before)
  assert.ok(after<before)
  assert.equal(network(1,1).loss,network(1).loss)
})

test('chapter formulas render and all eight sections, questions and cards are bilingual',()=>{
  function bilingual(pair) {
    assert.match(pair[0],/[a-zA-Z]/)
    assert.match(pair[1],/\p{Script=Han}/u)
  }
  for(const group of [sections,cards,questions]) assert.equal(group.length,8)
  assert.deepEqual(sections.flatMap((s,i)=>s.optional?[]:[i+1]),[1,2,3,5])
  for(const pair of [path.goal,...path.flow,path.recall,path.next])bilingual(pair)
  for(const {term,text} of path.summary){bilingual(term);bilingual(text)}
  assert.deepEqual(path.checks.map(c=>c.section),[1,2,3,5])
  for(const c of path.checks){bilingual(c.question);bilingual(c.answer)}
  for(const section of sections){
    for(const text of [section.label,section.heading,section.intro,section.tip,(section.detail??section.optional).title]) bilingual(text)
    for(const {math,text} of [...section.blocks,...section.detail?.blocks??[]]) {
      if(math) katex.renderToString(math,{throwOnError:true,strict:'error'})
      bilingual(text)
    }
  }
  for(const q of questions) {
    bilingual(q.ask)
    bilingual(q.why)
    assert.equal(new Set(q.options).size,3)
    assert.ok(q.options[q.correct])
  }
  for(const card of cards) {bilingual(card.front); bilingual(card.back)}
})
