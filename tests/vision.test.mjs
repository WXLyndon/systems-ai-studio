import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createServer} from 'vite'
import katex from 'katex'
import {lessons} from '../content/cs231n/lessons.ts'
import {slides,readings} from '../content/cs231n/resources.ts'
import {sections as l5} from '../content/cs231n/l5/sections.ts'
import {sections as l6} from '../content/cs231n/l6/sections.ts'
import {questions as q5,cards as c5} from '../content/cs231n/l5/practice.ts'
import {questions as q6,cards as c6} from '../content/cs231n/l6/practice.ts'
import {basics,walkthrough} from '../content/cs231n/l6/firstRun.ts'
import {steps,checks} from '../content/cs231n/l6/workshop.ts'
import {stripeFeatures,channelResponses,inputGradient,square,pixels,convolve,kernels,pool,field,costs,normalization,initial,residual,normBackward,dropout,classReport} from '../frontend/cnn/model.ts'
import {starter} from '../frontend/starter.ts'
import {readStudy,writeStudy,updateProgress} from '../frontend/progress.ts'

test('Q4 normalizes true rows and predicted columns separately and averages F1 over the fixed class list',()=>{
  const counts=[[8,2,0],[1,5,2],[0,1,3]]
  const {byRow,byColumn,metrics,macroF1,accuracy}=classReport(counts)
  assert.equal(byRow[0][1],.2)
  assert.equal(byColumn[0][1],.25)
  assert.deepEqual(metrics,[[8/9,.8,16/19],[5/8,5/8,5/8],[.6,.75,2/3]])
  assert.equal(macroF1,(16/19+5/8+2/3)/3)
  assert.equal(accuracy,16/22)
  const sparse=classReport([[1,1,0],[0,0,0],[0,0,0]])
  assert.deepEqual(sparse.byRow[1],[0,0,0])
  assert.deepEqual(sparse.byColumn.map(row=>row[2]),[0,0,0])
  assert.deepEqual(sparse.metrics,[[1,.5,2/3],[0,0,0],[0,0,0]])
  assert.equal(sparse.macroF1,2/9)
})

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

test('one upstream gradient reaches only its normalization group and matches central differences',()=>{
  const groups={BN:[[0,1,4,5],[2,3,6,7]],LN:[[0,1,2,3],[4,5,6,7]]}
  for(const mode of ['BN','LN']) for(let source=0;source<8;source++) for(const dy of [-2,0,1]) {
    const {input,dx,dgamma,dbeta}=normBackward(mode,source,dy)
    const group=groups[mode].find(g=>g.includes(source))
    const x=input.flat()
    function loss(values,scale=1,bias=0) {
      const mean=group.reduce((sum,i)=>sum+values[i],0)/4
      const variance=group.reduce((sum,i)=>sum+(values[i]-mean)**2,0)/4
      return dy*(scale*(values[source]-mean)/Math.sqrt(variance+1e-5)+bias)
    }
    function check(grad,f) {
      const h=1e-5
      assert.ok(Math.abs(grad-(f(h)-f(-h))/(2*h))<1e-8)
    }
    dx.flat().forEach((grad,i)=>{
      check(grad,h=>loss(x.with(i,x[i]+h)))
      if(!group.includes(i)) assert.equal(grad,0)
    })
    assert.ok(Math.abs(dx.flat().reduce((a,b)=>a+b))<1e-12)
    check(dgamma,h=>loss(x,1+h))
    check(dbeta,h=>loss(x,1,h))
  }
})

