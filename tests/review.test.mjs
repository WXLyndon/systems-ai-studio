import assert from 'node:assert/strict'
import {after, test} from 'node:test'
import {createServer} from 'vite'
import {stagePrompts} from '../frontend/tutorPrompts.ts'

const vite=await createServer({configFile:false,envDir:false,server:{middlewareMode:true,ws:false,watch:null},
  optimizeDeps:{noDiscovery:true}})
after(()=>vite.close())
const load=path=>vite.ssrLoadModule('/frontend/'+path+'.ts')
const {dailyDeck,overview,recordReview,reviewDay,reviewTargets,coreLessons,workshopChecks,basicStep}=await load('review')
const {readStudy,writeStudy,mainKey}=await load('progress')
const {chapterFor}=await load('chapters')
const {initial}=await load('journal')
const {visit,remember,positionChanges,returnLesson,resumeTab}=await load('learningPath')
const {diagnostics}=await vite.ssrLoadModule('/content/cs231n/diagnostics.ts')
const study=entries=>readStudy({lesson:2,language:'stack',tab:'concepts',entries})
const full=id=>Object.fromEntries(chapterFor(id).questions.map((q,i)=>[i,q.correct]))

test('fresh lectures start at the video and resume only their own activity',()=>{
  assert.deepEqual(writeStudy(initial),{lesson:1,tab:'lecture',language:'stack',entries:{}})
  assert.deepEqual(dailyDeck(initial,0),[])
  const first=remember(visit(initial,1,{tab:'review'}),{review:3})
  const next=visit(first,2)
  assert.equal(next.tab,'lecture')
  assert.equal(visit(next,1).tab,'review')
  assert.equal(visit(next,1).learningPath.lessons[1].review,3)
  assert.equal(resumeTab(study({1:{watched:true}}),1),'concepts')
  assert.equal(resumeTab(study({3:{l3Section:0}}),3),'concepts')
  assert.equal(resumeTab(study({6:{torchKnown:[0]}}),6),'lecture')
  assert.deepEqual(next.entries,{})
  assert.equal(visit(next,2),next)
})

test('a targeted supplement changes its own cursor and preserves the source recap and workshop history',()=>{
  const source=remember(study({2:{l2Section:6,foundationsSection:7,foundationsKnown:[0],note:'keep'}}),{recap:true})
  const opened=visit(source,2,{workshop:true,step:0})
  assert.equal(source.entries[2].chapters.foundations.section,7)
  assert.equal(opened.entries[2].chapters.foundations.section,0)
  const target=visit(opened,2,{workshop:true,step:4})
  const back=visit(readStudy(writeStudy(target)),2)
  assert.equal(back.learningPath.lessons[2].recap,true)
  assert.equal(back.entries[2].chapters.l2.section,6)
  assert.deepEqual(back.entries[2].chapters.foundations,{section:4,known:[0]})
  assert.equal(back.entries[2].note,'keep')
  for(const step of [-1,.5,8,NaN]) assert.throws(()=>visit(source,2,{workshop:true,step}),RangeError)
  assert.throws(()=>visit(source,2,{step:0}),RangeError)
})

test('Tiny defaults to the basic route while retaining both cursors through backup and return',()=>{
  const journal=study({11:{capstoneSection:5,capstoneKnown:[0,1,2,3,4,5],capstoneAnswers:{5:0},note:'keep'}})
  const source=remember(visit(journal,8,{tab:'concepts'}),{recap:true})
  const basic=visit(source,11,{workshop:true})
  assert.equal(basic.entries[11].chapters.capstone.section,6)
  assert.equal(basic.learningPath.lessons[11].tinyOther,5)
  const selected=visit(basic,11,{workshop:true,step:7})
  const optional=visit(selected,11,{workshop:true,step:4})
  const restored=readStudy(writeStudy(optional))
  assert.equal(restored.entries[11].chapters.capstone.section,4)
  assert.equal(restored.learningPath.lessons[11].tinyOther,7)
  assert.equal(visit(restored,11,{workshop:true}),restored)
  assert.deepEqual(positionChanges(restored,remember(restored,{tinyOther:6})),
    [{id:'11',sections:[],forgotten:[],moved:true}])
  const back=visit(restored,returnLesson(restored))
  assert.equal(back.lesson,8)
  assert.equal(back.learningPath.lessons[8].recap,true)
  const resumed=visit(back,11,{workshop:true})
  assert.deepEqual(resumed.entries[11],selected.entries[11])
  assert.equal(resumed.learningPath.lessons[11].tinyOther,4)
  assert.equal(visit(resumed,11,{workshop:true}),resumed)
  const stale=visit(remember(back,{tinyOther:5},11),11,{workshop:true})
  assert.equal(stale.entries[11].chapters.capstone.section,6)
})

