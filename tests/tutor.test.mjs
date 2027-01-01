import test from 'node:test'
import assert from 'node:assert/strict'
import { lessons } from '../content/cs231n/lessons.ts'
import { questions } from '../content/cs231n/l3/practice.ts'
import { sections } from '../content/cs231n/l3/sections.ts'
import { quotaPercent, quotaAge, untilReset } from '../frontend/quotaDisplay.ts'
import { TutorDrafts } from '../frontend/tutorDrafts.ts'
import { quickPrompts } from '../frontend/tutorPrompts.ts'
import { attachments, badge, check, chooseModel, composeContext, conceptOnly, defaults, initialChoice, modes, references, stream,
  validChoice, withoutPrivate } from '../frontend/tutorChat.ts'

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

test('lecture context follows the video question, not an earlier section or exercise',()=>{
  for (const lesson of lessons) {
    const refs=references(lesson,{note:'PRIVATE'},sections[3],questions,{0:2},'','',[],'old tab','lecture')
    const text=attachments(refs,defaults).join('\n')
    for (const s of [...lesson.lead,...lesson.topic,...lesson.quiz.ask]) assert.ok(text.includes(s))
    for (const s of [...sections[3].heading,...lesson.task,'old tab','PRIVATE','My answer:']) assert.ok(!text.includes(s))
    assert.ok(refs.quiz.includes(questions[0].options[2]))
    assert.ok(!refs.lecture.includes(lesson.quiz.ask[0]))
  }
})

