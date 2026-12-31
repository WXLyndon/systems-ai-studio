import assert from 'node:assert/strict'
import test from 'node:test'
import katex from 'katex'
import {readFileSync} from 'node:fs'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'
import {expandedNavigation} from './navigation.browser.mjs'
import { lessons } from '../content/cs231n/lessons.ts'
import { mainKey, readStudy, updateProgress, writeStudy } from '../frontend/progress.ts'
import { attention, attentionRows, wordOrder, budget, crossAttention, headShape, positionPair, scalingComparison } from '../frontend/l8/model.ts'
import { batch, pipeline, replay, ring, stateMB, tokenMeans } from '../frontend/l11/model.ts'
import { sections as distributed } from '../content/cs231n/l11/sections.ts'
import { backwardSteps, backwardTrace, captionMetrics, embeddingGradient, memory, unroll } from '../frontend/l7/model.ts'

for (const lesson of lessons.filter(l=>l.id>=7 && mainKey(l.id))) {
  const key=mainKey(lesson.id)
  test(key+' has bilingual content, valid math and a compatible quiz upgrade',async()=>{
    const [{sections},{questions,cards}]=await Promise.all([
      import('../content/cs231n/'+key+'/sections.ts'),import('../content/cs231n/'+key+'/practice.ts')])
    const pair=([a,b])=>{assert.match(a,/[A-Za-z]/);assert.match(b,/\p{Script=Han}/u)}
    for (const section of sections) {
      for (const text of [section.heading,section.intro,section.tip]) pair(text)
      if(section.detail) pair(section.detail.title)
      if(section.optional) pair(section.optional.title)
      for (const {text,math} of [...section.blocks,...section.detail?.blocks??[]]) {
        pair(text)
        if (math) katex.renderToString(math,{strict:'error',trust:false,throwOnError:true})
      }
    }
    if(lesson.id===7 || lesson.id===8) {
      for(const section of sections.filter(s=>!s.optional)){
        assert.doesNotMatch(section.tip.join(''),/[?？]/)
        pair(section.reflection.question)
        pair(section.reflection.answer)
        for(const row of section.comparison??[]) {
          pair(row.label)
          pair(row.text)
        }
      }
      const {path}=await import('../content/cs231n/'+key+'/path.ts')
      for(const p of [path.goal,path.recall,path.next,...path.flow]) pair(p)
      assert.ok(path.checks.length>=3 && path.checks.length<=5)
      for(const c of path.checks) {
        pair(c.question);pair(c.answer)
        assert.ok(sections[c.section-1] && !sections[c.section-1].optional)
      }
      for(const s of path.summary){pair(s.term);pair(s.text)}
      assert.ok(sections.find(s=>s.codeCells).optional)
    }
    assert.deepEqual(sections.filter(s=>s.codeCells).map(s=>s.blocks.length),[5])
    for(const q of questions) {
      pair(q.ask);pair(q.why)
      assert.equal(new Set(q.options).size,3)
      assert.ok(q.options[q.correct])
    }
    for(const c of cards){pair(c.front);pair(c.back)}
    assert.deepEqual(questions[0].ask,lesson.quiz.ask)
    assert.deepEqual(questions[0].options,lesson.quiz.choices)
    assert.equal(questions[0].correct,lesson.quiz.correct)
    const id=lesson.id
    const raw={lesson:id,language:'stack',tab:'quiz',entries:{[id]:{note:'keep',answer:0},2:{l2Section:1}}}
    const loaded=readStudy(raw)
    assert.deepEqual(writeStudy(loaded),raw)
    const edited=updateProgress(loaded.entries[id],key,{answers:{0:0},section:0,known:[1]})
    const saved=writeStudy({...loaded,entries:{...loaded.entries,[id]:edited}})
    assert.deepEqual(saved.entries[id],{...raw.entries[id],[key+'Answers']:{0:0},[key+'Section']:0,[key+'Known']:[1]})
    assert.deepEqual(saved.entries[2],raw.entries[2])
  })
}