test('a workshop detour survives a backup and returns to the original recap or card',()=>{
  const original=study({2:{l2Section:6,note:'keep',l2Known:[0],l2Answers:{1:2}},6:{torchSection:4}})
  const source=remember(original,{recap:true,sections:[0,3,6]})
  const same=visit(source,2,{workshop:true})
  const away=visit(same,6,{workshop:true})
  assert.equal(away.entries[2].foundationsOpen,false)
  assert.equal(away.entries[6].torchOpen,true)
  const reloaded=readStudy(writeStudy(away))
  assert.equal(returnLesson(reloaded),2)
  const back=visit(reloaded,returnLesson(reloaded))
  assert.deepEqual([back.lesson,back.tab,back.learningPath.returnTo],[2,'concepts',undefined])
  assert.deepEqual(back.learningPath.lessons[2],{tab:'concepts',recap:true,sections:[0,3,6]})
  assert.equal(back.entries[6].torchOpen,false)
  assert.equal(back.entries[6].chapters.torch.section,4)
  assert.deepEqual(back.entries[2].chapters,original.entries[2].chapters)
  assert.equal(back.entries[2].note,'keep')
  const changed=remember(back,{sections:[3,4],recap:false})
  assert.deepEqual(positionChanges(back,changed),[{id:'2',sections:[1,7],forgotten:[],moved:true}])
  assert.deepEqual(positionChanges(back,original),[{id:'2',sections:[1,4,7],forgotten:[],moved:true}])
  // The section is still 07, but restoring the newer backup opens its recap.
  assert.deepEqual(positionChanges(original,back),[{id:'2',sections:[],forgotten:[],moved:true}])
  assert.deepEqual(positionChanges(changed,back),[{id:'2',sections:[5],forgotten:[],moved:true}])
  assert.deepEqual(positionChanges(original,{...original,tab:'quiz'}),[{id:'2',sections:[],forgotten:[],moved:true}])
  assert.deepEqual(positionChanges(original,original),[])
  assert.equal(original.learningPath,undefined)
  const old=readStudy({lesson:6,language:'en',tab:'assignment',entries:{6:{torchOpen:true,l6Section:2}}})
  assert.equal(visit(old,returnLesson(old)).tab,'concepts')
})

test('core mastery is independent of video, quiz scores, coding, electives and workshops',()=>{
  const main={read:true,lab:true,reviewed:true}
  const data=study({1:{...main},2:{practice:true,watched:true,l2Answers:full(2),foundationsKnown:[0]},
    3:{...main,reviewed:false},4:{...main,lab:false},7:{...main,read:false},12:{...main,watched:true,practice:true}})
  const result=overview(data)
  assert.deepEqual(result.core,{done:1,total:8})
  assert.deepEqual([result.videos,result.quizzes,result.coding,result.steps.done],[1,1,1,0])
  assert.equal(result.workshops[0].done,1)
  assert.deepEqual(overview(remember(data,{sections:[0,1,2,3,4,5,6,7,8,9]})).core,result.core)
})

test('core task and workshop totals follow grading rules and exclude optional lectures',()=>{
  const flags={watched:true,read:true,lab:true,practice:true,reviewed:true}
  const all=Object.fromEntries(coreLessons.map(({id})=>[id,{...flags,[mainKey(id)+'Answers']:full(id)}]))
  all[11]={...flags,l11Answers:full(11)}
  all[12]={...flags,answer:0}
  all[2].foundationsKnown=[0,4]
  all[6].torchKnown=[6]
  all[11].capstoneKnown=[1,2,3]
  const result=overview(study(all))
  assert.deepEqual(result.tasks,{done:48,total:48})
  assert.deepEqual(result.steps,{done:2,total:9})
  assert.deepEqual(result.workshops.map(w=>[w.done,w.size]),[[2,8],[0,4],[2,5]])
  assert.deepEqual(result.workshops[2].title,['Tiny Transformer · Basic','Tiny Transformer 综合实践 · 基础'])
  delete all[11].l11Answers[11]
  assert.equal(overview(study(all)).tasks.done,48)
  delete all[8].l8Answers[10]
  assert.equal(overview(study(all)).tasks.done,47)
  all[11].capstoneKnown=[0,1,2,6,7]
  assert.equal(overview(study(all)).workshops[2].done,5)
  all[6].torchKnown=[0,1,2,3]
  assert.deepEqual(overview(study(all)).steps,{done:9,total:9})
  all[6].torchKnown.push(4,5,6)
  all[11].capstoneKnown.push(3,4,5)
  assert.deepEqual(overview(study(all)).steps,{done:9,total:9})
  assert.equal(overview(study({1:{answer:1}})).tasks.done,1)
  assert.equal(overview(study({1:{answer:1,l1Answers:{}}})).tasks.done,0)
})

test('empty, metadata-only, opened workshops and optional records do not bring in unstudied topics',()=>{
  const empty=study({1:{favorite:true},2:{foundationsKnown:[1]},3:{note:'private'},4:{l4Answers:{},l4Known:[]},
    6:{torchOpen:true},8:{watched:false},12:{watched:true},99:{answer:1}})
  assert.deepEqual(dailyDeck(empty,1),[{kind:'recall',lesson:2,workshop:'foundations',index:1}])
  assert.deepEqual(dailyDeck(study({2:{foundationsOpen:true,foundationsSection:4},6:{torchKnown:[0]},12:{answer:0}}),1),[])
  assert.deepEqual(dailyDeck(study({1:{l1Section:0},2:{watched:true},3:{practice:true},4:{lab:true},11:{favorite:true}}),3),[])
  const short=dailyDeck(study({1:{read:true}}),3)
  assert.equal(short.length,4)
  assert.deepEqual(short.filter(x=>x.kind==='new').map(x=>x.index).sort(),[0,1,3])
  assert.equal(short.find(x=>x.kind==='oral').check.section,3)
  assert.ok(short.every(x=>x.lesson===1))
  const mastered=dailyDeck(study({1:{l1Known:[0,1,2,3,4]}}),2)
  assert.equal(mastered.length,5)
  assert.ok(mastered.every(x=>x.kind==='known'))
})

