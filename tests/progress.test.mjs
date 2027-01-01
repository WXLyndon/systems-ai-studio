import test from 'node:test'
import assert from 'node:assert/strict'
import registry from '../content/cs231n/registry.json' with {type:'json'}
import {groups,lessons} from '../content/cs231n/lessons.ts'
import {activeKey,mainKey,readStudy,writeStudy,updateProgress,workshopFor} from '../frontend/progress.ts'
import {labeledOptions,quizOptions} from '../frontend/quizOptions.ts'

test('a full-only PyTorch step cannot leave an advanced cursor on the basic route',()=>{
  for(const torchExtended of [false,undefined]) for(const torchSection of [4,5,6]) {
    for(const torchOther of [0,3,4,5,6]) {
      const position={torchOther,tab:'concepts',sections:[1]}
      if(torchExtended!==undefined) position.torchExtended=torchExtended
      const stored={lesson:6,tab:'assignment',language:'zh',learningPath:{lessons:{6:position}},
        entries:{6:{torchOpen:true,torchSection,torchAnswers:{4:0},torchKnown:[4],note:'keep'}}}
      const original=structuredClone(stored)
      const result=writeStudy(readStudy(stored))
      assert.deepEqual(stored,original)
      assert.deepEqual(result.entries,original.entries)
      const expected=torchOther<4?position:{...position,torchExtended:true,torchOther:0}
      assert.deepEqual(result.learningPath.lessons[6],expected)
      assert.deepEqual(writeStudy(readStudy(result)),result)
    }
  }
  for(const position of [{torchExtended:false,torchOther:6},{torchExtended:true,torchOther:3}]) {
    const stored={lesson:6,tab:'assignment',language:'zh',learningPath:{lessons:{6:position}},entries:{6:{torchSection:2}}}
    assert.deepEqual(writeStudy(readStudy(stored)),stored)
  }
})

test('catalog order, lecture IDs and chapter sizes match the course materials',async()=>{
  const ids=groups.flatMap(g=>g.ids)
  assert.deepEqual(ids,lessons.map(l=>l.id))
  assert.equal(new Set(ids).size,ids.length)
  assert.ok(ids.includes(registry.defaultLesson))
  assert.equal(registry.course,'cs231n')
  assert.ok(groups.every(group=>group.name.length===2 && group.name.every(Boolean)))
  for (const [key,spec] of Object.entries(registry.chapters)) {
    assert.ok(ids.includes(spec.lesson))
    if (spec.workshop) {
      const workshop=workshopFor(spec.lesson)
      assert.equal(key,workshop.key)
      assert.equal(activeKey(spec.lesson,'assignment',{[workshop.open]:true}),key)
      const {steps,checks}=await import('../content/cs231n/l'+spec.lesson+'/workshop.ts')
      assert.equal(spec.size,steps.length)
      assert.equal(spec.size,checks.length)
      assert.notEqual(mainKey(spec.lesson),key)
      continue
    }
    assert.equal(mainKey(spec.lesson),key)
    const [{sections},{questions,cards}]=await Promise.all([
      import('../content/cs231n/'+key+'/sections.ts'),
      import('../content/cs231n/'+key+'/practice.ts'),
    ])
    assert.deepEqual([sections.length,questions.length,cards.length],Array(3).fill(spec.size))
    assert.ok(questions.every(q=>q.options.length===3))
  }
})

function hasCycle(positions,period) {
  return positions.length>=2*period && positions.slice(period).every((value,i)=>value===positions[i])
}

test('short quizzes need two complete cycles before a repeated pattern counts',()=>{
  for (const period of [1,2,3]) {
    const cycle=[0,1,2].slice(0,period)
    const twice=[...cycle,...cycle]
    assert.equal(hasCycle(cycle,period),false)
    assert.equal(hasCycle(twice.slice(0,-1),period),false)
    assert.equal(hasCycle(twice,period),true)
    assert.equal(hasCycle([...twice,0],period),true)
    assert.equal(hasCycle([...twice,1],period),false)
  }
})

test('chapter keys distinguish the first five option permutations even with identical choices',()=>{
  const prefixes=new Map()
  for (const key of Object.keys(registry.chapters)) {
    const prefix=Array.from({length:5},(_,i)=>
      quizOptions(key,i,['one','two','three']).choices.map(c=>c.index).join('')).join(' ')
    assert.ok(!prefixes.has(prefix),key+' uses the same orders as '+prefixes.get(prefix))
    prefixes.set(prefix,key)
  }
})

test('quiz display breaks short answer cycles and preserves the original choice indices',async()=>{
  for (const [key,{lesson,workshop}] of Object.entries(registry.chapters)) {
    const bank=await import('../content/cs231n/l'+lesson+'/'+(workshop?'workshop':'practice')+'.ts')
    const questions=workshop?bank.checks:bank.questions
    const positions=questions.map(({options,correct},i)=>{
      const original=[...options]
      const {choices,lines}=quizOptions(key,i,options)
      assert.deepEqual(options,original)
      assert.deepEqual(quizOptions(key,i,original),{choices,lines})
      assert.deepEqual(choices.map(c=>c.index).sort(),[0,1,2])
      assert.deepEqual(choices.map(c=>c.label),['A','B','C'])
      for (const {index,text} of choices) assert.equal(text,original[index])
      assert.deepEqual(lines,choices.map(c=>c.label+'. '+c.text))
      return choices.findIndex(c=>c.index===correct)
    })
    for (const period of [1,2,3]) {
      assert.equal(hasCycle(positions,period),false,key+' repeats every '+period)
    }
  }
})