test('basic lessons, empty fields and limited opt-out conversation history',()=>{
  const lesson=lessons.find(l=>l.id===12)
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

test('private grants are consumed independently of the request outcome',()=>{
  const grants={...defaults,history:false,notes:true,code:true,quiz:true}
  const refs=references(l3,{note:'test note'},sections[0],questions,{0:2},'','pasted code',[])
  const payload=attachments(refs,grants).join('\n')
  const next=withoutPrivate(grants)
  assert.match(payload,/test note/)
  assert.match(payload,/pasted code/)
  assert.match(payload,/My answer/)
  assert.doesNotMatch(attachments(refs,next).join('\n'),/test note|pasted code|My answer/)
  assert.equal(next.history,false)
  assert.equal(next.concept,true)
})

test('a visible exercise replaces the last concept without exposing answers',()=>{
  const entry={l3Section:4,l3Answers:{1:0}}
  const active='Question 2\n'+questions[1].ask.join('\n')
  const refs=references(l3,entry,sections[4],questions,entry.l3Answers,'','',[],active)
  assert.equal(refs.concept,active)
  assert.doesNotMatch(attachments(refs,defaults).join('\n'),/My answer/)
  assert.ok(!refs.concept.includes(questions[1].why[0]))
  assert.deepEqual(attachments(refs,{...defaults,concept:false}),['[Lecture]\n'+refs.lecture])
})

test('drafts are separated by lecture, session and page lifetime',()=>{
  const drafts=new TutorDrafts()
  const blank={question:'',code:''}
  assert.deepEqual(drafts.select(2,'saved'),blank)
  const first={question:'explain',code:'x = 1'}
  drafts.save(2,'saved',first)
  assert.deepEqual(drafts.select(2,'new'),blank)
  drafts.save(2,'new',{question:'another',code:''})
  assert.deepEqual(drafts.select(3,'saved'),blank)
  assert.equal(drafts.selected(2),'new')
  assert.deepEqual(drafts.sessions(2),['saved','new'])
  assert.deepEqual(drafts.select(2,'saved'),first)
  drafts.save(2,'saved',blank)
  assert.deepEqual(drafts.sessions(2),['new'])
  assert.deepEqual(drafts.select(2,'saved'),blank)
  assert.deepEqual(new TutorDrafts().select(2,'new'),blank)
})

test('unread failures follow one chat until shown or its draft is cleared',()=>{
  const drafts=new TutorDrafts()
  const draft={question:'What failed?',code:'x = 1'}
  drafts.save(2,'a',draft)
  drafts.rememberError(2,'a','timeout')
  drafts.rememberError(2,'b','limit')
  assert.equal(drafts.takeError(3,'a'),undefined)
  assert.equal(drafts.takeError(2,'b'),'limit')
  assert.deepEqual(drafts.select(2,'a'),draft)
  assert.equal(drafts.takeError(2,'a'),'timeout')
  assert.equal(drafts.takeError(2,'a'),undefined)
  drafts.rememberError(2,'a','network')
  drafts.save(2,'a',{question:'',code:''})
  assert.equal(drafts.takeError(2,'a'),undefined)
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

test('the provider filter is applied before taking six turns, and the grant is per question',()=>{
  const turns=Array.from({length:14},(_,i)=>({request:'r'+i,question:'q'+i,answer:'a'+i,
    provider:i%2?'other':i===12?null:'codex'}))
  function recent(provider,grant,size) {
    return references(l3,{},undefined,[],undefined,'','',turns,undefined,undefined,provider,grant,size)
  }
  assert.deepEqual(recent('codex',false,1).historyIds,['r12'])
  assert.deepEqual(recent('codex',false,3).historyIds,['r8','r10','r12'])
  assert.deepEqual(recent('codex',true,3).historyIds,['r11','r12','r13'])
  assert.equal(recent('codex',false,3).historyClipped,false)
  assert.deepEqual(recent('codex').historyIds,['r2','r4','r6','r8','r10','r12'])
  assert.deepEqual(recent('other').historyIds,['r3','r5','r7','r9','r11','r13'])
  assert.match(recent('other',true).history,/q12/)
  assert.doesNotMatch(recent('other').history,/q12/)
  assert.equal(attachments(recent('other'),defaults).at(-1),'[Recent chat]\n'+recent('other').history)
  const pair='Student: q10\nTutor: a10'
  turns[12].answer='x'.repeat(16000-'Student: q12\nTutor: '.length-pair.length-1)
  assert.deepEqual(recent('codex').historyIds,['r12'])
})

test('the badge follows the committed model, legacy metadata is not guessed, and fixed models omit effort',async()=>{
  assert.equal(badge({}),'Codex')
  assert.equal(chooseModel('codex',{id:'one',efforts:['low','high'],defaultEffort:'low'}).effort,'high')
  assert.equal(chooseModel('other',{id:'two',efforts:[],defaultEffort:null}).effort,null)
  const meta=await stream(response([{type:'done',provider:'codex',model:'actual',effort:'xhigh'}]),()=>{})
  assert.equal(badge(meta),'Codex · actual · XHigh')
})

test('a missing provider never silently redirects a saved or default choice',()=>{
  const fallback={provider:'codex',model:null,effort:'high'}
  const codex={id:'codex',name:'Codex',available:true,defaultChoice:fallback}
  const other={id:'alt',name:'Demo AI',available:true,defaultChoice:null}
  const fixed={provider:'alt',model:'small',effort:null}
  assert.equal(initialChoice([other,codex]),fallback)
  assert.equal(initialChoice([other,{...codex,available:false}]),null)
  assert.equal(initialChoice([codex],fixed),null)
  assert.equal(initialChoice([codex],{...fallback,effort:'bad'}),null)
  assert.equal(initialChoice([other,codex],{...fixed,model:null}),null)
  assert.equal(initialChoice([other,codex],fixed),fixed)
  assert.equal(badge(fixed,[codex,other]),'Demo AI · small')
  assert.ok(validChoice(codex,fallback))
  assert.ok(!validChoice({...codex,error:'login'},fallback))
  assert.ok(!validChoice(other,{...fixed,model:null}))
})

test('only this page remembers applied choices and a removed effort cannot be reapplied',()=>{
  const drafts=new TutorDrafts()
  const low={provider:'one',model:'custom',effort:'low'}
  const fixed={provider:'two',model:'small',effort:null}
  drafts.rememberChoice(low)
  drafts.rememberChoice(fixed)
  assert.equal(drafts.choice(),fixed)
  assert.equal(drafts.choice('one'),low)
  assert.equal(new TutorDrafts().choice('one'),undefined)
  const options={id:'one',available:true,models:[{id:'custom',efforts:['high']}]}
  assert.ok(!validChoice(options,low))
  assert.ok(validChoice(options,{...low,effort:'high'}))
  assert.ok(!validChoice({...options,models:[]},low))
  assert.ok(validChoice({id:'two',available:true,models:[{id:'small',efforts:[]}]},fixed))
})

test('only this instance and its active choice can reuse a completed model check',()=>{
  const d=new TutorDrafts()
  const high={provider:'demo',model:'tiny',effort:'high'}
  const low={...high,effort:'low'}
  d.rememberChoice(high)
  assert.equal(d.checkedChoice('one',high),undefined)
  d.recordCheck('one',high,true)
  assert.equal(d.checkedChoice('one',high),true)
  assert.equal(d.checkedChoice('two',high),undefined)
  assert.equal(d.checkedChoice('one',low),undefined)
  d.recordCheck('one',high,false)
  assert.equal(d.checkedChoice('one',high),false)
  d.rememberChoice(low,'one')
  d.recordCheck('one',high,true)
  assert.equal(d.checkedChoice('one',high),undefined)
  assert.equal(d.checkedChoice('one',low),true)
})

test('legacy tutor routes require a restart even for non-JSON error pages',async()=>{
  for (const status of [404,501]) {
    await assert.rejects(check(new Response('unknown route',{status})),/restart/)
  }
  await assert.rejects(check(new Response('"instance"',{status:409})),/instance/)
})

test('only opt-in model preferences survive, isolated by environment',async t=>{
  const store=new Map()
  const before=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k),removeItem:k=>store.delete(k)}})
  t.after(()=>before?Object.defineProperty(globalThis,'localStorage',before):delete globalThis.localStorage)
  const d=new TutorDrafts('dev')
  d.rememberChoice({provider:'one',model:'model',effort:'high',extra:'PRIVATE'})
  d.rememberChoice({provider:'two',model:'tiny',effort:null})
  d.save(1,'temp',{question:'PRIVATE',code:'PRIVATE'})
  assert.equal(store.size,0)
  const change={choice:d.choice(),initialMode:'derive',initialReply:'both'}
  assert.ok(await d.persist({...change,consent:true}))
  assert.ok(![...store.values()][0].includes('PRIVATE'))
  assert.equal(new TutorDrafts('study').choice(),undefined)
  const saved=new TutorDrafts('dev')
  assert.equal(saved.choice().provider,'two')
  assert.equal(saved.choice('one').effort,'high')
  assert.equal(saved.reply,'both')
  saved.recordCheck('instance',saved.choice(),true)
  assert.ok(await saved.persist(change))
  const reopened=new TutorDrafts('dev')
  assert.equal(reopened.checkedChoice('instance',reopened.choice()),undefined)
  assert.equal(reopened.mode,'derive')
  assert.equal(reopened.reply,'both')
  assert.ok(await saved.persist({...change,consent:false}))
  await d.persist({mode:'quiz'})
  await d.persist(change)
  assert.equal(store.size,0)

  const key='studio.tutor.v1.dev'
  const valid={provider:'two',model:'a+b',effort:'high'}
  const bad={provider:'one',model:'not valid',effort:'low'}
  store.set(key,JSON.stringify({active:'two',choices:[bad,null,valid]}))
  const partial=new TutorDrafts('dev')
  assert.deepEqual(partial.choice(),valid)
  assert.equal(partial.needsChoice,false)
  assert.equal(partial.choice('one'),undefined)
  for (const value of ['{','null',JSON.stringify({active:'one',choices:[valid,bad]}),
    JSON.stringify({active:'two',choices:[valid,valid]}),JSON.stringify({active:'other',choices:[valid]})]) {
    store.set(key,value)
    const broken=new TutorDrafts('dev')
    await d.persist({reply:'en'})
    assert.equal(store.get(key),value)
    assert.equal(broken.needsChoice,true)
    assert.equal(broken.choice(),undefined)
    assert.equal(broken.choice('two'),undefined)
    broken.rememberChoice(valid)
    assert.equal(broken.needsChoice,false)
  }
})