test('appending a concept keeps code, downloads and assignment notes on the original section',async()=>{
  const vite=await createServer({configFile:false,envDir:false,server:{middlewareMode:true,ws:false,watch:null},
    optimizeDeps:{noDiscovery:true}})
  try {
    const {chapterNotebook,StudyChapter}=await vite.ssrLoadModule('/frontend/StudyChapter.tsx')
    for (const [key,script,index] of [['l7','sequence.py',7],['l8','attention.py',9],['l11','distributed.py',9]]) {
      const {sections}=await import('../content/cs231n/'+key+'/sections.ts')
      const python=readFileSync(new URL('../content/cs231n/'+key+'/'+script,import.meta.url),'utf8')
      const extra={...sections[0],blocks:[{text:['Extra topic','新增主题']}]}
      const build=list=>chapterNotebook(list,key+'.ipynb',script,python)
      const practice=build([...sections,extra])
      assert.equal(practice.codeSection,index)
      const expected=sections[index].blocks.map(b=>b.text)
      assert.deepEqual(practice.book.cells.map(c=>c.notes),expected.map(pair=>pair.join('\n\n')))
      const chapter={...practice,labs:[],assignment:['Lab','练习'],next:['Next','继续'],link:['#','Link']}
      const render=(tab,section)=>renderToStaticMarkup(createElement(StudyChapter,{chapter,language:'en',tab,progress:{section}}))
      const original=render('concepts',index)
      assert.equal(original.match(/class="code-cell"/g)?.length,expected.length)
      assert.match(original,/Download notebook/)
      assert.doesNotMatch(render('concepts',sections.length),/code-cell|Download notebook/)
      const assignment=render('assignment',sections.length)
      assert.ok(assignment.includes('section '+(index+1)+' ('+sections[index].label[0]+')'))
      assert.doesNotMatch(assignment,/Extra topic/)
      assert.throws(()=>build([extra]),/one code section/)
      assert.throws(()=>build([...sections,sections[index]]),/one code section/)
      assert.throws(()=>build([{...extra,codeCells:true}]),/one task per code cell/)
    }
  } finally {
    await vite.close()
  }
})

test('expanded lessons size the concept, quiz and review grids from their own item counts',async()=>{
  for (const {html,total,wide,compact,name,core} of await expandedNavigation()) {
    if(core){
      // Guided outlines have a separate recap and optional list. CSS column
      // counts for these grids are exercised at all widths in checkChapterNavigation.
      const outline=html.match(/<nav [^>]*aria-label="Lecture outline".*?<\/nav>/s)?.[0]
      assert.ok(outline,name)
      assert.equal(outline.match(/<button/g).length,total+1,name)
      assert.deepEqual(Array.from(outline.matchAll(/<span>(\d{2})<\/span>/g),m=>Number(m[1])),core,name)
      assert.equal((outline.match(/Check &amp; recap/g)??[]).length,1,name)
      const extras=Array.from({length:total},(_,i)=>i+1).filter(i=>!core.includes(i))
      assert.deepEqual(Array.from(outline.matchAll(/<strong>(\d{2}) ·/g),m=>Number(m[1])),extras,name)
      continue
    }
    const grid=html.match(/<nav class="l4-index".*?<\/nav>|<div class="number-strip".*?<\/div>/s)?.[0]
    assert.ok(grid,name)
    assert.equal(grid.match(/<button/g).length,total,name)
    assert.equal(Number(grid.match(/--nav-columns:(\d+)/)?.[1]),wide,name)
    assert.equal(Number(grid.match(/--compact-columns:(\d+)/)?.[1]),compact,name)
  }
})

