import test from 'node:test'
import assert from 'node:assert/strict'
import katex from 'katex'
import { lessons } from '../content/cs231n/lessons.ts'
import { sections } from '../content/cs231n/l2/sections.ts'
import { path } from '../content/cs231n/l2/path.ts'
import { forward, trainingRun } from '../frontend/l2/training.ts'
import { cases, choices } from '../content/cs231n/l2/decisions.ts'
import { questions, cards } from '../content/cs231n/l2/practice.ts'
import {
  neighbors, linear, distribution, product, transpose, features, weights, gradients, logits, labels,
} from '../frontend/l2/model.ts'

function close(actual, expected, tolerance=1e-8) {
  assert.ok(Math.abs(actual-expected) < tolerance, `${actual} should be near ${expected}`)
}

test('every weight and bias follows the mean loss gradient before accuracy catches up',()=>{
  const run=trainingRun()
  assert.deepEqual(run[0].params,{w:[[1,1,1],[1,0,-1]],b:[0,0,0]})
  assert.deepEqual(run.map(({batch})=>batch.accuracy),[.5,.5,.5,1])
  assert.deepEqual(run.map(({batch})=>batch.loss.toFixed(4)),['0.9076','0.7160','0.5754','0.4738'])
  const all=p=>[...p.w,p.b]
  for(const [k,{params,batch,grad}] of run.entries()){
    assert.deepEqual(batch.rows.map(r=>r.prediction),[0,k===3?1:2])
    if(!run[k+1])break
    assert.ok(run[k+1].batch.rows[1].probabilities[1]>batch.rows[1].probabilities[1])
    for(const [i,row] of all(params).entries()) for(const [j,value] of row.entries()){
      const loss=h=>{
        const p=structuredClone(params)
        all(p)[i][j]+=h
        return forward(p).loss
      }
      const slope=(loss(1e-5)-loss(-1e-5))/2e-5
      close(all(grad)[i][j],slope)
      close(all(run[k+1].params)[i][j],value-.25*slope)
    }
  }
  assert.deepEqual(trainingRun(),run)
})

test('the four application cases cover distinct loss and metric choices with bilingual feedback',()=>{
  assert.deepEqual(cases.map(t=>t.correct),[1,0,2,3])
  assert.deepEqual(cases.map(t=>t.step),[1,2,2,4])
  for(const [en,zh] of [...choices,...cases.flatMap(t=>[t.question,t.why,t.hint])]){
    assert.match(en,/[a-z]/i)
    assert.match(zh,/\p{Script=Han}/u)
  }
})

test('neighbor vote changes with distance and k, and ties use stable sample order',()=>{
  const origin = {x:0,y:0}
  const first = neighbors(origin,1,'L1')
  assert.equal(first.winner,'A')
  assert.equal(first.nearest[0].distance,3)
  const second = neighbors(origin,1,'L2')
  assert.equal(second.winner,'B')
  close(second.nearest[0].distance,Math.sqrt(8))
  const three = neighbors(origin,3,'L1')
  assert.deepEqual(three.nearest.map(n=>n.label),['A','B','B'])
  assert.equal(three.winner,'B')
  for(const metric of ['L1','L2']) {
    assert.equal(neighbors({x:2.5,y:1},1,metric).winner,'A')
    assert.equal(neighbors({x:2,y:2},1,metric).nearest[0].distance,0)
  }
})

test('the three drawn decision edges tie the leading scores for all slider extremes',()=>{
  for(const weight of [-2,-1.4,-0.4]) for(const bias of [-0.7,0,0.7]) {
    const {zones}=linear({x:220,y:110},weight,bias)
    const [,top,junction,left]=zones[0].split(' ')
    const right=zones[1].split(' ')[2]
    for(const [edge,i,j] of [[left,0,2],[right,1,2],[top,0,1]]) {
      const [x0,y0]=junction.split(',').map(Number)
      const [x1,y1]=edge.split(',').map(Number)
      for (const t of [0,0.5,1]) {
        const point={x:x0+(x1-x0)*t,y:y0+(y1-y0)*t}
        const {scores}=linear(point,weight,bias)
        close(scores[i],scores[j])
        close(scores[i],Math.max(...scores))
      }
    }
  }
})