test('standalone workshop questions give the necessary assumptions before revealing the answer',()=>{
  for(const [key,number,en,zh,answer] of [
    ['foundations',2,/16.*20.*one minute.*absolute error.*new minus old/i,/16.*20.*1 分钟.*绝对误差.*新值减旧值/,'−1'],
    ['foundations',8,/strictly lower.*tie.*two consecutive/i,/严格低于.*持平.*连续两轮/,'2'],
    ['torch',1,/18 single-channel 8 × 8.*NCHW.*8.*keep/i,/18 张单通道 8 × 8.*NCHW.*8.*保留/,'(2,1,8,8)'],
    ['torch',2,/CrossEntropyLoss.*class indices/i,/CrossEntropyLoss.*类别索引/,'logits + int64 labels'],
    ['torch',4,/8, 8 and 2.*1, 1 and 4/,/8、8、2.*1、1、4/,'4/3'],
    ['capstone',1,/alternat.*e, f, g, h/i,/交替.*e、f、g、h/,'a'],
    ['capstone',3,/U = X \+ Attn\(LN₁\(X\)\)/,/U = X \+ Attn\(LN₁\(X\)\)/,'U'],
    ['capstone',4,/cosine.*zero at step 80/i,/余弦.*第 80 步.*零/,'0.0075'],
  ]) {
    const q=workshopChecks[key][number-1]
    assert.match(q.ask[0],en,key+' '+number+' EN')
    assert.match(q.ask[1],zh,key+' '+number+' ZH')
    assert.equal(q.options[q.correct],answer)
  }
})

test('Tiny question 5 derives its weight from the given split alone in daily review',()=>{
  const state=study({11:{capstoneAnswers:{4:0}}})
  const [item]=dailyDeck(state,0)
  assert.deepEqual(item,{kind:'mistake',lesson:11,workshop:'capstone',index:4})
  const q=workshopChecks[item.workshop][item.index]
  assert.match(q.ask[0],/equal-length.*3, 3 and 2/)
  assert.match(q.ask[1],/等长.*3、3、2/)
  for(const reason of q.why) {
    assert.match(reason,/2\/8\s*=\s*1\/4/)
    assert.doesNotMatch(reason,/\b(16|64)\b/)
  }
  assert.equal(q.options[q.correct],'1/4')
  assert.deepEqual(writeStudy(recordReview(state,item,q.correct)).entries,{11:{capstoneAnswers:{4:2}}})
})

test('workshop-only corrections honor locked steps and never update the host or open a case',async()=>{
  for(const [lesson,workshop] of [[2,'foundations'],[6,'torch'],[11,'capstone']]) {
    const {checks}=await import('../content/cs231n/l'+lesson+'/workshop.ts')
    assert.deepEqual(workshopChecks[workshop],checks)
    const wrong=i=>(checks[i].correct+1)%3
    const answers=workshop+'Answers'
    const entry={[answers]:{0:wrong(0),1:checks[1].correct,2:wrong(2)},[workshop+'Known']:[2],
      [workshop+'Section']:1,note:'keep',chapters:{opaque:true}}
    const state=study({[lesson]:entry})
    const deck=dailyDeck(state,0)
    assert.ok(deck.every(item=>item.workshop===workshop))
    const item={kind:'mistake',lesson,workshop,index:0}
    assert.deepEqual(deck.filter(i=>i.kind==='mistake'),[item])
    for(const index of [2,3]) assert.equal(recordReview(state,{...item,index},0),state)
    assert.throws(()=>recordReview(state,item,3),RangeError)
    const next=recordReview(state,item,checks[0].correct)
    assert.deepEqual(writeStudy(next).entries,{[lesson]:{...entry,[answers]:{...entry[answers],0:checks[0].correct}}})
    assert.ok(!dailyDeck(readStudy(writeStudy(next)),1).some(i=>i.kind==='mistake'))
    assert.deepEqual(overview(next),overview(state))
    assert.equal(overview(next).tasks.done,0)
  }
})

test('same-number workshop and lecture mistakes can be corrected independently in both grading modes',async()=>{
  const {checks}=await import('../content/cs231n/l2/workshop.ts')
  const right=checks[0].correct
  for(const mode of [{answer:0},{answer:0,l2Answers:{0:0}},{answer:0,l2Answers:{}}]) {
    const entry={...mode,foundationsAnswers:{0:(right+1)%3},foundationsKnown:[1],l2Known:[2]}
    const state=study({2:entry})
    const misses=dailyDeck(state,0).filter(i=>i.kind==='mistake')
    const corrected=recordReview(state,misses.find(i=>i.workshop==='foundations'),right)
    assert.deepEqual(writeStudy(corrected).entries[2],{...entry,foundationsAnswers:{0:right}})
    const main=misses.find(i=>!i.workshop)
    if(mode.l2Answers && !(0 in mode.l2Answers)) assert.equal(main,undefined)
    else {
      const result=recordReview(corrected,main,full(2)[0])
      assert.deepEqual(writeStudy(result).entries[2],{...entry,foundationsAnswers:{0:right},
        ...mode.l2Answers?{l2Answers:{0:full(2)[0]}}:{answer:full(2)[0]}})
    }
  }
})