test('every occurrence of a shared weight contributes to the final loss',()=>{
  const x=[.2,-.1,.3], initial=.5, w=.8, eps=1e-6
  const loss=weights=>{
    const last=x.reduce((h,v,t)=>Math.tanh(weights[t]*h+v),initial)
    return (last-1)**2/2
  }
  const contributions=backwardSteps(w,initial,x,1)
  const trace=backwardTrace(w,initial,x,1)
  assert.equal(contributions.length,3)
  for(const t of x.keys()) {
    const step=trace[t]
    assert.equal(step.t,t+1)
    assert.equal(step.previous,t===0?initial:trace[t-1].state)
    assert.equal(step.state,Math.tanh(w*step.previous+x[t]))
    const tail=h=>x.slice(t+1).reduce((prev,v)=>Math.tanh(w*prev+v),h)
    const remainder=h=>(tail(h)-1)**2/2
    const fd=(remainder(step.state+eps)-remainder(step.state-eps))/(2*eps)
    assert.ok(Math.abs(step.gradient-fd)<1e-9)
    assert.ok(Math.abs(fd*step.slope*step.previous-contributions[t])<1e-9)
    const change=d=>loss(x.map((_,i)=>i===t?w+d:w))
    assert.ok(Math.abs(contributions[t]-(change(eps)-change(-eps))/(2*eps))<1e-9)
  }
  const all=d=>loss(x.map(()=>w+d))
  assert.ok(Math.abs(contributions.reduce((a,b)=>a+b)-(all(eps)-all(-eps))/(2*eps))<1e-9)
  const zero=backwardSteps(0,initial,x,1)
  assert.ok(zero[0]===0 && zero[1]===0 && zero[2]!==0)
})

test('two-row hand check, counterfactual values, independent padding and word order',()=>{
  const p=Math.exp(Math.SQRT1_2)/(1+Math.exp(Math.SQRT1_2))
  const rows=attentionRows(8)
  for(const i of [0,1]) {
    assert.ok(Math.abs(rows[i].weights[i]-p)<1e-12)
    assert.ok(Math.abs(rows[i].output[0]-(i?8*p+2*(1-p):2*p+8*(1-p)))<1e-12)
    assert.deepEqual(attentionRows(2)[i].weights,rows[i].weights)
    assert.ok(Math.abs(attentionRows(2)[i].output[0]-2)<1e-12)
  }
  const padded=attention(true,true,0,true)
  assert.deepEqual(padded[0].weights,[0,0,0])
  assert.deepEqual(padded[0].output,[0,0])
  assert.deepEqual(padded[1].weights,[0,1,0])
  assert.deepEqual(padded[1].output,[0,8])
  const full=attention(false,true,5,true)
  assert.ok(full.every(row=>row.weights[0]===0 && row.weights[2]>0))
  const gap=pos=>Math.abs(wordOrder(true,pos).dog[0]-wordOrder(false,pos).dog[0])
  assert.ok(gap(false)<1e-12 && gap(true)>1)
})

test('state sensitivity agrees with central differences and the LSTM output gate only controls exposure',()=>{
  const inputs=[.2,-.1,.3]
  assert.ok(Math.abs(unroll(.8,.5,inputs)[2].h-.50392821)<1e-8)
  for (const w of [-2,-.5,0,.8,1.5,2]) for (const h of [0,.5,1]) {
    const run=x=>unroll(w,x,inputs).at(-1)
    const diff=(run(h+1e-6).h-run(h-1e-6).h)/2e-6
    assert.ok(Math.abs(run(h).sensitivity-diff)<1e-7)
  }
  assert.equal(unroll(2,0,[0,0,0])[2].sensitivity,8)
  assert.ok(Math.abs(memory(.9,0,0,10)[9].c-.9**10)<1e-12)
  assert.equal(memory(.9,0,0,10)[9].h,0)
  assert.equal(memory(0,1,1,1)[0].c,-.5)
})

test('the unscaled example concentrates with dimension while the scaled row stays fixed',()=>{
  let previous=Infinity
  for(let d=2;d<=1024;d*=2) {
    const [raw,scaled]=scalingComparison(d)
    assert.deepEqual(raw.scores,[-Math.sqrt(d),0,Math.sqrt(d)])
    assert.deepEqual(scaled.scores,[-1,0,1])
    for(const row of [raw,scaled]){
      assert.ok(row.weights.every(p=>p>0 && p<1))
      assert.ok(Math.abs(row.weights.reduce((a,b)=>a+b)-1)<1e-12)
    }
    assert.ok(Math.abs(scaled.weights[2]-.6652409558)<1e-9)
    assert.ok(Math.abs(scaled.entropy-.8323955818)<1e-9)
    assert.ok(raw.entropy>0 && raw.entropy<previous && raw.entropy<scaled.entropy)
    previous=raw.entropy
  }
  assert.ok(previous<1e-11)
})

