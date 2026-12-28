import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import katex from 'katex'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { steps, checks, cards, when } from '../content/cs231n/l2/workshop.ts'
import { activeKey, readStudy, updateProgress, writeStudy } from '../frontend/progress.ts'
import { coin, losses, labels, information, metrics, initialization,
  signals, preprocess, stopping } from '../frontend/foundations/model.ts'

const near=(actual,expected,tolerance=1e-11)=>
  assert.ok(Math.abs(actual-expected)<tolerance,actual+' vs '+expected)

test('each foundations step has bilingual materials, valid math and its own notebook cell',()=>{
  const source=readFileSync(new URL('../content/cs231n/l2/foundations.py',import.meta.url),'utf8')
  const cells=source.split(/^# %% /m).slice(1)
  for(const list of [steps,checks,cards,when,cells])assert.equal(list.length,8)
  for(const [i,s] of steps.entries()){
    const q=checks[i]
    for(const [en,zh] of [s.label,s.heading,s.intro,s.tip,when[i],cards[i].front,cards[i].back,
      q.ask,q.why,...s.blocks.map(b=>b.text)]){
      assert.match(en,/[a-z]/i)
      assert.match(zh,/\p{Script=Han}/u)
    }
    for(const block of s.blocks)katex.renderToString(block.math,{strict:'error',trust:false,throwOnError:true})
    assert.equal(new Set(q.options).size,3)
    assert.ok(q.options[q.correct])
    assert.match(cells[i],/assert/)
  }
})

test('each workshop opens with one activity and recall front, optional code closed and correct probability widths',async()=>{
  const vite=await createServer({configFile:false,envDir:false,server:{middlewareMode:true,ws:false,watch:null},
    optimizeDeps:{noDiscovery:true}})
  try {
    const {default:Page}=await vite.ssrLoadModule('/frontend/foundations/Foundations.tsx')
    for(const [section,card] of cards.entries()){
      const html=renderToStaticMarkup(createElement(Page,{lesson:{id:2},progress:{section},language:'en'}))
      assert.ok(html.includes('Optional · Check in Python'))
      assert.ok(!html.includes('class="code-cell"'))
      for(const cls of ['l4-board study-lab','l4-board recall']){
        assert.equal(html.split('class="'+cls+'"').length-1,1)
      }
      assert.ok(html.includes(card.front[0]))
      assert.ok(!html.includes(card.back[0]))
      if(section===2){
        const bars=Array.from(html.matchAll(/<b style="width:([0-9.]+)%"/g),m=>Number(m[1]))
        assert.equal(bars.length,4)
        near(bars[0],100/(1+Math.exp(-2)))
        near(bars[2]+bars[3],100)
      }
    }
  } finally {
    await vite.close()
  }
})

test('workshop excerpts follow the selected language and keep each formula once',async()=>{
  const vite=await createServer({configFile:false,envDir:false,server:{middlewareMode:true,ws:false,watch:null},
    optimizeDeps:{noDiscovery:true}})
  try {
    const {notes}=await vite.ssrLoadModule('/frontend/Workshop.tsx')
    for(const lesson of [2,6,11]){
      const {steps}=await import('../content/cs231n/l'+lesson+'/workshop.ts')
      for(const step of steps){
        for(const language of ['en','zh','stack','split']){
          const lines=notes(step,true,language).split('\n\n')
          for(const [en,zh] of [step.heading,step.intro,...step.blocks.map(b=>b.text),step.tip]){
            assert.equal(lines.includes(en),language!=='zh')
            assert.equal(lines.includes(zh),language!=='en')
          }
          const formulas=step.blocks.filter(b=>b.math).map(b=>'$$'+b.math+'$$')
          assert.deepEqual(lines.filter(line=>line.startsWith('$$')),formulas)
        }
        assert.equal(notes(step,true),notes(step,true,'split'))
      }
    }
  } finally {
    await vite.close()
  }
})

test('L2 notes and legacy quiz survive switching between all three workshops',()=>{
  const raw={lesson:2,tab:'assignment',language:'zh',entries:{
    2:{l2Section:9,l2Answers:{9:1},l2Known:[0,9],note:'shared',answer:0},
    6:{torchOpen:true,torchSection:4,torchKnown:[1]},11:{capstoneOpen:true,capstoneSection:5},
  }}
  const study=readStudy(raw)
  const e=study.entries[2]
  assert.equal(activeKey(2,'assignment',e),'l2')
  const updated=updateProgress({...e,foundationsOpen:true},'foundations',{section:7,answers:{7:2},known:[7]})
  const saved=writeStudy({...study,entries:{...study.entries,2:updated}})
  assert.deepEqual(saved.entries,{...raw.entries,2:{...raw.entries[2],foundationsOpen:true,
    foundationsSection:7,foundationsAnswers:{7:2},foundationsKnown:[7]}})
  const restored=readStudy(saved).entries
  for(const [id,key] of [[2,'foundations'],[6,'torch'],[11,'capstone']])
    assert.equal(activeKey(id,'assignment',restored[id]),key)
  for(const tab of ['concepts','quiz','review','lecture','visualizer'])
    assert.equal(activeKey(2,tab,restored[2]),'l2')
  assert.deepEqual(writeStudy(study),raw)
})

test('ordered coin likelihood peaks at the empirical fraction, with impossible endpoints',()=>{
  const grid=Array.from({length:101},(_,i)=>coin(i/100).likelihood)
  assert.equal(grid.indexOf(Math.max(...grid)),75)
  assert.equal(grid[75],27/256)
  assert.equal(grid[0]+grid[100],0)
  assert.equal(coin(.75).variance,3/16)
})

test('squared, absolute and Huber gradients agree with central differences including the joins',()=>{
  for(const d of [.5,1,2])for(const r of [-4,-d,0,d,4]){
    const h=1e-6
    const plus=losses(r+h,d).value,minus=losses(r-h,d).value
    losses(r,d).gradient.forEach((v,i)=>near(v,(plus[i]-minus[i])/(2*h),1e-6))
  }
  assert.deepEqual(losses(-4).value,[16,4,3.5])
  assert.deepEqual(losses(-4).gradient,[-8,-1,-1])
})

test('exclusive CE is shift invariant and extreme logits give finite fused losses',()=>{
  const a=labels(2,1), b=labels(1002,1001)
  near(a.ce,b.ce)
  near(a.bce,.4401896985611954)
  near(a.ce,.31326168751822286)
  assert.deepEqual(labels(-1000,1000),{independent:[0,1],exclusive:[0,1],ce:2000,bce:1000})
  assert.deepEqual(labels(4,4).exclusive,[.5,.5])
  assert.ok(labels(4,4).independent.every(v=>v>.98))
})

test('KL uses the source support in each direction, including matching zero masses',()=>{
  const {entropy,ce,kl,reverse}=information(.75,.5)
  near(ce,Math.LN2)
  near(entropy+kl,ce)
  near(kl,.13081203594113697)
  near(reverse,.1438410362258905)
  for(const p of [0,1,.3])assert.equal(information(p,p).kl,0)
  assert.equal(information(1,.5).reverse,Infinity)
  assert.equal(information(1,0).kl,Infinity)
})

test('threshold ties are positive and equal accuracy can mask different costs',()=>{
  const low=metrics(.7),high=metrics(.9)
  assert.deepEqual(low,{tp:2,fp:1,fn:0,tn:7,accuracy:.9,precision:2/3,recall:1,f1:.8})
  assert.equal(high.accuracy,low.accuracy)
  assert.equal(5*high.fn+high.fp,5)
  assert.equal(metrics(1).precision,null)
  assert.equal(metrics(1).f1,0)
  assert.equal(metrics(0).fp,8)
})

test('sampled weight variances and the ReLU trace match independent NumPy and PyTorch CPU runs',()=>{
  near(initialization(2,64,32).observed,.02118698705945858)
  near(initialization(3,64,32).observed,.03178048058918788)
  assert.equal(initialization(3,64,128).variance,1/32)
  const reference=[[0,0],[5.4790373029085045e-12,9.683085823945336e-12],
    [.05225217154415611,.09234510253854122],[.8360347447064971,1.4775216406166582]]
  for(const [method,[x,g]] of reference.entries()){
    const {forward,backward}=signals(method,8)
    near(forward[8],x,Math.max(1e-22,x*1e-10))
    near(backward[0],g,Math.max(1e-22,g*1e-10))
    for(const depth of [1,12]){
      const trace=signals(method,depth)
      near(trace.forward[0],forward[0])
      near(trace.backward[depth],backward[8])
      assert.ok([...trace.forward,...trace.backward].every(Number.isFinite))
    }
  }
})

test('augmentation leaves held-out normalization untouched and stopping never sees future minima',()=>{
  const original=preprocess(false),flipped=preprocess(true)
  near(original.heldOut,6/Math.sqrt(5))
  assert.equal(flipped.heldOut,original.heldOut)
  assert.deepEqual(flipped.image,[1,0,3,2].map(i=>original.image[i]))
  assert.deepEqual(stopping(2),{best:3,stop:5})
  assert.deepEqual(stopping(3),{best:6,stop:9})
  assert.deepEqual(stopping(4),{best:6,stop:null})
})