test('inverted dropout shares a mask across passes, preserves expectations and bypasses eval',()=>{
  const x=[1,2,3,4], dy=[1,-1,2,-2], draws=[.8,.1,.6,.2]
  assert.deepEqual(dropout(x,dy,draws,.5,true),{scale:2,mask:[1,0,1,0],y:[2,0,6,0],dx:[2,0,4,0]})
  const identity={scale:1,mask:[1,1,1,1],y:x,dx:dy}
  assert.deepEqual(dropout(x,dy,draws,0,true),identity)
  assert.deepEqual(dropout(x,dy,draws,.9,false),identity)
  for(const p of [.1,.5,.9]) {
    const draws=Array.from({length:10},(_,i)=>dropout([3],[-2],[i/10],p,true))
    for(const [key,expected] of [['y',3],['dx',-2]]) {
      assert.ok(Math.abs(draws.reduce((sum,d)=>sum+d[key][0],0)/10-expected)<1e-10)
    }
  }
  assert.throws(()=>dropout(x,dy,draws,1,true),RangeError)
  assert.throws(()=>dropout(x,dy,[],.5,true),RangeError)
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
  for (const [id,sections,questions,cards,size] of [[5,l5,q5,c5,8],[6,l6,q6,c6,10],[0,steps,checks,[],7]]) {
    assert.equal(sections.length,size)
    assert.equal(questions.length,sections.length)
    if(id){
      const quiz=lessons.find(l=>l.id===id).quiz
      assert.deepEqual(questions[0].ask,quiz.ask)
      assert.deepEqual(questions[0].options,quiz.choices)
      assert.equal(questions[0].correct,quiz.correct)
      assert.equal(cards.length,sections.length)
    }
    for (const s of sections) {
      if(s.optional) pair(s.optional.title)
      if(s.detail) pair(s.detail.title)
      for (const p of [s.heading,s.intro,s.tip]) pair(p)
      for (const b of [...s.blocks,...s.detail?.blocks??[]]) {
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

test('the AMP guide weights microbatch means before backward and unscales once per update',()=>{
  const counts=[8,8,2]
  const total=counts.reduce((n,x)=>n+x)
  for(const language of [0,1]) {
    const blocks=steps[6].blocks.map(b=>b.text[language])
    const weights=blocks.find(text=>text.includes('1/A'))
    assert.ok(weights,'equal counts require a weight of 1/A')
    assert.match(weights,language===0?/valid tokens/i:/有效词元/)
    const fractions=[...weights.matchAll(/(\d+)\/(\d+)/g)].map(([,n,d])=>Number(n)/Number(d))
    assert.deepEqual(fractions,counts.map(n=>n/total))
    const text=blocks.join(' ')
    assert.match(text,language===0?/scale fixed/i:/缩放倍数保持不变/)
    assert.match(text,/opt\.zero_grad\(\).*scaler\.scale\(weight \* loss\)\.backward\(\).*scaler\.unscale_\(opt\).*(clip|裁剪).*scaler\.step\(opt\).*scaler\.update\(\)/)
    assert.doesNotMatch(text,/scaler\.scale\(loss\)\.backward/)
  }
})

test('basic steps use the first four checks and trace real lines from the runnable notebook',()=>{
  const python=name=>readFileSync(new URL('../content/cs231n/l6/'+name+'.py',import.meta.url),'utf8')
  const first=python('first_run'), cifar=python('cifar')
  const cells=first.trim().split(/^# %% /m).slice(1)
  assert.equal(cells.length,4)
  assert.equal(basics.length,cells.length)
  assert.equal(walkthrough.length,cells.length)
  assert.deepEqual(checks.slice(0,4).map(q=>q.correct),[1,0,2,1])
  for(const [i,cell] of cells.entries()) {
    const step=basics[i]
    for(const pair of [step.heading,step.tip,step.intro,...walkthrough[i].map(t=>t.explain)]) {
      assert.match(pair[0],/[a-z]/i)
      assert.match(pair[1],/\p{Script=Han}/u)
    }
    for(const t of walkthrough[i])
      assert.equal(cell.split('\n').filter(line=>line.trim().startsWith(t.line)).length,1,t.line)
  }
  for(const [source,count] of [[first,5],[cifar,3]]) {
    const practice=starter(source)
    assert.equal(practice.match(/raise NotImplementedError/g).length,count)
    assert.doesNotMatch(practice,/nn\.Conv2d\(|\.backward\(\)|^ +opt\.step\(\)/m)
    assert.match(practice,/torch\.testing\.assert_close/)
    assert.doesNotMatch(practice,/# END|# Task:/)
  }
})

test('the seven workshop cells retain checks but replace all ten implementations in the exercise',()=>{
  const source=readFileSync(new URL('../content/cs231n/l6/workshop.py',import.meta.url),'utf8')
  const cells=s=>s.trim().split(/^# %% /m).slice(1)
  const solved=cells(source), exercises=cells(starter(source))
  assert.equal(solved.length,steps.length)
  assert.equal(exercises.length,solved.length)
  assert.deepEqual(exercises.map(s=>s.match(/# TODO:/g).length),[1,1,1,2,1,3,1])
  for(const [i,cell] of exercises.entries()) {
    assert.equal(cell.split('\n')[0],solved[i].split('\n')[0])
    assert.doesNotMatch(cell,/# END|# Task:/)
    const checks=s=>s.split('\n').filter(line=>/^ *(assert |torch.testing.assert_close)/.test(line))
    assert.ok(checks(cell).length>0)
    assert.deepEqual(checks(cell),checks(solved[i]))
    const tasks=solved[i].matchAll(/^ *# Task: .+\n([\s\S]*?)^ *# END/gm)
    for(const [,answer] of tasks) assert.ok(!cell.includes(answer))
    assert.equal(cell.match(/raise NotImplementedError/g).length,cell.match(/# TODO:/g).length)
  }
})

test('a completed eight-question L6 backup needs only the new answers and retains workshop progress',async()=>{
  const vite=await createServer({configFile:false,envDir:false,server:{middlewareMode:true,ws:false,watch:null},
    optimizeDeps:{noDiscovery:true}})
  try {
    const {completed}=await vite.ssrLoadModule('/frontend/journal.ts')
    const lesson=lessons.find(l=>l.id===6)
    const old={l6Section:7,l6Answers:{0:2,1:0,2:1,3:2,4:0,5:2,6:1,7:0},l6Known:[0,1,2,3,4,5,6,7],
      torchSection:4,torchAnswers:{0:1,1:0,2:2,3:1,4:0},torchKnown:[0,1,2,3,4],note:'shared'}
    const raw={lesson:6,language:'zh',tab:'quiz',entries:{6:old}}
    const study=readStudy(raw)
    assert.deepEqual(writeStudy(study),raw)
    for(const i of old.torchKnown) assert.equal(checks[i].correct,old.torchAnswers[i])
    const passed=()=>completed(study.entries[6],lesson)[4]
    assert.equal(passed(),false)
    for(const i of [8,9]) {
      const entry=study.entries[6]
      study.entries[6]=updateProgress(entry,'l6',{answers:{...entry.chapters.l6.answers,[i]:q6[i].correct}})
      assert.equal(passed(),i===9)
    }
    assert.deepEqual(writeStudy(study).entries[6],{...old,l6Answers:{...old.l6Answers,8:1,9:2}})
  } finally {
    await vite.close()
  }
})

test('input gradients match central differences for all 25 pixels, both strides and both padding widths',()=>{
  // Differentiate the forward loss independently. Asymmetry exposes accidental kernel flips.
  for(const kernel of [kernels[0],[[1,-2,3],[0,1,2],[-1,0,4]]]){
    const weights=kernel.flat()
    for(const stride of [1,2]) for(const pad of [0,1]){
      const {input,side}=convolve(kernel,stride,pad)
      for(const dy of [square(side,()=>1),square(side,(i,j)=>j-i)]){
        const {dx,paths}=inputGradient(kernel,stride,pad,dy)
        function loss(r,c,epsilon){
          const x=input.map(row=>row.slice())
          x[r+pad][c+pad]+=epsilon
          let sum=0
          for(let i=0;i<side;i++) for(let j=0;j<side;j++){
            const patch=x.slice(i*stride,i*stride+3).flatMap(row=>row.slice(j*stride,j*stride+3))
            sum+=dy[i][j]*patch.reduce((a,b,k)=>a+b*weights[k],0)
          }
          return sum
        }
        assert.equal(dx.length,pixels.length)
        for(let r=0;r<5;r++) for(let c=0;c<5;c++){
          const numeric=(loss(r,c,1e-5)-loss(r,c,-1e-5))/2e-5
          assert.ok(Math.abs(dx[r][c]-numeric)<1e-7)
          assert.equal(new Set(paths[r][c].map(t=>t.i*side+t.j)).size,paths[r][c].length)
        }
      }
    }
  }
  const {paths,dx}=inputGradient(kernels[0],1,0,square(3,(i,j)=>j-i))
  assert.equal(paths[0][0].length,1)
  assert.equal(paths[2][2].length,9)
  assert.deepEqual(paths[2][2].map(t=>t.weight),[1,0,-1,1,0,-1,1,0,-1])
  assert.equal(dx[2][2],-6)
  assert.equal(inputGradient(kernels[0],1,0,square(3,()=>1)).dx[2][2],0)
})

test('shared edge filters follow shifts and require both boundaries for a narrow stripe',()=>{
  for(const [name,rise,fall,expected] of [['stripe',[1],[3],[1]],['edge',[1],[],[]],
    ['wide',[1],[4],[]],['texture',[1,5,9],[3,7,11],[1,5,9]]]) {
    for(const shift of [false,true]){
      const maps=stripeFeatures(name,shift)
      for(const [key,on] of [['rise',rise],['fall',fall],['stripe',expected]]){
        assert.deepEqual(maps[key].flatMap((v,i)=>v?[i]:[]),on.map(i=>i+Number(shift)))
      }
    }
  }
  for(const [rgb,all,contrast] of [[[1,0,0],3,3],[[1,1,0],6,0],[[1,1,1],9,0]]){
    const result=channelResponses(rgb)
    assert.deepEqual([result.all,result.contrast],[all,contrast])
  }
})

test('CNN recap links stay on the studied path and give a bilingual self-check',async()=>{
  for(const [id,sections] of [[5,l5],[6,l6]]){
    const {path}=await import('../content/cs231n/l'+id+'/path.ts')
    assert.equal(path.checks.length,5)
    for(const {section} of path.checks) assert.ok(sections[section-1] && !sections[section-1].optional)
    for(const [en,zh] of [path.goal,...path.flow,path.recall,path.next,...path.checks.flatMap(q=>[q.question,q.answer]),
      ...path.summary.flatMap(s=>[s.term,s.text])]){
      assert.match(en,/[A-Za-z]/)
      assert.match(zh,/\p{Script=Han}/u)
    }
  }
})