test('sharing KV heads reduces stored projections without shrinking the query score matrix',()=>{
  for(const [heads,expected] of [[8,24],[4,12],[2,6],[1,3]]) {
    assert.deepEqual(budget(1024,heads),{matrix:16,cache:expected})
    assert.deepEqual(budget(2048,heads),{matrix:64,cache:2*expected})
  }
})

test('causal prefix invariance has an unmasked negative control and a NumPy baseline',()=>{
  const base=attention(true,true,0), shifted=attention(true,true,5)
  for(const i of [0,1]) {
    assert.notEqual(base[i].scores[2],shifted[i].scores[2])
    assert.deepEqual(base[i].scores.slice(0,i+1),shifted[i].scores.slice(0,i+1))
    assert.deepEqual(base[i].weights,shifted[i].weights)
    assert.deepEqual(base[i].output,shifted[i].output)
  }
  assert.notDeepEqual(base[2].output,shifted[2].output)
  assert.ok(Math.abs(base[1].output[0]-.6604769)<1e-7)
  assert.ok(Math.abs(base[2].output[1]-4)<1e-9)
  const before=attention(false,true,0), after=attention(false,true,5)
  const change=Math.max(...after.slice(0,2).flatMap(({output},i)=>
    output.map((x,j)=>Math.abs(x-before[i].output[j]))))
  assert.ok(Math.abs(change-11.44376354)<1e-7)
  for (const scale of [true,false]) for (const delta of [0,5]) {
    attention(true,scale,delta).forEach(({weights},i)=>{
      assert.ok(Math.abs(weights.reduce((a,b)=>a+b)-1)<1e-12)
      assert.ok(weights.slice(i+1).every(x=>x===0))
    })
  }
  assert.equal(headShape(8,32).divisor,8)
  assert.deepEqual(headShape(1,8),{depth:512,divisor:Math.sqrt(512),scores:64,params:1048576})
  assert.deepEqual(budget(1024),{matrix:16,cache:24})
  assert.deepEqual(budget(2048),{matrix:64,cache:48})
})

test('L11 counts data replicas and synchronizes corresponding gradients within each DP group',()=>{
  assert.match(distributed[0].detail.blocks.find(b=>b.math).text[0],/count only replicas/i)
  const [en,zh]=distributed[5].detail.blocks.find(b=>b.text[0].includes('FSDP')).text
  assert.match(en,/replicas process different examples/i)
  assert.match(en,/within each DP group/i)
  assert.match(zh,/不同副本处理不同样本/)
  assert.match(zh,/同一 DP 组内/)
  // Two data replicas, each split across four GPUs, still contribute just two batches.
  assert.equal(batch(2,8,1).global,16)
})

test('batch arithmetic and DDP reproduce the concatenated token mean, including an empty rank',()=>{
  assert.deepEqual(batch(8,4,3),{local:12,global:96})
  assert.deepEqual(batch(4,8,2),batch(4,4,4))
  for(let n=0;n<=8;n++) {
    const {rankMean,tokenMean,scaled}=tokenMeans(n)
    const tokens=[1,3,...Array(n).fill(8)]
    const reference=tokens.reduce((a,b)=>a+b,0)/tokens.length
    assert.equal(tokenMean,reference)
    assert.ok(Math.abs((scaled[0]+scaled[1])/2-reference)<1e-12)
    assert.equal(rankMean===reference,n===2)
  }
  assert.equal(tokenMeans(0).rankMean,null)
})

test('ring model distinguishes per-rank send volume and the visible communication tail',()=>{
  const single=ring(1,400,25,0)
  assert.equal(single.sent,0)
  assert.equal(single.step,40)
  const four=ring(4,400,25,0)
  assert.equal(four.sent,600)
  assert.equal(four.comm,24.03)
  assert.equal(four.step,64.03)
  assert.equal(ring(4,400,25,25).step,40)
  assert.equal(ring(4,400,5,40).step,120.03)
  assert.equal(ring(2,1,100,0).comm,.02)
})

