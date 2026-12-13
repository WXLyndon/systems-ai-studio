import test from 'node:test'
import assert from 'node:assert/strict'
import { lessons } from '../content/cs231n/lessons.ts'
import { questions } from '../content/cs231n/l3/practice.ts'
import { sections } from '../content/cs231n/l3/sections.ts'
import { attachments, defaults, modes, references, stream } from '../frontend/tutorChat.ts'

const l3 = lessons.find(l=>l.id===3)
test('the preview includes the current section and excludes notes, code and attempts by default',()=>{
  const entry = {note:'PRIVATE',l3Answers:{0:2}}
  const refs = references(l3,entry,sections[3],questions,entry.l3Answers,'my selection','SENSITIVE',[])
  const content = attachments(refs,defaults).join('\n')
  assert.ok(content.includes('CS231n L3'))
  assert.ok(content.includes(sections[3].heading[1]))
  assert.ok(content.includes('my selection'))
  assert.doesNotMatch(content,/PRIVATE|SENSITIVE|My answer/)
  const chosen = attachments(refs,{notes:true,code:true,quiz:true}).join('\n')
  assert.match(chosen,/PRIVATE/)
  assert.match(chosen,/SENSITIVE/)
  assert.ok(chosen.includes(questions[0].options[2]))
  assert.ok(!chosen.includes(questions[1].ask[0]))
  assert.doesNotMatch(chosen,/CS231n L3|my selection/)
  assert.equal(Object.keys(modes).length,7)
})

test('basic lessons, empty fields and limited opt-out conversation history',()=>{
  const lesson=lessons.find(l=>l.id===7)
  const turns=Array.from({length:9},(_,i)=>({question:'q'+i,answer:'reply'+i}))
  const refs=references(lesson,{answer:1},undefined,[],undefined,'','',turns)
  assert.ok(refs.concept.includes(lesson.formula))
  assert.ok(refs.quiz.includes(lesson.quiz.choices[1]))
  assert.equal(attachments(refs,defaults).length,3)
  assert.match(refs.history,/q3[\s\S]*reply8/)
  assert.doesNotMatch(refs.history,/q2/)
  assert.doesNotMatch(attachments(refs,{...defaults,history:false}).join(''),/reply8/)
  assert.equal(references(lesson,{},undefined,[],undefined,'','',[{question:'hi',answer:'x'.repeat(17000)}]).history,'')
})

function response(lines) {
  const bytes=new TextEncoder().encode(lines.map(e=>JSON.stringify(e)+'\n').join(''))
  return new Response(new ReadableStream({start(controller){
    for (let i=0;i<bytes.length;i+=5) controller.enqueue(bytes.slice(i,i+5))
    controller.close()
  }}))
}

test('NDJSON handles split UTF-8, heartbeats, provider errors and dropped streams',async()=>{
  const output=[]
  const partial=[{type:'start'},{type:'delta',text:'梯度\n'},{type:'ping'},{type:'delta',text:'∇θ'}]
  await stream(response([...partial,{type:'done'}]),s=>output.push(s))
  assert.deepEqual(output,['梯度\n','∇θ'])
  await assert.rejects(stream(response(partial),()=>{}),/network/)
  await assert.rejects(stream(response([{type:'error',text:'cancelled'}]),()=>{}),/cancelled/)
})
