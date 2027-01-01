import test from 'node:test'
import assert from 'node:assert/strict'
import {noteBlocks} from '../frontend/noteBlocks.ts'
import {formatSelection,notesFor,searchNotes,notebookMarkdown,noteChanges} from '../frontend/noteLibrary.ts'
import {lessons} from '../content/cs231n/lessons.ts'
import {lectureChanges,readStudy,workshopChanges,writeStudy} from '../frontend/progress.ts'

test('restore identifies individual losses even with equal totals, partial quizzes and archived entries',()=>{
  const current=readStudy({entries:{
    2:{favorite:true,watched:true,l2Answers:{0:0,2:1,3:1},l2Known:[9,0,2],l2Section:4,
      foundationsKnown:[2],foundationsAnswers:{1:0}},
    3:{read:true,lab:true,practice:true,reviewed:true},
    5:{answer:1},
    9:{favorite:true},
    12:{answer:0},
  }})
  const backup=readStudy({entries:{
    2:{l2Answers:{0:2,1:1,3:1},l2Known:[1,2,3],foundationsKnown:[2]},
    4:{watched:true,read:true,lab:true,practice:true,reviewed:true,favorite:true},
    5:{answer:1,l5Answers:{}},
    12:{answer:2},
  }})
  const empty={answers:[],removed:[],section:undefined,flags:[],answer:false,quizMode:undefined}
  assert.deepEqual(lectureChanges(current,backup),[
    {...empty,id:'2',flags:['watched','favorite'],answers:[1,3],removed:[1,10],section:[5,1]},
    {...empty,id:'3',flags:['read','lab','practice','reviewed']},
    {...empty,id:'5',quizMode:'chapter'},
    {...empty,id:'9',flags:['favorite']},
    {...empty,id:'12',answer:true},
  ])
  const [foundations]=workshopChanges(current,backup)
  assert.deepEqual(foundations.answers,[2])
  assert.deepEqual(foundations.removed,[])
  assert.deepEqual(lectureChanges(current,readStudy(writeStudy(current))),[])
})

test('restore reports grading and assignment switches even without changed answers or marks',()=>{
  const single=readStudy({lesson:2,tab:'assignment',entries:{2:{answer:0},6:{torchOpen:false}}})
  const chapter=readStudy({lesson:2,tab:'assignment',entries:{
    2:{answer:0,l2Answers:{},foundationsOpen:true},6:{torchOpen:true},11:{capstoneOpen:true},
  }})
  for (const [from,to,mode,open] of [[chapter,single,'single',false],[single,chapter,'chapter',true]]) {
    assert.deepEqual(lectureChanges(from,to).map(row=>[row.id,row.quizMode]),[['2',mode]])
    assert.deepEqual(workshopChanges(from,to).map(row=>[row.lesson,row.open]),
      [[2,open],[6,open],[11,open]])
  }
  const blank=readStudy({entries:{2:{l2Answers:{}},12:{answer:1}}})
  assert.deepEqual(lectureChanges(readStudy({entries:{2:{},12:{}}}),blank),[])
  assert.ok(workshopChanges(single,blank).every(row=>row.open===undefined))
})

test('restore compares confirmed workshop steps even when lecture totals or counts match',()=>{
  const raw={entries:{
    2:{l2Known:[1],foundationsKnown:[0,1,2,3,4,5,6,7]},
    6:{torchKnown:[6,4,1]},
    11:{capstoneAnswers:{0:1}},
  }}
  const current=readStudy(raw)
  const backup=readStudy({entries:{2:{l2Known:[1]},6:{torchKnown:[1,3,5]},11:{capstoneKnown:[0]}}})
  const changes=workshopChanges(current,backup)
  assert.deepEqual(changes.map(({lesson,before,after,size,removed})=>[lesson,before,after,size,removed]),[
    [2,8,0,8,[1,2,3,4,5,6,7,8]],
    [6,3,3,7,[5,7]],
    [11,0,1,8,[]],
  ])
  const empty=readStudy({entries:{}})
  const basic=readStudy({entries:{11:{capstoneKnown:[0,1,2,6,7]}}})
  assert.deepEqual(workshopChanges(basic,backup).find(row=>row.lesson===11).removed,[2,3,7,8])
  assert.ok(workshopChanges(empty,current).every(row=>row.before===0 && !row.removed.length))
  assert.deepEqual(writeStudy(current),raw)
})

