import test from 'node:test'
import assert from 'node:assert/strict'
import katex from 'katex'
import { answerParts, mathStrict } from '../frontend/answerParts.ts'
import { LiveMaterial } from '../frontend/liveMaterial.ts'
import { attachments, defaults } from '../frontend/tutorChat.ts'

test('bold keeps code, math and multiplication intact without interpreting markup inside code',()=>{
  const [strong,space,code]=answerParts('**梯度 $a*b$ 与 `x**2`**\n```py\n**$unchanged$**\n```')
  assert.equal(strong.kind,'bold')
  assert.deepEqual(strong.children,[
    {kind:'text',text:'梯度 '},{kind:'math',text:'$a*b$'},
    {kind:'text',text:' 与 '},{kind:'code',text:'x**2'},
  ])
  assert.equal(space.text,'\n')
  assert.deepEqual(code,{kind:'block',text:'**$unchanged$**'})
  assert.deepEqual(answerParts('**$a*b$**')[0].children,[{kind:'math',text:'$a*b$'}])
  assert.equal(answerParts('**unfinished\nplain').map(p=>p.text).join(''),'**unfinished\nplain')
})

test('Chinese subscripts and display breaks work without silently losing unescaped percentages',()=>{
  const render = s=>katex.renderToString(s,{displayMode:true,strict:mathStrict,trust:false,throwOnError:true})
  assert.match(render('x_{训练}'),/katex-html/)
  assert.match(render('a=b\\\\c=d'),/katex-newline/)
  assert.match(render('A=95\\%+b'),/katex-html/)
  for (const formula of ['A=95%+b','\\frac{1}','\\badcommand','{x']) assert.throws(()=>render(formula))
  assert.equal(mathStrict('htmlExtension'),'error')
})

test('open preview follows each committed example, sending reads fresh data even when closed',()=>{
  const live=new LiveMaterial()
  const code=Symbol(),lab=Symbol()
  const sources={lecture:'',selection:'',history:'',quiz:'',concept:'current exercise',notes:'private',code:'pasted'}
  const context=()=>attachments(sources,defaults,live.read())
  const previews=[]
  live.set(code,'example cell')
  const close=live.subscribe(()=>previews.push(context()))
  live.set(lab,'x=1')
  live.set(lab,'x=2')
  live.set(lab,'x=2')
  assert.equal(previews.length,2)
  assert.deepEqual(previews.at(-1),context())
  assert.deepEqual(context(),['[Concept]\ncurrent exercise\nexample cell\n\nx=2'])
  assert.deepEqual(attachments(sources,{...defaults,concept:false},live.read()),[])
  close()
  live.set(lab,'x=3')
  live.set(code)
  assert.deepEqual(context(),['[Concept]\ncurrent exercise\nx=3'])
  assert.equal(previews.length,2)
  live.set(lab)
  assert.equal(live.read(),'')
})
