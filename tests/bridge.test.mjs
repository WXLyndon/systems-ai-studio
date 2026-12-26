import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import katex from 'katex'
import {topics} from '../content/cs231n/l11/bridge.ts'
import {bpeRounds,gateComparison,normalizePair,rotation,tokenCost} from '../frontend/capstone/bridgeModel.ts'
import {lowPrecision,roofline} from '../frontend/l11/model.ts'

test('the Roofline ceiling changes regimes and is consistent with the slower time floor',()=>{
  for(const [n,bw,limit] of [[192,1000,64],[192,500,32],[384,1000,128],[768,1000,128]]) {
    const r=roofline(n,bw)
    assert.equal(r.intensity,n/3)
    assert.equal(r.limit,limit)
    assert.equal(r.ridge,128000/bw)
    assert.ok(Math.abs(r.work/Math.max(r.compute,r.transfer)/1e6-limit)<1e-10)
  }
  assert.equal(roofline(384,1000).compute,roofline(384,1000).transfer)
  assert.equal(roofline(768,1000).compute,8*roofline(384,1000).compute)
})

test('reduced precision handles ties, subnormals, overflow and loss scaling before rounding',()=>{
  const half=x=>lowPrecision(x,'FP16'),bf=x=>lowPrecision(x,'BF16')
  assert.equal(half(65504),65504)
  assert.equal(half(65520),Infinity)
  assert.equal(half(-1e5),-Infinity)
  assert.equal(bf(1e5),99840)
  assert.equal(bf(1.001),1)
  assert.equal(half(1.001),1+2**-10)
  assert.equal(bf(1+2**-8),1)
  assert.equal(bf(1+3*2**-8),1+2**-6)
  assert.equal(half(2**-25),0)
  assert.equal(half(3*2**-25),2**-23)
  assert.equal(bf(2**-133),2**-133)
  assert.equal(half(1e-8)*65536,0)
  assert.ok(Math.abs(half(1e-8*65536)/65536-1e-8)<1e-11)
  assert.equal(half(65536),Infinity)
})

test('optional bridge pairs each CPU cell with a bilingual explanation and reasoning check',()=>{
  const source=readFileSync(new URL('../content/cs231n/l11/bridge.py',import.meta.url),'utf8')
  assert.deepEqual(source.match(/^# %% .+/gm).map(line=>line.slice(5).split(' · ')[0]),['Byte pairs','RMSNorm','RoPE','SwiGLU'])
  assert.deepEqual(topics.map(t=>t.label[0]),['BPE','RMSNorm','RoPE','SwiGLU'])
  for(const t of topics) {
    for(const [en,zh] of [t.heading,t.intro,...t.blocks.map(b=>b.text),t.tip,t.answer]){
      assert.match(en,/[a-z]/i)
      assert.match(zh,/\p{Script=Han}/u)
    }
    for(const {math} of t.blocks) if(math) katex.renderToString(math,{strict:'error',throwOnError:true,trust:false})
  }
})

test('BPE tie breaks, nonoverlap and boundaries preserve every byte',()=>{
  const rounds=bpeRounds('banana')
  assert.deepEqual(rounds.map(r=>r.tokens.join('|')),['b|a|n|a|n|a','b|a|na|na','b|a|nana','ba|nana','banana'])
  assert.deepEqual(rounds.map(r=>r.count),[2,1,1,1,0])
  assert.equal(rounds[0].next,'n + a')
  const overlap=bpeRounds('aaa')
  assert.equal(overlap[0].count,2)
  assert.deepEqual(overlap[1].tokens,['aa','a'])
  assert.throws(()=>bpeRounds('猫'),RangeError)
  assert.throws(()=>bpeRounds(''),RangeError)
})

test('merges and table tying change distinct costs for the same two pieces',()=>{
  assert.deepEqual(tokenCost(256,12,false),{params:16384,head:196608,attention:36864,cache:3072})
  assert.deepEqual(tokenCost(257,8,false),{params:16448,head:131584,attention:16384,cache:2048})
  assert.deepEqual(tokenCost(257,8,true),{params:8224,head:131584,attention:16384,cache:2048})
  const base=tokenCost(256,12,false)
  assert.deepEqual(tokenCost(512,12,false),{...base,params:base.params*2,head:base.head*2})
})

test('centering removes shifts while RMSNorm retains a constant nonzero input',()=>{
  const a=normalizePair(0,1), b=normalizePair(2,1)
  assert.deepEqual(a.rms,a.ln)
  assert.deepEqual(b.ln,a.ln)
  assert.notDeepEqual(b.rms,a.rms)
  const flat=normalizePair(3,0)
  assert.deepEqual(flat.ln,[0,0,0,0])
  assert.ok(flat.rms.every(v=>v>.99999 && v<1))
  assert.deepEqual(normalizePair(0,0).rms,[0,0,0,0])
})

test('rotary scores preserve lengths and depend on relative position at both frequencies',()=>{
  for(const w of [1,.01]) for(let m=0;m<=16;m++) for(let n=0;n<=16;n++){
    const {q,k,dot}=rotation(m,n,w)
    assert.ok(Math.abs(Math.hypot(...q)-1)<1e-12 && Math.abs(Math.hypot(...k)-1)<1e-12)
    assert.ok(Math.abs(dot-Math.sin((m-n)*w))<1e-12)
  }
})

test('SwiGLU multiplies projected values and uses three matrices per block',()=>{
  const a=gateComparison(-1,2,43)
  assert.equal(a.product,-2/(1+Math.E))
  assert.equal(gateComparison(0,4,43).product,0)
  assert.equal(a.geluParams,4096)
  assert.equal(a.gatedParams,4128)
  for(const h of [42,44,64]) assert.ok(Math.abs(gateComparison(-1,2,h).gatedParams-4096)>32)
})