test('notebook groups headings, excerpts, lists and multiline math without interpreting fenced text',()=>{
  const raw=['## Meaning','> **First**','> ','> - $x$','- a','- b','3. three','4. four',
    '```python','# comment','- value','> literal','```','$$','x','- y','$$','next'].join('\r\n')
  const parts=noteBlocks(raw)
  assert.deepEqual(parts,[
    {kind:'heading',level:2,text:'Meaning'},
    {kind:'quote',text:'**First**\n\n- $x$'},
    {kind:'list',items:['a','b']},
    {kind:'list',start:3,items:['three','four']},
    {kind:'code',text:'# comment\n- value\n> literal'},
    {kind:'paragraph',text:'$$\nx\n- y\n$$'},
    {kind:'paragraph',text:'next'},
  ])
  assert.deepEqual(noteBlocks(parts[1].text).at(-1),{kind:'list',items:['$x$']})
  assert.deepEqual(noteBlocks('```js\n# incomplete'),[{kind:'code',text:'# incomplete'}])
  assert.deepEqual(noteBlocks(' \n \n'),[])
})

test('formatting selects through the last list or quote line and keeps code delimiters outside',()=>{
  for(const mark of ['- ','> ']) {
    const formatted=formatSelection('alpha\nbeta',0,10,mark)
    assert.equal(formatted.note,mark+'alpha\n'+mark+'beta')
    assert.equal(formatted.note.slice(formatted.start,formatted.end),'alpha\n'+mark+'beta')
    const text='🎯甲\n\n乙'
    const part=formatSelection('x'+text+'!',1,1+text.length,mark)
    assert.equal(part.note,'x\n'+mark+'🎯甲\n'+mark+'\n'+mark+'乙!')
    assert.equal(part.note.slice(part.start,part.end),'🎯甲\n'+mark+'\n'+mark+'乙')
  }
  assert.deepEqual(formatSelection('abc',1,2,'`'),{note:'a`b`c',start:2,end:3})
  assert.deepEqual(formatSelection('',0,0,'`'),{note:'``',start:1,end:1})
  assert.deepEqual(formatSelection('x\n',2,2,'- '),{note:'x\n- ',start:4,end:4})
})

test('mixed line endings and emoji use editor offsets, preserving the original backup text',()=>{
  const note='A\r\nB\rC\n🎯TARGET_FINAL. end'
  const notes=notesFor({entries:{11:{note}}},lessons)
  const [hit]=searchNotes(notes,'target_final')
  assert.equal(hit.start,8)
  assert.equal('A\nB\nC\n🎯TARGET_FINAL. end'.slice(hit.start,hit.end),'TARGET_FINAL')
  assert.ok(notebookMarkdown(notes).includes(note))
})

test('literal note search preserves UTF-16 selection offsets, titles, archived notes and Markdown',()=>{
  const text='🎯 注意力\nQ[k]+(v)* = **3**'
  const from={entries:{2:{note:' '},8:{note:text},9:{note:'archived'},11:{note:'old'}}}
  const notes=notesFor(from,lessons)
  assert.equal(notes.length,3)
  const [hit]=searchNotes(notes,'q[K]+(V)*')
  assert.equal(hit.id,'8')
  assert.equal(text.slice(hit.start,hit.end),'Q[k]+(v)*')
  for (const term of ['L8','Transformer','注意力']) assert.equal(searchNotes(notes,term)[0].id,'8')
  assert.equal(searchNotes(notes,'archived')[0].lesson,undefined)
  assert.deepEqual(searchNotes(notes,'[unclosed'),[])
  const md=notebookMarkdown(notes)
  assert.ok(md.includes(text) && md.includes('## L9\n\narchived') && !md.includes('## L2 '))
  const to={entries:{2:{note:' '},3:{note:'new'},8:{note:text},9:{note:'changed'}}}
  assert.deepEqual(noteChanges(from,to),{added:['L3'],changed:['L9'],removed:['L11']})
})

test('single-line fences, nested quotes and multi-line equations preserve their boundaries',()=>{
  const math='$$a\n- b$$'
  const bracket='\\[a\n> x\\]'
  assert.deepEqual(noteBlocks('```x = 1```\nnext\n'+math+'\n'+bracket+'\n> > inner'),[
    {kind:'code',text:'x = 1'},{kind:'paragraph',text:'next'},
    {kind:'paragraph',text:math},{kind:'paragraph',text:bracket},{kind:'quote',text:'> inner'},
  ])
})

test('note matches preserve emoji across snippet edges and ignore whitespace-only backups',()=>{
  const note='😀'+'a'.repeat(31)+'hit'+'b'.repeat(89)+'😀'
  const [hit]=searchNotes(notesFor({entries:{1:{note}}},lessons),'hit')
  assert.equal(hit.before+hit.hit+hit.after,note)
  assert.equal(note.slice(hit.start,hit.end),'hit')
  assert.deepEqual(noteChanges({entries:{}},{entries:{2:{note:' \n '}}}),{added:[],removed:[],changed:[]})
})