test('single-question lessons label the original choices without changing stored answers',()=>{
  for (const {quiz} of lessons.filter(l=>!mainKey(l.id))) {
    const {choices,lines}=labeledOptions(quiz.choices)
    assert.deepEqual(choices.map(c=>c.index),[0,1,2])
    assert.deepEqual(lines,quiz.choices.map((text,i)=>'ABC'[i]+'. '+text))
    assert.equal(choices[quiz.correct].text,quiz.choices[quiz.correct])
  }
})

test('every registered chapter round-trips old progress including zeros and empty answers',()=>{
  const raw={lesson:2,tab:'concepts',language:'zh',entries:{
    1:{answer:0,watched:true},2:{note:'keep',favorite:true,answer:1},
    9:{note:'archived',l9Section:2},13:{futureField:{x:1}},
  }}
  for (const [key,{lesson,size}] of Object.entries(registry.chapters)) {
    Object.assign(raw.entries[lesson]??={},{
      [key+'Section']:0,[key+'Answers']:{0:0,[size-1]:1},[key+'Known']:[size-1,0],
    })
  }
  const original=structuredClone(raw)
  const study=readStudy(raw)
  assert.equal(study.course,'cs231n')
  assert.deepEqual(writeStudy(study),original)
  for (const [key,{lesson,size}] of Object.entries(registry.chapters)) {
    const record=study.entries[lesson]
    assert.deepEqual(record.chapters[key],{section:0,answers:{0:0,[size-1]:1},known:[size-1,0]})
    const edited=updateProgress(record,key,{answers:{}})
    const after=writeStudy({...study,entries:{...study.entries,[lesson]:edited}})
    const expected=structuredClone(original)
    expected.entries[lesson][key+'Answers']={}
    assert.deepEqual(after,expected)
  }
  assert.deepEqual(raw,original)
  assert.deepEqual(writeStudy(study),original)
  assert.throws(()=>readStudy({...raw,course:'other'}))
  assert.throws(()=>writeStudy({...study,course:'other'}))
})

test('opaque legacy chapters survive edits and exports without affecting registered progress',()=>{
  for (const legacy of [null,false,0,'',[],{l2:{section:7},custom:['old']}]) {
    const raw={lesson:2,tab:'concepts',language:'stack',entries:{
      2:{chapters:legacy,l2Section:0},9:{note:'archived',chapters:{other:[1]}},3:{note:'no extension'},
    }}
    const original=structuredClone(raw)
    const study=readStudy(raw)
    assert.deepEqual(study.entries[2].chapters,{l2:{section:0}})
    assert.deepEqual(study.entries[9].chapters,{})
    assert.deepEqual(writeStudy(study),original)
    const edited=updateProgress({...study.entries[2],note:'typed'},'l2',{section:1,answers:{}})
    const saved=writeStudy({...study,entries:{...study.entries,2:edited}})
    const expected={...original,entries:{...original.entries,2:{chapters:legacy,l2Section:1,l2Answers:{},note:'typed'}}}
    assert.deepEqual(saved,expected)
    assert.deepEqual(JSON.parse(JSON.stringify(saved)),expected)
    assert.deepEqual(raw,original)
  }
})

test('single-question upgrade is opt-in and retrying the last question keeps the upgraded state',()=>{
  const raw={lesson:2,tab:'quiz',language:'stack',entries:{2:{answer:0}}}
  const before=readStudy(raw)
  assert.equal(before.entries[2].chapters.l2,undefined)
  assert.deepEqual(writeStudy(before),raw)
  const after=updateProgress(before.entries[2],'l2',{answers:{}})
  assert.deepEqual(writeStudy({...before,entries:{2:after}}).entries[2],{answer:0,l2Answers:{}})
})

test('L6 workshop and lecture share notes but never use each other’s sections, answers or cards',()=>{
  const base={note:'shared',torchOpen:true}
  for (const tab of ['lecture','concepts','visualizer','quiz','review']) assert.equal(activeKey(6,tab,base),'l6')
  assert.equal(activeKey(6,'assignment',base),'torch')
  assert.equal(activeKey(6,'assignment',{torchOpen:false}),'l6')
  assert.equal(activeKey(5,'assignment',base),'l5')
  assert.equal(activeKey(1,'assignment',base),'l1')
  assert.equal(activeKey(7,'assignment',base),'l7')
  assert.equal(activeKey(12,'assignment',base),undefined)
  const main=updateProgress(base,'l6',{section:7,answers:{7:0},known:[1]})
  const both=updateProgress(main,'torch',{section:3,answers:{3:1},known:[3]})
  const latest=updateProgress(both,'l6',{section:0})
  assert.deepEqual(latest.chapters,{l6:{section:0,answers:{7:0},known:[1]},torch:{section:3,answers:{3:1},known:[3]}})
  assert.equal(latest.note,'shared')
  assert.equal(main.chapters.l6.section,7)
})
