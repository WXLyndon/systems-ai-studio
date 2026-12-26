import test from 'node:test'
import assert from 'node:assert/strict'
import katex from 'katex'
import { lessons } from '../content/cs231n/lessons.ts'
import { curves, patterns } from '../content/cs231n/l3/curves.ts'
import { sections } from '../content/cs231n/l3/sections.ts'
import { questions, cards } from '../content/cs231n/l3/practice.ts'
import { distribution, features, labels, product } from '../frontend/l2/model.ts'
import { regularized, descent, trajectory, schedule, totalSteps } from '../frontend/l3/model.ts'

function close(x,y,tolerance=1e-8) {
  assert.ok(Math.abs(x-y)<tolerance, `${x} should be near ${y}`)
}

test('L3 data term matches L2 for every shared weight and the penalty counts all weights',()=>{
  for(const a of [-1.5,-1,0,1,1.5]) {
    const W=[[a,a,a],[1,0,-1]]
    const scores=product(features,W)
    const loss=scores.reduce((s,row,i)=>s+distribution(row,labels[i]).loss,0)/labels.length
    for(const lambda of [0,.1,.4]) {
      const result=regularized(a,lambda)
      close(result.data,loss)
      close(result.total,loss+lambda/2*W.flat().reduce((s,v)=>s+v*v,0))
    }
  }
  close(regularized(1,.1).total,1.1576059644)
})

test('gradient descent shows contraction, alternating signs, divergence and batch noise',()=>{
  for(const eta of [0,.1,.5,.8,1,1.2]) {
    descent(eta,false).forEach((w,i)=>close(w,3*(1-2*eta)**i))
  }
  assert.deepEqual(descent(.1,false,0,2),[0,0,0])
  const noisy=descent(.1,true,0,2)
  close(noisy[1],.2)
  close(noisy[2],-.04)
})

test('optimizers match independent float64 PyTorch endpoints and bias correction at step 1',()=>{
  const expected={
    SGD:[.84728861,0], Momentum:[-1.19923701,.79972305],
    RMSprop:[.08256344,.001587], Adam:[1.8246961,.84351532], AdamW:[1.55587314,.68997955],
  }
  for(const [method,[u,v]] of Object.entries(expected)) {
    const path=trajectory(method,.1)
    close(path[12].u,u)
    close(path[12].v,v)
    for(const rate of [.01,.1,.19]) for(const point of trajectory(method,rate)) {
      assert.ok(Math.abs(point.u)<=3 && Math.abs(point.v)<=2.5)
      close(point.loss,(point.u**2+10*point.v**2)/2)
    }
  }
  const momentum=trajectory('Momentum',.1)
  assert.deepEqual(momentum[1],trajectory('SGD',.1)[1])
  close(momentum[2].v,-1.8)
  close(trajectory('Adam',.1)[1].u,2.9)
  close(trajectory('AdamW',.1)[1].u,2.87)
})

test('warmup reaches the peak at K, then cosine descends to its floor at T',()=>{
  for(const k of [1,4,12]) for(const peak of [.02,.1,.2]) {
    const rates=Array.from({length:totalSteps},(_,i)=>schedule(i+1,k,peak,.01))
    close(rates[0],peak/k)
    close(rates[k-1],peak)
    close(rates.at(-1),.01)
    for(let i=1;i<rates.length;i++)assert.ok(i<k?rates[i]>rates[i-1]:rates[i]<rates[i-1])
  }
  close(schedule(12,4,.1,.01),.055)
})

test('all L3 sections, questions and cards are bilingual and the old L3 quiz transfers',()=>{
  function check(pair) {
    assert.match(pair[0],/[a-zA-Z]/)
    assert.match(pair[1],/\p{Script=Han}/u)
  }
  for(const list of [sections,cards,questions]) assert.equal(list.length,10)
  for(const s of sections) {
    for(const pair of [s.heading,s.intro,s.tip]) check(pair)
    for(const {text,math} of s.blocks) {
      check(text)
      if(math) katex.renderToString(math,{throwOnError:true,strict:'error'})
    }
  }
  const quiz=lessons.find(l=>l.id===3).quiz
  assert.deepEqual(questions[0].ask,quiz.ask)
  assert.deepEqual(questions[0].options,quiz.choices)
  assert.equal(questions[0].correct,quiz.correct)
  for(const q of questions) {
    check(q.ask)
    check(q.why)
    assert.equal(new Set(q.options).size,3)
    assert.ok(q.options[q.correct])
  }
  for(const card of cards) {check(card.front);check(card.back)}
})

test('diagnosis cases match the illustrated trends, including ties for the best validation step',()=>{
  const decreasing=a=>a.slice(1).every((x,i)=>x<a[i])
  assert.deepEqual(curves.map(c=>c.pattern).sort(),Object.keys(patterns).sort())
  for(const {train,validation:v,pattern,next} of curves){
    assert.equal(train.length,9)
    assert.equal(v.length,train.length)
    assert.ok([...train,...v].every(n=>Number.isFinite(n) && n>0))
    for(const pair of [next,patterns[pattern]]) {
      assert.match(pair[0],/[A-Za-z]/)
      assert.match(pair[1],/\p{Script=Han}/u)
    }
    if(pattern==='overfit'){
      assert.ok(decreasing(train) && decreasing(v.slice(0,5)) && decreasing(v.slice(4).reverse()))
      close(v[4],.68)
      close(v[8]-train[8],.82)
    }
    if(pattern==='improving') assert.ok(decreasing(train) && decreasing(v))
    if(pattern==='stalled'){
      assert.ok([...train,...v].every(n=>Math.abs(n-Math.log(3))<.1))
      assert.equal(v.indexOf(Math.min(...v)),4)
      assert.equal(v.at(-1),v[4])
    }
    if(pattern==='unstable') for(const values of [train,v]){
      for(let i=2;i<values.length;i+=2) assert.ok(values[i]>values[i-2] && values[i]>values[i-1])
    }
  }
})