test('one completed Foundations card rotates per round with no persistence, even in a full deck',async()=>{
  const entries=Object.fromEntries(coreLessons.map(({id})=>[id,{read:true,[mainKey(id)+'Known']:[1,2]}]))
  entries[2].foundationsKnown=[0,3,6]
  entries[11]={}
  const expected=new Set()
  for(const [lesson,key] of [[2,'foundations'],[6,'torch'],[11,'capstone']]) {
    const {checks}=await import('../content/cs231n/l'+lesson+'/workshop.ts')
    entries[lesson][key+'Answers']=Object.fromEntries(checks.map((q,i)=>{
      if(!entries[lesson][key+'Known']?.includes(i)) expected.add(key+'/'+i)
      return [i,(q.correct+1)%3]
    }))
  }
  const state=study(entries),seen=new Set(),cards=new Set()
  for(let day=0;day<24;day++) {
    const deck=dailyDeck(state,day)
    assert.equal(deck.length,8)
    assert.equal(deck.at(-1).kind,'case')
    const recall=deck.filter(i=>i.kind==='recall')
    assert.equal(recall.length,1)
    cards.add(recall[0].index)
    for(const ok of [true,false]) assert.equal(recordReview(state,recall[0],ok),state)
    for(const item of deck.filter(i=>i.kind==='mistake')) seen.add(item.workshop+'/'+item.index)
  }
  assert.deepEqual(cards,new Set([0,3,6]))
  assert.deepEqual(seen,expected)
  assert.deepEqual(writeStudy(state).entries,entries)
})

test('the local date rotates the deck, spreads lectures and keeps quotas and original item identities',()=>{
  const day=reviewDay(new Date(2026,2,8,0,5))
  assert.equal(day,reviewDay(new Date(2026,2,8,23,59)))
  assert.equal(day+1,reviewDay(new Date(2026,2,9,0,1)))
  const entries=Object.fromEntries([...coreLessons,{id:11}].map(({id})=>[id,{
    ...(id>7?{read:true}:{}),[mainKey(id)+'Answers']:{0:(full(id)[0]+1)%3,1:full(id)[1]},[mainKey(id)+'Known']:[0,1]}]))
  const s=study(entries)
  // Isolate card rotation using explicit ratings for the first seven lectures.
  for(const id of [1,2,3,4,5,6,7]){
    s.learningPath??={lessons:{}}
    s.learningPath.lessons[id]={revisit:[2,3]}
  }
  s.learningPath.lessons[8]={sections:[8]}
  s.learningPath.lessons[11]={sections:[7]}
  const deck=dailyDeck(s,day)
  assert.deepEqual(deck,dailyDeck(s,day))
  assert.notDeepEqual(deck,dailyDeck(s,day+1))
  assert.deepEqual(deck.map(x=>x.kind),['new','new','oral','mistake','mistake','known','known','case'])
  assert.equal(new Set(deck.slice(0,7).map(x=>x.lesson)).size,7)
  for(const item of deck.slice(0,7)){
    if(item.kind==='oral') assert.equal(item.lesson,11)
    else if(item.kind==='mistake') assert.equal(item.index,0)
    else assert.equal(item.index<2,item.kind==='known')
  }
  assert.deepEqual(writeStudy(s).entries,entries)
})

test('fixed pools cover every mistake and card even when lecture and item counts share a divisor',()=>{
  for(const [count,allKnown] of [[4,false],[8,true],[9,false]]) {
    const expected=new Set(), entries={}
    let longest=0
    for(const {id} of [...coreLessons,{id:11}].slice(0,count)) {
      const key=mainKey(id), {cards}=chapterFor(id)
      const answers=full(id), known=[]
      longest=Math.max(longest,cards.length)
      for(let i=0;i<cards.length;i++) {
        if(!allKnown && i<4) {
          answers[i]=(answers[i]+1)%3
          expected.add('mistake/'+id+'/'+i)
        }
        const mastered=allKnown || i<cards.length-3
        if(mastered) known.push(i)
        expected.add((mastered?'known':'new')+'/'+id+'/'+i)
      }
      entries[id]={[key+'Answers']:answers,[key+'Known']:known}
    }
    const s=study(entries), seen=new Set()
    // Explicitly enroll every remaining card, including advanced ones.
    s.learningPath={lessons:Object.fromEntries(Object.keys(entries).map(id=>[id,{
      revisit:chapterFor(Number(id)).cards.flatMap((_,i)=>entries[id][mainKey(Number(id))+'Known'].includes(i)?[]:[i]),
    }]))}
    for(let day=0;day<count*longest;day++) {
      for(const item of dailyDeck(s,20317+day)) {
        if(item.kind!=='case') seen.add(item.kind+'/'+item.lesson+'/'+item.index)
      }
    }
    assert.deepEqual(seen,expected)
  }
})

test('fallback fills missing categories without duplicates, unanswered questions or premature cases',()=>{
  const entries={3:{l3Answers:{0:full(3)[0]}},6:{lab:true},11:{favorite:true}}
  assert.deepEqual(dailyDeck(study(entries),0),[])
  entries[3].read=entries[6].read=true
  for(let day=0;day<15;day++){
    const deck=dailyDeck(study(entries),day)
    const cards=deck.slice(0,7).filter(i=>i.kind!=='oral')
    assert.ok(cards.every(i=>i.kind==='new'))
    assert.equal(new Set(cards.map(x=>x.lesson+'/'+x.index)).size,5)
    assert.equal(deck.filter(i=>i.kind==='oral').length,2)
    assert.deepEqual(deck[7].diagnostic.lessons,[3,6])
    assert.equal(dailyDeck(study({6:entries[6]}),day).filter(x=>x.kind==='case').length,0)
  }
  for(const row of diagnostics) {
    assert.ok(row.lessons.length>=2 && row.lessons.every(mainKey))
    for(const [en,zh] of [row.title,row.problem,row.check,row.followUp]){
      assert.match(en,/[a-z]/i)
      assert.match(zh,/\p{Script=Han}/u)
    }
  }
  assert.equal(new Set(diagnostics.map(d=>d.title[0])).size,9)
  assert.equal(diagnostics.length,9)
})

