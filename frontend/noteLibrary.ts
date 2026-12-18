import type { Study } from './journal'
import type { Lesson } from '../content/cs231n/lessons'

type Note = { id:string; text:string; lesson?:Lesson }

export function notesFor(study:Study,lessons:Lesson[]):Note[] {
  return Object.entries(study.entries).flatMap(([id,entry])=>
    entry.note?.trim() ? [{id,text:entry.note,lesson:lessons.find(l=>String(l.id)===id)}] : [])
}

export function searchNotes(notes:Note[],input:string) {
  const query=input.trim()
  const pattern=query && new RegExp(query.replace(/[.*+?()^${}|[\]\\]/g,'\\$&'),'iu')
  return notes.flatMap(note=>{
    // Textarea selection indices count UTF-16 units after newline normalization.
    // Keep the original note intact for exports and backups.
    const text=note.text.replace(/\r\n?/g,'\n')
    const match=pattern?pattern.exec(text):null
    if (pattern && !match && !pattern.test(['L'+note.id,...(note.lesson?.title??[])].join(' '))) return []
    const start=match?.index??0
    const end=start+(match?.[0].length??0)
    const offset=Math.max(0,start-32)
    return [{...note,start,end,before:(offset?'…':'')+text.slice(offset,start),
      hit:text.slice(start,end),after:text.slice(end,end+90)+(end+90<text.length?'…':'')}]
  })
}

export function notebookMarkdown(notes:Note[]) {
  return '# CS231n\n\n'+notes.map(n=>'## L'+n.id+(n.lesson?' · '+n.lesson.title.join(' / '):'')+
    '\n\n'+n.text).join('\n\n---\n\n')+'\n'
}

export function noteChanges(from:Study,to:Study) {
  const before=new Map(Object.entries(from.entries)),after=new Map(Object.entries(to.entries))
  const keys=new Set([...before.keys(),...after.keys()])
  const added:string[]=[],removed:string[]=[],changed:string[]=[]
  for (const key of keys) {
    const left=before.get(key)?.note??''
    const right=after.get(key)?.note??''
    if (left!==right) (left?(right?changed:removed):added).push('L'+key)
  }
  return {added,changed,removed}
}
