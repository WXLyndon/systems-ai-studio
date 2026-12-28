import test from 'node:test'
import assert from 'node:assert/strict'
import katex from 'katex'
import {lessons} from '../content/cs231n/lessons.ts'
import {sections} from '../content/cs231n/l1/sections.ts'
import {path} from '../content/cs231n/l1/path.ts'
import {questions,cards} from '../content/cs231n/l1/practice.ts'
import {broadcast,changeChannel,layouts,original,pixelScores} from '../frontend/l1/model.ts'
import {defaultLesson,readStudy,updateProgress,writeStudy} from '../frontend/progress.ts'

test('L1 guide, checks and cards are bilingual, with renderable equations',()=>{
  function pair(text) {
    assert.equal(text.length,2)
    assert.match(text[0],/[A-Za-z]/)
    assert.match(text[1],/\p{Script=Han}/u)
  }
  assert.deepEqual([sections.length,questions.length,cards.length],[5,5,5])
  assert.deepEqual(sections.flatMap((s,i)=>s.optional?[i+1]:[]),[5])
  for(const text of [path.goal,...path.flow,path.recall,path.next]) pair(text)
  for(const {term,text} of path.summary) {pair(term);pair(text)}
  assert.deepEqual(path.checks.map(c=>c.section),[1,2,3,4])
  for(const {question,answer} of path.checks) {pair(question);pair(answer)}
  for (const s of sections) {
    for (const text of [s.label,s.heading,s.intro,s.tip]) pair(text)
    if(s.optional) pair(s.optional.title)
    if(s.detail) pair(s.detail.title)
    for (const {text,math} of [...s.blocks,...s.detail?.blocks??[]]) {
      pair(text)
      if (math) katex.renderToString(math,{throwOnError:true,strict:'error',trust:false})
    }
  }
  for (const q of questions) {
    pair(q.ask)
    pair(q.why)
    assert.equal(new Set(q.options).size,3)
    assert.ok(q.options[q.correct])
  }
  for (const c of cards) { pair(c.front); pair(c.back) }
})

test('inference uses fixed class biases without a label, including a wrong prediction',()=>{
  assert.deepEqual(original.slice(0,2).map(pixelScores),broadcast(2,'(2,)').result)
  assert.deepEqual(pixelScores([120,110,60]),[110,120])
})

test('broadcasting matches the NumPy cell, including a silent axis error and a rejected shape',()=>{
  for(const n of [2,3]){
    const flat=broadcast(n,'(2,)')
    assert.equal(flat.aligned,'(1,2)')
    assert.deepEqual(flat,broadcast(n,'(1,2)'))
    assert.deepEqual(flat.result,[[245,138],[38,206],[54,122]].slice(0,n))
  }
  assert.deepEqual(broadcast(2,'(2,1)').result,[[245,118],[58,206]])
  const conflict=broadcast(3,'(2,1)')
  assert.equal(conflict.aligned,'(2,1)')
  assert.equal(conflict.result,null)
  assert.equal(conflict.offsets,null)
})

test('every channel keeps its pixel identity in both orders, including duplicate colors',()=>{
  const {HWC,CHW}=layouts(original)
  assert.deepEqual(HWC.map(v=>v.value),[255,128,32,48,196,160,64,112,240,224,80,144])
  assert.deepEqual(CHW.map(v=>v.value),[255,48,64,224,128,196,112,80,32,160,240,144])
  for (let p=0;p<4;p++) for (let c=0;c<3;c++) for (const value of [0,128,255]) {
    const edited=changeChannel(original,p,c,value)
    const expected=structuredClone(original)
    expected[p][c]=value
    assert.deepEqual(edited,expected)
    const rows=layouts(edited)
    const match={pixel:p,channel:c,value}
    assert.deepEqual(rows.HWC[3*p+c],match)
    assert.deepEqual(rows.CHW[4*c+p],match)
  }
  assert.deepEqual(layouts(original),{HWC,CHW})
})

test('L1 keeps the original quiz as question one and leaves L2 as the first visit',()=>{
  const lesson=lessons.find(l=>l.id===1)
  assert.equal(defaultLesson,2)
  assert.equal(lesson.assignment,undefined)
  assert.deepEqual(questions[0].ask,lesson.quiz.ask)
  assert.deepEqual(questions[0].options,lesson.quiz.choices)
  assert.equal(questions[0].correct,lesson.quiz.correct)
  for (const answer of [0,1,2]) {
    const data={lesson:1,language:'zh',tab:'quiz',entries:{1:{note:'old',answer},2:{l2Section:7}}}
    const study=readStudy(data)
    const entry=study.entries[1]
    assert.equal(entry.chapters.l1,undefined)
    assert.deepEqual(writeStudy(study),data)
    const answers={0:entry.answer}
    const updated=updateProgress(entry,'l1',{answers})
    const saved=writeStudy({...study,entries:{...study.entries,1:updated}})
    assert.deepEqual(saved.entries,{1:{answer,note:'old',l1Answers:answers},2:{l2Section:7}})
  }
})
