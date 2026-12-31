import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import katex from 'katex'
import {steps,checks,readiness} from '../content/cs231n/l11/workshop.ts'
import {tinyCore,tinyEngineering} from '../content/cs231n/l11/workshopPractice.ts'
import {starter} from '../frontend/starter.ts'
import {chunkWeights,sampling,strategies,example,uniformWeights,schedule,groups,budget,vocab} from '../frontend/capstone/model.ts'
import {activeKey,mainKey,readStudy,writeStudy,updateProgress} from '../frontend/progress.ts'

test('each step has bilingual guidance, valid KaTeX and a separate check',()=>{
  const pair=([en,zh])=>{assert.match(en,/[a-z]/i);assert.match(zh,/\p{Script=Han}/u)}
  assert.equal(steps.length,8)
  assert.deepEqual([...tinyCore,...tinyEngineering].sort(),steps.map((_,i)=>i))
  assert.equal(readiness.length,6)
  readiness.forEach(pair)
  for(const [i,step] of steps.entries()){
    const q=checks[i]
    for(const p of [step.label,step.heading,step.intro,step.tip,q.ask,q.why])pair(p)
    for(const block of step.blocks){
      pair(block.text)
      if(block.math)katex.renderToString(block.math,{strict:'error',throwOnError:true,trust:false})
    }
    assert.equal(new Set(q.options).size,3)
    assert.equal(q.options.length,3)
    assert.ok(q.options[q.correct])
  }
})

