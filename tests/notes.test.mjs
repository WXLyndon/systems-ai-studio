import test from 'node:test'
import assert from 'node:assert/strict'
import {noteBlocks} from '../frontend/noteBlocks.ts'
import {notesFor,searchNotes,notebookMarkdown,noteChanges} from '../frontend/noteLibrary.ts'
import {lessons} from '../content/cs231n/lessons.ts'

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