test('lost final events reconcile by chat and request, preserving unsent code and newer drafts',()=>{
  const drafts=new TutorDrafts()
  const sent={question:'same',code:'local',needs:'code',submitted:{request:'new',sentCode:false}}
  drafts.save(1,'a',sent)
  drafts.save(1,'b',sent)
  drafts.save(2,'a',sent)
  const turns=[{question:'same',request:'old'},{question:'same',request:'new'},{request:'later'}]
  assert.deepEqual(drafts.reconcile(1,'a',turns),{question:'',code:'local'})
  assert.equal(drafts.reconcile(1,'b',turns.slice(0,1)).question,'same')
  assert.equal(drafts.takeError(1,'b'),'unconfirmed')
  assert.deepEqual(drafts.reconcile(1,'b',turns),{question:'',code:'local'})
  assert.equal(drafts.select(2,'a'),sent)
  drafts.save(2,'a',{question:'new draft',code:'new code'})
  assert.equal(drafts.reconcile(2,'a',turns).question,'new draft')
})

test('history limits count UTF-16 separators and never skip a too-large turn',()=>{
  const turns=['first','middle','last'].map(question=>({question,request:question,answer:'🌟'}))
  const recent=()=>references(l3,{},undefined,[],undefined,'','',turns,undefined,undefined,'codex',false,3)
  const suffix='Student: middle\nTutor: 🌟\n\nStudent: last\nTutor: 🌟'
  turns[2].answer+='x'.repeat(16000-suffix.length)
  assert.equal(recent().history.length,16000)
  assert.deepEqual(recent().historyIds,['middle','last'])
  assert.equal(recent().historyClipped,true)
  turns[2].answer+='x'
  assert.deepEqual(recent().historyIds,['last'])
  turns[2].answer='🌟'.repeat(8000)
  assert.equal(recent().historyClipped,true)
  assert.deepEqual(recent().historyIds,[])
  assert.equal(recent().history,'')
  turns.length=0
  assert.equal(recent().historyClipped,false)
})