test('new cases require both lectures and give numerical controls in both languages',()=>{
  for(const [ids,value] of [[[4,5],'0.01'],[[2,6],'0/5'],[[3,11],'1/128']]) {
    const [a,b]=ids
    const active=study({[a]:{read:true},[b]:{read:true,practice:b===5}})
    if(b===6) {
      assert.ok(!dailyDeck(active,0).some(i=>i.kind==='case'))
      active.entries[2].chapters={foundations:{known:[4]}}
      assert.ok(!dailyDeck(active,0).some(i=>i.kind==='case'))
      active.entries[6].practice=true
    }
    const item=dailyDeck(active,0).find(i=>i.kind==='case')
    assert.deepEqual(item.diagnostic.lessons,ids)
    if(b===6) assert.deepEqual(reviewTargets([item],[false]),[
      {lesson:2,section:7},{lesson:6,section:'assignment'},{lesson:2,workshop:'foundations',index:4},
    ])
    if(b===11) assert.deepEqual(reviewTargets([item],[false]).at(-1),{lesson:11,section:12,detail:'deeper'})
    for(const text of item.diagnostic.check) assert.ok(text.includes(value))
    assert.ok(!dailyDeck(study({[a]:{read:true}}),0).some(i=>i.kind==='case'))
  }
})

test('diagnostics specify the weight convention and the BN mode for the control',()=>{
  const check=ids=>diagnostics.find(d=>d.lessons.join(',')===ids).check
  const [pixel,layout]=check('1,2')
  assert.match(pixel,/rows of W in XW, columns in Wx/)
  assert.match(layout,/XW.*行.*Wx.*列/)
  for(const text of check('6,11')) {
    assert.match(text,/momentum=0/)
    assert.match(text,/eval\(\)/)
  }
})

test('only current errors are retried, keeping single and chapter scores separate through export',()=>{
  const entries={1:{answer:0,note:'keep'},2:{answer:0,l2Answers:{...full(2),0:0},foundationsKnown:[2],chapters:{opaque:true}},
    3:{answer:1,l3Answers:{},read:true}}
  const s=study(entries)
  const misses=dailyDeck(s,0).filter(x=>x.kind==='mistake')
  assert.deepEqual(misses.map(m=>m.lesson).sort(),[1,2])
  const corrected=misses.reduce((next,item)=>recordReview(next,item,1),s)
  assert.deepEqual(writeStudy(corrected).entries,{...entries,1:{...entries[1],answer:1},2:{...entries[2],l2Answers:full(2)}})
  assert.equal(overview(corrected).tasks.done,overview(s).tasks.done+2)
  assert.ok(!dailyDeck(corrected,0).some(x=>x.kind==='mistake'))
  assert.deepEqual(writeStudy(s).entries,entries)
  assert.throws(()=>recordReview(s,misses[0],3),RangeError)
})

test('card ratings are reversible and preserve lecture, quiz and workshop fields',()=>{
  const entries={2:{read:true,l2Answers:{1:2},l2Known:[2],l2Section:0,foundationsKnown:[2],note:'abc'}}
  const s=study(entries)
  const deck=dailyDeck(s,5)
  const fresh=deck.find(x=>x.kind==='new'),known=deck.find(x=>x.kind==='known')
  const changed=recordReview(recordReview(s,fresh,true),known,false)
  assert.equal(recordReview(changed,fresh,true),changed)
  assert.deepEqual(writeStudy(changed).entries[2],{...entries[2],l2Known:[fresh.index]})
  assert.equal(overview(changed).tasks.done,overview(s).tasks.done)
  assert.throws(()=>recordReview(s,fresh,1),TypeError)
})

test('stage assessments are bilingual standalone drafts using existing guided and interview modes',()=>{
  for(const en of [false,true]){
    const prompts=stagePrompts(en)
    assert.deepEqual(prompts.map(p=>p.mode),['socratic','socratic','socratic','interview'])
    assert.equal(new Set(prompts.map(p=>p.label)).size,4)
    assert.doesNotMatch(prompts[2].question,/L11|GPU|多副本|面试/)
    assert.match(prompts[2].question,/Tiny Transformer/)
    assert.match(prompts[3].label,en?/Optional.*L11/:/选学.*L11/)
    for(const p of prompts){
      assert.equal(p.needs,undefined)
      if(p===prompts[2]) assert.match(p.question,en?/prediction.*verify.*Wait for my explanation/:/预测.*验证.*等我解释/)
      else assert.match(p.question,en?/Wait for my hypothesis/:/等我说出假设/)
      assert.equal(/\p{Script=Han}/u.test(p.question+p.label),!en)
    }
  }
})