test('stable loss handles underflow, shared shifts, tied scores and temperature',()=>{
  const row=[2,1,0]
  const p=distribution(row,0)
  close(p.loss,0.40760596444)
  close(p.probabilities[0],0.66524095577)
  for(const shift of [-1000,1000]) assert.deepEqual(distribution(row.map(x=>x+shift),0),p)
  assert.equal(distribution([0,-1000],1).loss,1000)
  close(distribution([3,3,3],2).loss,Math.log(3))
  close(distribution(row,2).loss-p.loss,2)
  const cold=distribution(row,0,.5).probabilities
  close(cold[0]/cold[1],Math.exp(2))
  assert.ok(cold[0]>p.probabilities[0] && p.probabilities[0]>distribution(row,0,2).probabilities[0])
})

test('logit gradients match central differences across targets and temperatures',()=>{
  const h=1e-5
  for(const scores of [[2,1,0],[1,1,1],[-5,5,0]]) for(const t of [.25,.5,1,3]) {
    for(const y of [0,1,2]) {
      const {probabilities,gradient}=distribution(scores,y,t)
      close(probabilities.reduce((a,b)=>a+b),1)
      close(gradient.reduce((a,b)=>a+b),0)
      gradient.forEach((g,j)=>{
        const loss=delta=>distribution(scores.map((v,i)=>i===j?v+delta:v),y,t).loss
        close(g,(loss(h)-loss(-h))/(2*h))
      })
    }
  }
})

test('both interactive matrix products agree with the notebook and weight perturbations',()=>{
  assert.deepEqual(logits,[[2,1,0],[0,1,2]])
  const dW=product(transpose(features),gradients)
  close(dW[1][0],-0.2123948087)
  const loss=w=>product(features,w).reduce((sum,s,i)=>sum+distribution(s,labels[i]).loss,0)/labels.length
  close(loss(weights),0.90760596444)
  const h=1e-5
  dW.forEach((row,i)=>row.forEach((g,j)=>{
    const changed=delta=>{
      const w=weights.map(r=>r.slice())
      w[i][j]+=delta
      return loss(w)
    }
    close(g,(changed(h)-changed(-h))/(2*h))
  }))
})

test('L2 is bilingual, renders its math, and keeps the original answer positions',()=>{
  function check(pair) {
    assert.match(pair[0],/[a-zA-Z]/)
    assert.match(pair[1],/\p{Script=Han}/u)
  }
  for(const list of [sections,cards,questions]) assert.equal(list.length,10)
  const old=lessons.find(l=>l.id===2).quiz
  assert.deepEqual(questions[0].ask,old.ask)
  assert.deepEqual(questions[0].options,old.choices)
  assert.equal(questions[0].correct,old.correct)
  assert.deepEqual(sections.map((s,i)=>s.optional?i+1:null).filter(Boolean),[8,9,10])
  for(const pair of [path.goal,...path.flow,path.recall,path.next]) check(pair)
  for(const {term,text} of path.summary) {check(term);check(text)}
  assert.ok(path.checks.length>=3 && path.checks.length<=5)
  for(const {question,answer,section} of path.checks) {
    check(question)
    check(answer)
    assert.ok(sections[section-1] && !sections[section-1].optional)
  }
  for(const section of sections) {
    for(const text of [section.heading,section.intro,section.tip]) check(text)
    if(section.detail) check(section.detail.title)
    if(section.optional) check(section.optional.title)
    for(const {math,text} of [...section.blocks,...section.detail?.blocks??[]]) {
      if(math) katex.renderToString(math,{throwOnError:true,strict:'error'})
      check(text)
    }
  }
  for(const q of questions) {
    check(q.ask)
    check(q.why)
    assert.equal(new Set(q.options).size,3)
    assert.ok(q.options[q.correct])
  }
  for(const card of cards) {check(card.front);check(card.back)}
})
