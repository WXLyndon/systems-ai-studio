import assert from 'node:assert/strict'
import {after, test} from 'node:test'
import {createServer} from 'vite'
import {stagePrompts} from '../frontend/tutorPrompts.ts'

const vite=await createServer({configFile:false,envDir:false,server:{middlewareMode:true,ws:false,watch:null},
  optimizeDeps:{noDiscovery:true}})
after(()=>vite.close())
const load=path=>vite.ssrLoadModule('/frontend/'+path+'.ts')
const {dailyDeck,overview,recordReview,reviewDay,coreLessons}=await load('review')
const {readStudy,writeStudy,mainKey}=await load('progress')
const {chapterFor}=await load('chapters')
const {diagnostics}=await vite.ssrLoadModule('/content/cs231n/diagnostics.ts')
const study=entries=>readStudy({lesson:2,language:'stack',tab:'concepts',entries})
const full=id=>Object.fromEntries(chapterFor(id).questions.map((q,i)=>[i,q.correct]))

test('core task and workshop totals follow grading rules and exclude optional lectures',()=>{
  const flags={watched:true,read:true,lab:true,practice:true,reviewed:true}
  const all=Object.fromEntries(coreLessons.map(({id})=>[id,{...flags,[mainKey(id)+'Answers']:full(id)}]))
  all[12]={...flags,answer:0}
  all[2].foundationsKnown=[0,4]
  all[6].torchKnown=[6]
  all[11].capstoneKnown=[1,2,3]
  const result=overview(study(all))
  assert.deepEqual(result.tasks,{done:54,total:54})
  assert.deepEqual(result.steps,{done:6,total:21})
  assert.deepEqual(result.workshops.map(w=>[w.done,w.size]),[[2,8],[1,7],[3,6]])
  delete all[11].l11Answers[11]
  assert.equal(overview(study(all)).tasks.done,53)
  assert.equal(overview(study({1:{answer:1}})).tasks.done,1)
  assert.equal(overview(study({1:{answer:1,l1Answers:{}}})).tasks.done,0)
})

test('empty, metadata-only, workshop-only and optional records do not bring in unstudied topics',()=>{
  const empty=study({1:{favorite:true},2:{foundationsKnown:[1]},3:{note:'private'},4:{l4Answers:{},l4Known:[]},
    6:{torchOpen:true},8:{watched:false},12:{watched:true},99:{answer:1}})
  assert.deepEqual(dailyDeck(empty,1),[])
  const short=dailyDeck(study({1:{l1Section:0},11:{favorite:true}}),3)
  assert.equal(short.length,5)
  assert.deepEqual(short.map(x=>x.index).sort(),[0,1,2,3,4])
  assert.ok(short.every(x=>x.kind==='new' && x.lesson===1))
  const mastered=dailyDeck(study({1:{l1Known:[0,1,2,3,4]}}),2)
  assert.equal(mastered.length,5)
  assert.ok(mastered.every(x=>x.kind==='known'))
})

test('the local date rotates the deck, spreads lectures and keeps quotas and original item identities',()=>{
  const day=reviewDay(new Date(2026,2,8,0,5))
  assert.equal(day,reviewDay(new Date(2026,2,8,23,59)))
  assert.equal(day+1,reviewDay(new Date(2026,2,9,0,1)))
  const entries=Object.fromEntries(coreLessons.map(({id})=>[id,{
    [mainKey(id)+'Answers']:{0:(full(id)[0]+1)%3,1:full(id)[1]},[mainKey(id)+'Known']:[0,1]}]))
  const s=study(entries)
  const deck=dailyDeck(s,day)
  assert.deepEqual(deck,dailyDeck(s,day))
  assert.notDeepEqual(deck,dailyDeck(s,day+1))
  assert.deepEqual(deck.map(x=>x.kind),['new','new','new','mistake','mistake','known','known','case'])
  assert.equal(new Set(deck.slice(0,7).map(x=>x.lesson)).size,7)
  for(const item of deck.slice(0,7)){
    if(item.kind==='mistake') assert.equal(item.index,0)
    else assert.equal(item.index<2,item.kind==='known')
  }
  assert.deepEqual(writeStudy(s).entries,entries)
})

test('fixed pools cover every mistake and card even when lecture and item counts share a divisor',()=>{
  for(const [count,allKnown] of [[4,false],[8,true],[9,false]]) {
    const expected=new Set(), entries={}
    let longest=0
    for(const {id} of coreLessons.slice(0,count)) {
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
  for(let day=0;day<15;day++){
    const deck=dailyDeck(study(entries),day)
    const cards=deck.slice(0,7)
    assert.ok(cards.every(i=>i.kind==='new'))
    assert.equal(new Set(cards.map(x=>x.lesson+'/'+x.index)).size,7)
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
  assert.equal(new Set(diagnostics.map(d=>d.title[0])).size,6)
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
    assert.deepEqual(prompts.map(p=>p.mode),['socratic','socratic','interview'])
    assert.equal(new Set(prompts.map(p=>p.label)).size,3)
    for(const p of prompts){
      assert.equal(p.needs,undefined)
      assert.match(p.question,en?/Wait for my hypothesis/:/等我说出假设/)
      assert.equal(/\p{Script=Han}/u.test(p.question+p.label),!en)
    }
  }
})