test('quick variations cover core readings with a separate response for each misconception',async()=>{
  const {variations}=await vite.ssrLoadModule('/content/cs231n/transfer.ts')
  const {basics}=await vite.ssrLoadModule('/content/cs231n/l6/firstRun.ts')
  assert.deepEqual(workshopChecks.torch.map((_,i)=>basicStep('torch',i)),
    workshopChecks.torch.map((_,i)=>i<basics.length?i:-1))
  for(const {id} of [...coreLessons,{id:11}]) {
    if(id===2) continue // L2 already has the four loss and metric cases.
    const task=variations[id]
    assert.ok(chapterFor(id).guided.core.includes(task.section))
    assert.ok(task.feedback[task.correct])
    for(const lang of [0,1]){
      assert.equal(new Set(task.choices.map(p=>p[lang])).size,3)
      assert.equal(new Set(task.feedback.map(p=>p[lang])).size,3)
      for(const p of [task.question,task.topic,...task.feedback])
        assert.equal(/\p{Script=Han}/u.test(p[lang]),lang===1)
    }
  }
})

test('a requested retry gets a slot without excluding the rest of the learned pool',()=>{
  const entries=Object.fromEntries(coreLessons.map(({id})=>[id,{read:true}]))
  const s=remember(study(entries),{revisit:[4]},8)
  const seen=new Set()
  const start=reviewDay(new Date(2026,11,30))
  for(let day=start;day<start+120;day++){
    const deck=dailyDeck(s,day)
    const ids=deck.filter(i=>i.kind==='new').map(i=>i.lesson+'/'+i.index)
    assert.ok(ids.slice(0,2).includes('8/4'))
    assert.equal(new Set(ids).size,ids.length)
    for(const id of ids) seen.add(id)
  }
  const eligible=coreLessons.flatMap(({id})=>{
    const {cardSections,cardDetails,core}=chapterFor(id).guided
    return cardSections.flatMap((n,i)=>core.includes(n)&&!cardDetails?.[i+1]?[id+'/'+i]:[])
  })
  assert.deepEqual(seen,new Set(eligible))
})

test('round links deduplicate sections, retain corrected mistakes and keep workshop indices',()=>{
  const deck=[
    {lesson:2,kind:'mistake',index:0},{lesson:2,kind:'new',index:3},
    {lesson:2,kind:'known',index:0},{lesson:11,kind:'mistake',workshop:'capstone',index:6},
    {lesson:2,kind:'oral',check:{section:7}},{lesson:3,kind:'new',index:1},
    {kind:'case',diagnostic:diagnostics[0]},
  ]
  assert.deepEqual(reviewTargets(deck,[]),[])
  assert.deepEqual(reviewTargets(deck,[true,false,true,true,false,false,false]),[
    {lesson:2,section:4},{lesson:11,workshop:'capstone',index:6},{lesson:2,section:7},
    {lesson:3,section:2,detail:'deeper'},{lesson:1,section:3},
  ])
})

test('folded cards need explicit practice, then both a miss and a retry link to the right fold',async()=>{
  const manual={1:[3],2:[6,7],3:[2,3,5,9],4:[4],5:[5,6],6:[6,8,10],7:[1],11:[1,2,5,6,12]}
  for(const [key,numbers] of Object.entries(manual)){
    const lesson=Number(key)
    const {sections}=await vite.ssrLoadModule('/content/cs231n/l'+key+'/sections.ts')
    const plain=study({[lesson]:{read:true}})
    for(let day=0;day<60;day++)
      assert.ok(!dailyDeck(plain,day).some(i=>i.kind==='new'&&numbers.includes(i.index+1)))
    for(const n of numbers){
      const section=lesson===4?3:n
      const detail=sections[section-1].detail.level
      const original=study({[lesson]:{['l'+key+'Known']:[n-1]}})
      const [known]=dailyDeck(original,0)
      assert.deepEqual(known,{lesson,kind:'known',index:n-1})
      const forgotten=recordReview(original,known,false)
      const [pending]=dailyDeck(forgotten,1)
      assert.deepEqual(pending,{lesson,kind:'new',index:n-1})
      const oral={lesson,kind:'oral',check:{section}}
      for(const list of [[known],[pending],[pending,oral],[oral,pending]])
        assert.deepEqual(reviewTargets(list,list.map(()=>false)),[{lesson,section,detail}])
      assert.deepEqual(dailyDeck(recordReview(forgotten,pending,true),2),[known])
    }
  }
})

test('each saved quiz index points to a reading section, even when quiz and reading order differ',async()=>{
  for(const id of [1,2,3,4,5,6,7,8,11]){
    const {sections}=await vite.ssrLoadModule('/content/cs231n/l'+id+'/sections.ts')
    const {questions,questionSections,questionDetails}=chapterFor(id)
    assert.equal(questionSections.length,questions.length)
    for(const n of questionSections) assert.ok(sections[n-1]?.heading[1])
    for(const [number,level] of Object.entries(questionDetails??{})){
      const section=questionSections[number-1]
      assert.equal(sections[section-1].detail.level,level)
      const item={kind:'mistake',lesson:id,index:number-1}
      assert.deepEqual(reviewTargets([item],[true]),[{lesson:id,section,detail:level}])
    }
  }
  assert.equal(chapterFor(3).questionDetails[9],'advanced')
  assert.equal(chapterFor(6).questionDetails[6],undefined)
  assert.equal(chapterFor(6).questionDetails[10],'deeper')
  assert.equal(chapterFor(11).questionDetails[12],undefined)
  assert.deepEqual([1,2,3,4,5,6,7,8,11].map(id=>chapterFor(id).questionSections[0]),[2,4,2,2,4,6,1,3,1])
})