test('source contributions equal the exact preview including live content and the server suffix',()=>{
  const sources={lecture:'L3',concept:'∇',notes:'PRIVATE',code:'secret()',selection:' ',quiz:'attempt',
    history:'Student: why?\nTutor: 🌟'}
  const live='rate=0.25\n\nexample()'
  const result=composeContext(sources,defaults,live)
  assert.equal(result.base,'[Lecture]\nL3\n\n[Concept]\n∇\n'+live)
  assert.equal(result.context,result.base+'\n\n[Recent chat]\n'+sources.history)
  const checked=result.parts.filter(p=>p.included)
  assert.deepEqual(checked.map(p=>p.key),['lecture','concept','history'])
  assert.equal(checked.reduce((n,p)=>n+p.size,0),result.context.length)
  assert.equal(result.parts.find(p=>p.key==='selection').size,0)
  const alone=composeContext(sources,conceptOnly,live)
  assert.equal(alone.context,'[Concept]\n∇\n'+live)
  assert.equal(alone.base,alone.context)
  const history=composeContext(sources,{history:true})
  assert.equal(history.context,'[Recent chat]\n'+sources.history)
  assert.equal(history.base,'')
  assert.equal(composeContext({...sources,history:'  '},defaults,live).base,result.base)
})

test('quick prompts follow the public activity and reuse localized teaching modes',()=>{
  const scene=(tab,options={},en=false)=>quickPrompts({tab,lesson:3,...options},en)
  for (const [tab,mode] of Object.entries({lecture:'socratic',concepts:'explain',visualizer:'socratic',
    assignment:'hint',quiz:'socratic',review:'quiz'})) {
    const zh=scene(tab),en=scene(tab,{},true)
    assert.equal(zh[0].mode,mode)
    assert.deepEqual(zh.map(p=>p.mode),en.map(p=>p.mode))
    for (const prompt of en) {
      assert.ok(Object.hasOwn(modes,prompt.mode))
      assert.doesNotMatch(prompt.label+prompt.question,/\p{Script=Han}/u)
    }
    assert.ok(zh.some(p=>p.mode==='quiz'))
  }
  const formulas=scene('concepts',{math:true,lesson:4})
  assert.equal(formulas[0].mode,'derive')
  assert.match(formulas.at(-1).question,/两层网络/)
  assert.ok(!formulas.some(p=>p.mode==='debug'))
  const workshop=scene('assignment',{workshop:true,code:true,math:true})
  assert.ok(workshop.some(p=>p.mode==='debug'))
  assert.ok(workshop.some(p=>p.mode==='derive'))
  assert.ok(workshop.some(p=>p.question.includes('预测')))
  assert.match(scene('quiz')[0].question,/前置知识/)
  assert.match(scene('review')[0].question,/换一个例子/)
  const recap=scene('concepts',{recap:true,math:true,lesson:4})
  assert.equal(recap[0].label,'听我复述')
  assert.deepEqual(recap.map(p=>p.label),['听我复述','陌生题检验'])
  assert.deepEqual(scene('concepts',{recap:true},true).map(p=>p.label),['Check my explanation','Try a new problem'])
  assert.ok(!recap.some(p=>p.mode==='derive'||p.label.includes('推导')))
  for(const name of ['三句话讲清','生活类比','手算一个例子','联系上一讲','实际怎么用','陌生题检验'])
    assert.ok(scene('concepts').some(p=>p.label===name))
  assert.ok(!scene('concepts',{lesson:1}).some(p=>p.label==='联系上一讲'))
  for(let lesson=2;lesson<=8;lesson++)
    assert.ok(scene('concepts',{lesson}).find(p=>p.label==='联系上一讲').question.includes('L'+(lesson-1)))
  assert.match(scene('concepts',{lesson:12},true).find(p=>p.label==='Connect to earlier ideas').question,/L6/)
})