test('exercise generation removes the solutions but preserves cell order and checks',()=>{
  const source=readFileSync(new URL('../content/cs231n/l11/tiny.py',import.meta.url),'utf8')
  const split=code=>code.trim().split(/^# %% /m).slice(1)
  const solved=split(source),exercises=split(starter(source))
  assert.equal(solved.length,6)
  const basic=readFileSync(new URL('../content/cs231n/l11/tiny_basic.py',import.meta.url),'utf8')
  assert.equal(3+split(basic).length,tinyCore.length)
  assert.doesNotMatch(starter(basic),/optimizer.step\(|return F.cross_entropy|\.argmax\(/)
  assert.equal(starter(source).match(/# TODO:/g).length,10)
  assert.equal(exercises.length,solved.length)
  for(const [i,cell] of exercises.entries()){
    assert.equal(cell.split('\n')[0],solved[i].split('\n')[0])
    assert.match(cell,/raise NotImplementedError/)
    assert.doesNotMatch(cell,/# END|# Task:/)
    assert.deepEqual(cell.match(/^\s*(?:assert |torch.testing.assert_close).*$/gm)?.map(s=>s.trim()),
      solved[i].match(/^\s*(?:assert |torch.testing.assert_close).*$/gm)?.map(s=>s.trim()))
  }
  assert.doesNotMatch(exercises.join(''),/return ids\[:, :-1\]|params = \(2 \* V|resumed_opt.load_state_dict/)
  assert.throws(()=>starter('# Task: broken\nreturn x'),/Unclosed/)
  assert.throws(()=>starter('# Task: broken\n# %% Next\n# END'),/crosses cells/)
  assert.throws(()=>starter('# END'),/Unmatched/)
})

test('prefix windows and masks prevent a future-token leak',()=>{
  assert.deepEqual(example('a'),{x:'aeafagah',y:'eafagaha'})
  for(const cue of vocab){
    const {x,y}=example(cue)
    assert.equal(x.slice(1),y.slice(0,-1))
    assert.equal(y.at(-1),cue)
  }
  for(let i=0;i<8;i++){
    const row=uniformWeights(i,true)
    assert.ok(row.slice(i+1).every(w=>w===0))
    assert.ok(Math.abs(row.reduce((a,b)=>a+b)-1)<1e-12)
    assert.equal(row[i],1/(i+1))
    assert.equal(uniformWeights(i,false)[7],1/8)
  }
})

test('schedule, uneven accumulation and resource counts agree with the CPU exercise',()=>{
  assert.equal(schedule(1),.002)
  assert.equal(schedule(5),.01)
  assert.ok(Math.abs(schedule(30)-.0075)<1e-12)
  assert.equal(schedule(80),0)
  for(let step=6;step<=80;step++)assert.ok(schedule(step)<schedule(step-1))
  assert.deepEqual(groups(3),[3,3,2])
  assert.deepEqual(groups(2),[2,2,2,2])
  for(let m=1;m<=8;m++)assert.equal(groups(m).reduce((a,b)=>a+b),8)
  assert.throws(()=>groups(0),RangeError)
  const full=budget(8,8),half=budget(8,4)
  assert.equal(full.params,17472)
  assert.equal(full.bytes,279552)
  assert.equal(full.flops,2260992)
  assert.equal(full.linear,2*half.linear)
  assert.equal(full.attention,4*half.attention)
  assert.equal(full.bytes,half.bytes)
})

test('both workshop switches retain flat names while the L11 chapter stays independent',()=>{
  const legacy={lesson:6,tab:'assignment',language:'zh',entries:{
    6:{torchOpen:true,torchSection:3,torchKnown:[1],torchAnswers:{0:0}},
    11:{note:'shared',l11Answers:{0:2},l11Section:8,chapters:{opaque:true}},
  }}
  const current=readStudy(legacy)
  assert.deepEqual(writeStudy(current),legacy)
  assert.equal(mainKey(11),'l11')
  assert.equal(activeKey(11,'assignment',current.entries[6]),'l11')
  current.entries[11]=updateProgress({...current.entries[11],capstoneOpen:true},'capstone',
    {section:0,answers:{},known:[2,5]})
  const raw=writeStudy(current)
  assert.deepEqual(raw.entries[6],legacy.entries[6])
  assert.deepEqual(raw.entries[11],{...legacy.entries[11],capstoneOpen:true,capstoneSection:0,
    capstoneAnswers:{},capstoneKnown:[2,5]})
  const restored=readStudy(raw)
  assert.equal(activeKey(6,'assignment',restored.entries[6]),'torch')
  assert.equal(activeKey(11,'assignment',restored.entries[11]),'capstone')
  for(const tab of ['lecture','concepts','visualizer','quiz','review'])
    assert.equal(activeKey(11,tab,restored.entries[11]),'l11')
})

test('right padding intersects the key mask with causality, even on discarded queries',()=>{
  for(const n of [1,3,8]) for(const causal of [false,true]) for(let i=0;i<8;i++){
    const w=uniformWeights(i,causal,n)
    assert.ok(Math.abs(w.reduce((a,b)=>a+b)-1)<1e-12)
    w.forEach((v,j)=>assert.equal(v>0,j<n && (!causal || j<=i)))
  }
  assert.throws(()=>uniformWeights(0,true,0),RangeError)
})

test('unequal token counts distinguish accumulation by tokens, samples and nonempty groups',()=>{
  const rows=chunkWeights(3,1,1)
  assert.deepEqual(rows.map(r=>r.tokens),[24,24,2])
  assert.deepEqual(rows.map(r=>r.byToken),[.48,.48,.04])
  assert.deepEqual(rows.map(r=>r.bySample),[.375,.375,.25])
  assert.deepEqual(rows.map(r=>r.equal),Array(3).fill(1/3))
  assert.deepEqual(chunkWeights(3,0,0).map(r=>r.byToken),[.5,.5,0])
  assert.throws(()=>chunkWeights(3,0,9),RangeError)
  for(let micro=1;micro<=8;micro++) for(const [a,b] of [[0,0],[1,5],[8,8]]) {
    const table=chunkWeights(micro,a,b)
    for(const key of ['equal','bySample','byToken']){
      assert.ok(Math.abs(table.reduce((sum,r)=>sum+r[key],0)-1)<1e-12)
      for(const r of table) assert.equal(r[key]===0,!r.tokens)
    }
    if(a===8 && b===8) for(const r of table) assert.equal(r.byToken,r.size/8)
  }
})

test('fixed seeded sampling matches the CPU notebook and includes the top-p crossing token',()=>{
  const expected=['aaaaaaaa','aabfaced','aabcabcc','aabeabcc']
  for(const [i,mode] of strategies.entries()) {
    const result=sampling(mode,1,3,.8)
    assert.equal(result.draws,expected[i])
    assert.ok(Math.abs(result.probs.reduce((a,b)=>a+b)-1)<1e-12)
    for(const c of result.draws) assert.ok(result.candidates.includes(c))
  }
  const full=sampling('Temperature',1,3,.8)
  assert.equal(sampling('Top-k',1,3,.8).candidates,'acb')
  assert.equal(sampling('Top-p',1,3,.8).candidates,'acbe')
  assert.ok(full.probs[0]+full.probs[1]+full.probs[2]<.8)
  assert.ok(full.probs[0]+full.probs[1]+full.probs[2]+full.probs[4]>=.8)
  assert.deepEqual(sampling('Top-k',1,8,.8),full)
  assert.deepEqual(sampling('Top-p',1,3,1),full)
  assert.equal(sampling('Top-p',1,3,.05).draws,expected[0])
  assert.ok(sampling('Temperature',.2,3,.8).probs[0]>full.probs[0])
  assert.throws(()=>sampling('Top-p',1,3,0),RangeError)
  assert.throws(()=>sampling('Top-k',1,0,1),RangeError)
  assert.throws(()=>sampling('Temperature',0,3,1),RangeError)
})
