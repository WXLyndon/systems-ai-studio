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

test('prices and escaped dollars stay literal while adjacent equations still render',()=>{
  for (const [text,math] of [
    ['Cost $10 vs $20, gradient $2x$.',['$2x$']],
    ['单次$10，累计$20，公式$x+1$',['$x+1$']],
    ['USD $1,000.50 or $2,000.75',[]],
    ['Cost is $10 ($x$ per unit)',['$x$']],
    ['价格为 $10（即$N$次）',['$N$']],
    ['额度 $10 / 小时，共$N$小时',['$N$']],
    ['Cost $10 ($(x+1)$ per unit)',['$(x+1)$']],
    ['Use $2 (x+1)$ and $10 / x$ in the $n$th token',['$2 (x+1)$','$10 / x$','$n$']],
    [String.raw`$x$\(y\)`,['$x$',String.raw`\(y\)`]],
    [String.raw`$2 \text{小时}$ 与 $N$次`,[String.raw`$2 \text{小时}$`,'$N$']],
    ['Use $5$ and $ x + 2 $ with $$y=3$$.',['$5$','$ x + 2 $','$$y=3$$']],
    ['矩阵 $A_{训练}$ 与 $B$',['$A_{训练}$','$B$']],
  ]) {
    const parts=answerParts(text)
    assert.equal(parts.map(p=>p.text).join(''),text)
    assert.deepEqual(parts.filter(p=>p.kind==='math').map(p=>p.text),math)
  }
  const mixed=answerParts('Cost $1 and $2, use **$x$**')
  assert.deepEqual(mixed,[{kind:'text',text:'Cost $1 and $2, use '},
    {kind:'bold',children:[{kind:'math',text:'$x$'}]}])
  const [bold]=answerParts('**Price \\$10, \\$20 and $x$**')
  assert.equal(bold.children.map(p=>p.text).join(''),'Price $10, $20 and $x$')
  assert.deepEqual(bold.children.filter(p=>p.kind==='math'),[{kind:'math',text:'$x$'}])
  assert.deepEqual(answerParts('`$10 and $20`'),[{kind:'code',text:'$10 and $20'}])
})

test('Chinese subscripts and display breaks work without silently losing unescaped percentages',()=>{
  const render = s=>katex.renderToString(s,{displayMode:true,strict:mathStrict,trust:false,throwOnError:true})
  assert.match(render('x_{训练}'),/katex-html/)
  assert.match(render('a=b\\\\c=d'),/katex-newline/)
  assert.match(render('A=95\\%+b'),/katex-html/)
  for (const formula of ['A=95%+b','\\frac{1}','\\badcommand','{x']) assert.throws(()=>render(formula))
  assert.equal(mathStrict('htmlExtension'),'error')
})

test('remounting one experiment or changing code keeps the original reading order',()=>{
  const live=new LiveMaterial()
  const code=Symbol(),lab=Symbol()
  live.set(lab,'mask=1')
  live.set(code,'starter','code')
  live.set(Symbol(),'question','check')
  const initial=live.read()
  live.set(lab)
  live.set(Symbol(),'mask=1')
  assert.equal(live.read(),initial)
  live.set(code)
  live.set(Symbol(),'reference','code')
  assert.equal(live.read(),'mask=1\n\nreference\n\nquestion')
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
