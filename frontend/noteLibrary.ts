import type { Study } from './journal'
import type { Lesson } from '../content/cs231n/lessons'

type Note = { id:string; text:string; lesson?:Lesson }

export function notesFor(study:Study,lessons:Lesson[]):Note[] {
  return Object.entries(study.entries).flatMap(([id,entry])=>
    entry.note?.trim() ? [{id,text:entry.note,lesson:lessons.find(l=>String(l.id)===id)}] : [])
}

export function formatSelection(value:string,start:number,end:number,mark:string) {
  const selected=value.slice(start,end)
  const inline=mark==='`'
  const prefix=inline || !start || value[start-1]==='\n' ? mark : '\n'+mark
  const content=inline ? selected : selected.replaceAll('\n','\n'+mark)
  const suffix=inline ? mark : ''
  const from=start+prefix.length
  const note=value.slice(0,start)+prefix+content+suffix+value.slice(end)
  return {note,start:from,end:from+content.length}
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
    let offset=Math.max(0,start-32), limit=Math.min(text.length,end+90)
    // Keep the UTF-16 selection indices, but never cut a surrogate pair in the snippet.
    if(/[\uDC00-\uDFFF]/.test(text.charAt(offset))) offset--
    if(/[\uDC00-\uDFFF]/.test(text.charAt(limit))) limit++
    return [{...note,start,end,before:(offset?'…':'')+text.slice(offset,start),
      hit:text.slice(start,end),after:text.slice(end,limit)+(limit<text.length?'…':'')}]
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
    if (left!==right && (left.trim() || right.trim()))
      (left.trim()?(right.trim()?changed:removed):added).push('L'+key)
  }
  return {added,changed,removed}
}