test('chat controls are page-local, scoped and never remember one-turn grants',()=>{
  const d=new TutorDrafts()
  const enabled={...conceptOnly,notes:true,code:true,quiz:true}
  d.rememberSettings(2,'a',{enabled,mode:'hint',promptMode:'derive',level:3,historySize:1,reply:'both',shareHistory:true})
  enabled.history=true
  assert.deepEqual(d.settingsFor(2,'a'),{enabled:{lecture:false,concept:true,selection:false,history:false},
    mode:'hint',promptMode:'derive',level:3,historySize:1,reply:'both'})
  assert.equal(d.settingsFor(2,'b'),undefined)
  assert.equal(d.settingsFor(3,'a'),undefined)
  assert.equal(new TutorDrafts().settingsFor(2,'a'),undefined)
})

test('quota labels preserve threshold meaning and never assume a new allowance',()=>{
  assert.deepEqual([0,.001,4.98,5,19.99,20,99.99,100].map(quotaPercent),
    ['0%','<0.1%','<5%','5%','<20%','20%','<100%','100%'])
  assert.equal(quotaAge(-1,false),'刚刚更新')
  assert.equal(quotaAge(121,true),'2 min ago')
  assert.equal(untilReset(1,false),'1 分钟后')
  assert.equal(untilReset(90001,true),'in 1d 1h 1m')
  assert.match(untilReset(0,false),/请刷新/)
})

test('quiz, flashcard and notebook prompts reflect only the visible activity',()=>{
  const quiz=correct=>quickPrompts({tab:'quiz',correct},false)[0].label
  assert.deepEqual([undefined,false,true].map(quiz),['先分析题意','定位错因','变式挑战'])
  for(const [lesson,name] of [[6,'PyTorch'],[11,'Tiny Transformer']]) for(const en of [true,false]) {
    const prompt=notebook=>quickPrompts({lesson,tab:'assignment',workshop:true,notebook,code:true},en)[0]
    assert.match(prompt('exercise').question,/TODO/)
    assert.equal(prompt('exercise').mode,'hint')
    assert.equal(prompt('reference').mode,'debug')
    assert.equal(prompt('reference').needs,'code')
    for(const mode of ['exercise','reference']) assert.ok(prompt(mode).question.includes(name))
  }
  assert.match(quickPrompts({tab:'review',revealed:true},false)[0].label,/复述/)
})

test('specialized prompts cover each Foundations step and visible CS336 topic in both languages',async()=>{
  const {steps}=await import('../content/cs231n/l2/workshop.ts')
  const {topics}=await import('../content/cs231n/l11/bridge.ts')
  for(const en of [true,false]) {
    const scene={tab:'assignment',workshop:true,code:true}
    const questions=new Set()
    for(const foundationStep of steps.keys()) {
      const [p]=quickPrompts({...scene,lesson:2,foundationStep},en)
      assert.match(p.label,en?/Foundations/:/补遗/)
      assert.equal(p.needs,'concept')
      assert.equal(p.mode,'socratic')
      assert.equal(/\p{Script=Han}/u.test(p.question),!en)
      questions.add(p.question)
    }
    assert.equal(questions.size,steps.length)
    for(const [bridgeTopic,topic] of topics.entries()) {
      const [p,tiny]=quickPrompts({...scene,lesson:11,notebook:'exercise',bridgeTopic},en)
      assert.equal(p.label,'CS336 · '+topic.label[0])
      assert.ok(p.question.includes(topic.label[0]))
      assert.equal(/\p{Script=Han}/u.test(p.question),!en)
      assert.equal(p.needs,'concept')
      assert.match(tiny.question,/Tiny Transformer/)
    }
    assert.ok(!quickPrompts({...scene,lesson:11},en).some(p=>p.label.includes('CS336')))
  }
})