test('quiz return targets contain the actual formula or example inside the advertised fold',async()=>{
  for(const [lesson,question,section,topic] of [
    [1,4,4,'\\theta\\leftarrow'],[3,2,2,'λw²/2'],[3,4,4,'\\lceil N/B'],
    [5,2,1,'HOG'],[6,2,1,'18C^2'],[8,6,6,"O'=\\Pi O"],
  ]){
    const {sections}=await vite.ssrLoadModule('/content/cs231n/l'+lesson+'/sections.ts')
    const detail=sections[section-1].detail
    const item={kind:'mistake',lesson,index:question-1}
    assert.deepEqual(reviewTargets([item],[true]),[{lesson,section,detail:detail.level}])
    assert.ok(detail.blocks.some(b=>[...b.text,b.math??''].some(s=>s.includes(topic))),topic)
  }
})

test('core takeaways end with a conclusion in both languages',async()=>{
  for(const id of [1,2,3,4,5,6,7,8,11]){
    const {sections}=await vite.ssrLoadModule('/content/cs231n/l'+id+'/sections.ts')
    for(const n of chapterFor(id).guided.core) for(const text of sections[n-1].tip)
      assert.doesNotMatch(text,/[?？]\s*$/,'L'+id+' section '+n)
  }
})

test('each reading mark enrolls exactly the matching topic and no unrelated card',async()=>{
  const topics={
    1:[[0],[1],['oral'],[3],[4]],
    2:[[0],[1],[2],[3],[4],['oral'],['oral'],[7],[8],[9]],
    3:[[0],['oral'],['oral'],[3],['oral'],[5],[6],[7],['oral','oral'],[9]],
    4:[[0],[1,2],['oral'],[4],['oral'],[5],[6],[7]],
    5:[[0],[1],[2],[3],['oral'],['oral'],[6],[7]],
    6:[[0],[1],[2],[3],[4],['oral'],[6],['oral'],[8],['oral']],
    7:[['oral'],[1],[2],[3],[4],[5],[6],[7],[8],[9]],
    8:[[0],[1],[2],[3],[4],[5],[6],[7],[8],[9],[10]],
  }
  for(const id of [1,2,3,4,5,6,7,8]) {
    const {sections}=await vite.ssrLoadModule('/content/cs231n/l'+id+'/sections.ts')
    const {guided,cards}=chapterFor(id)
    assert.equal(guided.cardSections.length,cards.length)
    assert.deepEqual(guided.core,sections.flatMap((s,i)=>s.optional?[]:[i+1]))
    assert.equal(sections.length,topics[id].length)
    for(const i of sections.keys()){
      const s=remember(study({}),{sections:[i]},id)
      const deck=dailyDeck(s,0)
      assert.ok(deck.every(item=>item.lesson===id &&
        (item.kind==='new' || (item.kind==='oral' && item.check.section===i+1))))
      assert.deepEqual(deck.map(item=>item.index??item.kind).sort(),topics[id][i],'L'+id+' §'+(i+1))
    }
  }
})

test('120 days of core-only study cover the essentials without advanced questions or coding cases',()=>{
  const entries={}, sections=study({})
  sections.learningPath={lessons:{}}
  for(const id of [1,2,3,4]){
    entries[id]={read:true}
    sections.learningPath.lessons[id]={sections:chapterFor(id).guided.core.map(n=>n-1)}
  }
  const seen=new Set(), oral=new Set()
  for(let day=21912;day<22032;day++){
    const deck=dailyDeck(sections,day)
    assert.deepEqual(deck,dailyDeck(study(entries),day))
    assert.equal(deck.length,8)
    assert.deepEqual(deck.at(-1).diagnostic.lessons,[1,2])
    assert.equal(deck.filter(item=>item.kind==='oral').length,1)
    for(const item of deck.slice(0,-1)){
      if(item.kind==='oral') oral.add(item.lesson+'/'+item.check.section)
      else {
        assert.equal(item.kind,'new')
        seen.add(item.lesson+'/'+item.index)
      }
    }
  }
  assert.deepEqual(oral,new Set(['1/3','2/6','2/7','3/2','3/3','3/5','3/9','4/3','4/5']))
  assert.deepEqual(seen,new Set(['1/0','1/1','1/3','2/0','2/1','2/2','2/3','2/4',
    '3/0','3/3','4/0','4/1','4/2']))
  const cases=s=>dailyDeck(s,0).filter(x=>x.kind==='case').map(x=>x.diagnostic.lessons)
  assert.deepEqual(cases(study({3:{read:true,practice:true},4:{read:true}})),[])
  assert.deepEqual(cases(remember(study({3:{read:true},4:{practice:true}}),{sections:[0,1,2]},4)),[])
  assert.deepEqual(cases(study({3:{read:true},4:{read:true,practice:true}})),[[3,4]])
  const guided=study({11:{read:true}})
  const oral11=new Set()
  for(let d=0;d<30;d++) for(const item of dailyDeck(guided,d)){
    assert.equal(item.kind,'oral')
    oral11.add(item.check.section)
  }
  assert.deepEqual(oral11,new Set([1,2,5,6,12]))
  assert.ok(dailyDeck(remember(guided,{sections:[10]},11),0).some(i=>i.kind==='new'&&i.index===10))
})

