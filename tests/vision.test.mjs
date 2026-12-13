import test from 'node:test'
import assert from 'node:assert/strict'
import katex from 'katex'
import {lessons} from '../content/cs231n/lessons.ts'
import {slides,readings} from '../content/cs231n/resources.ts'
import {sections as l5} from '../content/cs231n/l5/sections.ts'
import {sections as l6} from '../content/cs231n/l6/sections.ts'
import {questions as q5,cards as c5} from '../content/cs231n/l5/practice.ts'
import {questions as q6,cards as c6} from '../content/cs231n/l6/practice.ts'
import {steps,checks} from '../content/cs231n/l6/workshop.ts'
import {convolve,kernels,pool,field,costs,normalization,initial,residual} from '../frontend/cnn/model.ts'

test('each lecture has separate slides for both terms, including both parts of L1',()=>{
  for(const {id} of lessons) {
    for(const year of [2025,2026]) {
      const root='https://cs231n.stanford.edu/slides/'+year+'/'
      assert.deepEqual(slides(id,year),id===1
        ? [root+'lecture_1_part_1.pdf',root+'lecture_1_part_2.pdf']
        : [root+'lecture_'+id+'.pdf'])
    }
  }
  assert.ok(readings[2].some(([href])=>href.endsWith('/linear-classify/')))
  assert.ok(readings[5].some(([href])=>href.endsWith('/convolutional-networks/')))
  assert.ok(readings[6].some(([href])=>href.includes('1512.03385')))
})

test('unflipped edge filter matches the NumPy example, padding, stride and reversed weights',()=>{
  const expected=[[3,4,0],[2,4,1],[1,3,2]]
  assert.deepEqual(convolve(kernels[0],1,0).output,expected)
  assert.deepEqual(convolve(kernels[0],2,0).output,[[3,0],[1,2]])
  assert.deepEqual(convolve(kernels[0],2,1).output,[[0,3,-3],[0,4,-4],[0,2,-2]])
  for(const stride of [1,2]) for(const pad of [0,1]){
    const {side,output}=convolve(kernels[0],stride,pad)
    const reverse=convolve(kernels[1],stride,pad)
    for(let i=0;i<side;i++) for(let j=0;j<side;j++){
      assert.equal(output[i][j]+reverse.output[i][j],0)
      assert.equal(reverse.terms(i,j).length,9)
    }
  }
})

test('overlapping max and average pooling propagate all four gradients',()=>{
  assert.deepEqual(pool(true,true).gradient,[[0,0,0],[0,4,0],[0,0,0]])
  assert.deepEqual(pool(true,false).gradient,[[0,0,0],[1,0,1],[0,2,0]])
  assert.deepEqual(pool(false,true).gradient,[[.25,.5,.25],[.5,1,.5],[.25,.5,.25]])
  assert.equal(pool(false,true).output[0][0],4)
})

test('pool order and dilation change span, bottleneck cost scales with area',()=>{
  for(const [late,d,span] of [[false,1,8],[true,1,6],[false,3,16],[true,3,10]]){
    const last=field(late,d).at(-1)
    assert.deepEqual([last.side,last.jump,last.span],[16,2,span])
  }
  assert.equal(costs(16,32).compressed,4352)
  assert.equal(costs(16,32).macs,4*costs(16,16).macs)
  assert.ok(costs(64,32).ratio>1)
})

test('BN distinguishes batch and buffer estimators, LN isolates samples',()=>{
  const batch=normalization(0,'BN',initial)
  assert.deepEqual(batch.used,{mean:4,variance:5})
  assert.ok(Math.abs(batch.normalized+1.34163944)<1e-7)
  assert.equal(batch.next.mean,.4)
  assert.ok(Math.abs(batch.next.variance-47/30)<1e-12)
  for(const shift of [-4,8]){
    assert.notEqual(normalization(shift,'BN',initial).normalized,batch.normalized)
    assert.deepEqual(normalization(shift,'LN',initial).used,{mean:3.5,variance:3.25})
    assert.equal(normalization(shift,'eval',batch.next).normalized,normalization(0,'eval',batch.next).normalized)
  }
})

test('both residual paths agree with finite differences away from the ReLU corner',()=>{
  for (const relu of [true,false]) for (const x of [-3,2]) for (const slope of [-2,-1,-.3,0,2]) {
    const v=residual(x,slope,relu)
    const y=z=>residual(z,slope,relu).output
    assert.ok(Math.abs((y(x+1e-5)-y(x-1e-5))/2e-5-v.grad)<1e-8)
    assert.equal(v.skipGrad+v.branchGrad,v.grad)
  }
  assert.equal(residual(0,1,true).grad,0)
})

test('bilingual sections, KaTeX, cards and old answer indices remain usable',()=>{
  function pair(p) {assert.equal(p.length,2);assert.ok(p[0].trim() && /[\u4e00-\u9fff]/.test(p[1]))}
  for (const [id,sections,questions,cards] of [[5,l5,q5,c5],[6,l6,q6,c6],[0,steps,checks,[]]]) {
    assert.equal(sections.length,id?8:5)
    assert.equal(questions.length,sections.length)
    if(id){
      const quiz=lessons.find(l=>l.id===id).quiz
      assert.deepEqual(questions[0].ask,quiz.ask)
      assert.deepEqual(questions[0].options,quiz.choices)
      assert.equal(questions[0].correct,quiz.correct)
      assert.equal(cards.length,sections.length)
    }
    for (const s of sections) {
      for (const p of [s.heading,s.intro,s.tip]) pair(p)
      for (const b of s.blocks) {
        pair(b.text)
        if(b.math) katex.renderToString(b.math,{throwOnError:true,trust:false})
      }
    }
    for(const q of questions) {
      pair(q.ask);pair(q.why)
      assert.ok(q.options[q.correct]);assert.equal(new Set(q.options).size,3)
    }
    for(const c of cards) {pair(c.front);pair(c.back)}
  }
})