test('persistent state counts and segment replay peaks respect the stated tensor layout',()=>{
  assert.deepEqual(stateMB(1,1),[16,16,16,16])
  assert.deepEqual(stateMB(1,4),[16,7,5.5,4])
  assert.deepEqual(stateMB(100,32),[1600,437.5,243.75,50])
  assert.deepEqual([1,2,4,8,16].map(k=>replay(16,k).peak),[16,9,7,9,16])
  assert.throws(()=>replay(16,3),RangeError)
})

test('pipeline runs each microbatch exactly once per stage after its predecessor',()=>{
  for(const p of [1,4,6]) for(const m of [1,4,12]) {
    const {rows,slots,utilization}=pipeline(p,m)
    assert.equal(rows.flat().filter(Boolean).length,p*m)
    assert.equal(rows[0].length,slots)
    assert.equal(rows.at(-1).at(-1),m)
    assert.equal(utilization,rows.flat().filter(Boolean).length/rows.flat().length)
    rows.forEach((row,i)=>{
      assert.deepEqual(row.filter(Boolean),Array.from({length:m},(_,j)=>j+1))
      if(i>0)assert.deepEqual(row.slice(1),rows[i-1].slice(0,-1))
    })
  }
})

test('embedding scatter adds repeats and caption perplexity uses all five valid targets',()=>{
  assert.deepEqual(embeddingGradient(2,3).gradient,[[0,0],[0,0],[4,1],[0,5]])
  assert.deepEqual(embeddingGradient(3,-4).gradient,[[0,0],[0,0],[1,2],[-4,4]])
  for(const current of [true,false]) assert.equal(captionMetrics(0,current).ppl,4)
  const {mean,ppl}=captionMetrics(4,false)
  assert.ok(Math.abs(ppl-1.0549469166662)<1e-10)
  assert.ok(Math.abs(captionMetrics(4,true).mean-mean-4*4/5)<1e-12)
  assert.ok(Math.abs(captionMetrics(4,true).ppl-25.88051708946)<1e-10)
  assert.ok(Math.abs(captionMetrics(4,true).sentenceMean-36.39042877132)<1e-10)
  for(const current of [true,false]) for(let gap=0;gap<=6;gap+=.5) {
    const {ppl,sentenceMean}=captionMetrics(gap,current)
    if(current && gap>0) assert.ok(sentenceMean>ppl)
    else assert.ok(Math.abs(sentenceMean-ppl)<1e-12)
  }
})

test('two queries read three regions, and a hidden value cannot change either output',()=>{
  for(const hide of [true,false]) {
    const base=crossAttention(hide,0)
    assert.equal(base.length,2)
    for(const [i,{weights,output}] of crossAttention(hide,6).entries()) {
      assert.equal(weights.length,3)
      assert.deepEqual(weights,base[i].weights)
      assert.ok(Math.abs(weights.reduce((a,b)=>a+b)-1)<1e-12)
      assert.equal(output[1],base[i].output[1])
      if(hide) {
        assert.equal(weights[2],0)
        assert.deepEqual(output,base[i].output)
      } else {
        assert.ok(Math.abs(weights[2]-.40111209)<1e-8)
        assert.ok(Math.abs(output[0]-base[i].output[0]-6*weights[2])<1e-12)
      }
    }
  }
})

test('sinusoidal channel pairs rotate at different rates and preserve offset dot products',()=>{
  const {left,right}=positionPair(0,1)
  assert.deepEqual(left,[0,1,0,1])
  assert.deepEqual(right,[Math.sin(1),Math.cos(1),Math.sin(.01),Math.cos(.01)])
  for(const t of [0,6,100]) for(const d of [0,2,20]) {
    assert.ok(Math.abs(positionPair(t,d).dot-Math.cos(d)-Math.cos(d/100))<1e-12)
  }
})