test('an explicit revisit survives reload and backup even without reading marks or other activity',()=>{
  const answer=(full(4)[3]+1)%3
  const old=remember(study({4:{l4Known:[3],l4Answers:{3:answer}},2:{note:'keep'}}),{recap:true})
  const wrong={lesson:4,kind:'mistake',index:3}
  const known={lesson:4,kind:'known',index:3}
  assert.deepEqual(dailyDeck(old,1),[wrong,known])
  const pending=readStudy(writeStudy(recordReview(old,known,false)))
  assert.equal(pending.lesson,2)
  assert.deepEqual(pending.learningPath.lessons[2],{recap:true})
  assert.deepEqual(pending.learningPath.lessons[4],{revisit:[3]})
  assert.deepEqual(positionChanges(pending,old),[{id:'4',sections:[],forgotten:[4],moved:false}])
  const card={...known,kind:'new'}
  assert.deepEqual(dailyDeck(pending,2),[card,wrong])
  assert.equal(recordReview(pending,card,false),pending)
  const resolved=recordReview(pending,card,true)
  assert.deepEqual(writeStudy(resolved).entries,writeStudy(old).entries)
  assert.deepEqual(resolved.learningPath.lessons[4].revisit,[])
  const mixed=remember(old,{revisit:[3]},4)
  assert.deepEqual(recordReview(mixed,known,false),pending)
  assert.deepEqual(recordReview(mixed,known,true),resolved)
  assert.deepEqual(positionChanges(old,remember(old,{recap:true},1)),[{id:'1',sections:[],forgotten:[],moved:true}])
})

test('sequence recall only enrolls core cards, with an oral check instead of the parameter derivation',()=>{
  const seen=new Set(), core=study({7:{read:true},8:{read:true}})
  const marked=remember(remember(study({}),{sections:[0,1,2,3,4,5,6]},7),{sections:[0,1,2,3,4,5,6,7]},8)
  for(let day=0;day<120;day++) {
    const deck=dailyDeck(core,day)
    assert.deepEqual(deck,dailyDeck(marked,day))
    assert.equal(deck.length,8)
    assert.equal(new Set(deck.slice(0,7).map(i=>i.lesson+'/'+(i.index??i.kind))).size,7)
    assert.deepEqual(deck.at(-1).diagnostic.lessons,[7,8])
    for(const i of deck.slice(0,7)) seen.add(i.lesson+'/'+(i.index??i.kind))
  }
  assert.deepEqual(seen,new Set(['7/oral','7/1','7/2','7/3','7/4','7/5','7/6',
    '8/0','8/1','8/2','8/3','8/4','8/5','8/6','8/7']))
  assert.ok(dailyDeck(remember(marked,{sections:[0,1,2,3,4,5,6]},8),0).every(i=>i.kind!=='case'))
})

test('CNN core review covers both lectures without code, folded derivations or optional sections',()=>{
  const state=study({5:{read:true},6:{read:true}})
  const cards=new Set(), prompts=new Set()
  for(let day=20800;day<20920;day++){
    const deck=dailyDeck(state,day)
    assert.equal(deck.length,8)
    for(const item of deck){
      if(item.kind==='oral') prompts.add(item.lesson+'/'+item.check.section)
      else {
        assert.equal(item.kind,'new')
        cards.add(item.lesson+'/'+item.index)
      }
    }
  }
  assert.deepEqual(cards,new Set(['5/0','5/1','5/2','5/3','5/7','6/0','6/2','6/3']))
  assert.deepEqual(prompts,new Set(['5/5','5/6','6/6','6/8','6/10']))
  const before=study({4:{read:true},5:{read:true},6:{watched:true,torchSection:2}})
  assert.ok(!dailyDeck(before,0).some(item=>item.kind==='case'||item.lesson===6))
  const section=remember(study({}),{sections:[6]},5)
  assert.deepEqual(dailyDeck(section,0),[{kind:'new',lesson:5,index:6}])
  const old=study({5:{l5Known:[4]},6:{l6Known:[9],l6Answers:{8:(full(6)[8]+1)%3}}})
  const deck=dailyDeck(old,0)
  assert.equal(deck.length,3)
  assert.deepEqual(deck.map(item=>item.kind).sort(),['known','known','mistake'])
})

test('optional memory case needs both sections and links to them on a miss',()=>{
  const core=study({8:{read:true},11:{read:true}})
  const cache=remember(core,{sections:[8]},8)
  const recompute=remember(core,{sections:[7]},11)
  const hasCase=s=>dailyDeck(s,0).find(i=>i.kind==='case')
  for(const s of [core,cache,recompute]) assert.equal(hasCase(s),undefined)
  const item=hasCase(remember(cache,{sections:[7]},11))
  assert.deepEqual(reviewTargets([item],[false]),[{lesson:8,section:9},{lesson:11,section:8}])
  assert.deepEqual(reviewTargets([item],[true]),[])
})

test('oral prompts rotate lectures, spare slots fit short Foundations rounds without duplicates',()=>{
  const active=study({1:{read:true},3:{read:true},11:{read:true}})
  const days=Array.from({length:12},(_,day)=>dailyDeck(active,day).find(i=>i.kind==='oral').lesson)
  for(let i=0;i<10;i++) assert.equal(new Set(days.slice(i,i+3)).size,3)
  const supplements=study({2:{foundationsKnown:[0,3,5]}})
  const round=dailyDeck(supplements,0)
  assert.deepEqual(round.map(i=>i.index),[0,3])
  assert.deepEqual(reviewTargets(round,[false,true]),[{lesson:2,workshop:'foundations',index:0,card:true}])
  assert.deepEqual(dailyDeck(supplements,1).map(i=>i.index),[3,5])
})
