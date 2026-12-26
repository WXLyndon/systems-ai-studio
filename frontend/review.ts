import { diagnostics, type Diagnostic } from '../content/cs231n/diagnostics'
import { groups, lessons } from '../content/cs231n/lessons'
import { chapterFor } from './chapters'
import { completed, type Entry, type Study } from './journal'
import { mainKey, updateProgress, workshopFor } from './progress'

export const coreLessons=lessons.filter(l=>groups.some(g=>!('optional' in g && g.optional) && g.ids.includes(l.id)))

export function overview(study:Study) {
  const tasks=coreLessons.map(l=>completed(study.entries[l.id]??{},l)).flat()
  const workshops=coreLessons.flatMap(({id})=>{
    const w=workshopFor(id)
    return w ? [{...w,done:study.entries[id]?.chapters?.[w.key]?.known?.length??0}] : []
  })
  return {
    tasks:{done:tasks.filter(Boolean).length,total:tasks.length},
    steps:{done:workshops.reduce((n,w)=>n+w.done,0),total:workshops.reduce((n,w)=>n+w.size,0)},
    workshops,
  }
}

type Exercise = {lesson:number; index:number; kind:'new'|'known'|'mistake'}
export type ReviewItem = Exercise | {kind:'case'; diagnostic:Diagnostic}

function started(entry:Entry,id:number) {
  const progress=entry.chapters?.[mainKey(id)!]
  return entry.watched || entry.read || entry.lab || entry.practice || entry.reviewed ||
    entry.answer!==undefined || progress?.section!==undefined || !!progress?.known?.length ||
    !!Object.keys(progress?.answers??{}).length
}

// Use the local calendar date, including on days with a clock change.
export function reviewDay(now:Date) {
  return Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/86400000
}

function rotate<T>(items:T[],offset:number) {
  if(!items.length) return items
  const start=offset%items.length
  return items.slice(start).concat(items.slice(0,start))
}

// Take one item per lecture before taking a second from the same lecture.
function interleave(rows:Exercise[][],seed:number) {
  const active=rows.filter(row=>row.length)
  if(!active.length) return []
  // Each lecture returns to the first slot once per cycle. Advance its first
  // item by one then, even when the two rotation lengths share a divisor.
  const cycle=Math.floor(seed/active.length)
  const lists=rotate(active,seed).map((row,slot)=>rotate(row,cycle+slot+row[0].lesson))
  const out:Exercise[]=[]
  for(let i=0;lists.some(list=>i<list.length);i++)
    for(const list of lists) if(i<list.length) out.push(list[i])
  return out
}

export function dailyDeck(study:Study,seed:number):ReviewItem[] {
  const active=coreLessons.map(l=>l.id).filter(id=>started(study.entries[id]??{},id))
  const pools=active.map(lesson=>{
    const entry=study.entries[lesson], progress=entry.chapters?.[mainKey(lesson)!]
    const {questions,cards}=chapterFor(lesson)!
    const answers:Record<number,number|undefined>=progress?.answers??{0:entry.answer}
    const row:Record<Exercise['kind'],Exercise[]>={new:[],known:[],mistake:[]}
    questions.forEach((q,index)=>{
      if(answers[index]!==undefined && answers[index]!==q.correct)
        row.mistake.push({kind:'mistake',lesson,index})
    })
    cards.forEach((_,index)=>{
      const kind=progress?.known?.includes(index)?'known':'new'
      row[kind].push({kind,lesson,index})
    })
    return row
  })
  // Stagger the three starting lectures so rich pools can cover seven different lectures.
  const fresh=interleave(pools.map(p=>p.new),seed)
  const missed=interleave(pools.map(p=>p.mistake),seed+3)
  const known=interleave(pools.map(p=>p.known),seed+5)
  const cases=diagnostics.filter(c=>c.lessons.every(id=>active.includes(id)))
  const diagnostic=rotate(cases,seed)[0]
  const items:ReviewItem[]=[...fresh.slice(0,3),...missed.slice(0,2),...known.slice(0,2),
    ...missed.slice(2),...fresh.slice(3),...known.slice(2)].slice(0,diagnostic?7:8)
  if(diagnostic) items.push({kind:'case',diagnostic})
  return items
}

export function recordReview(study:Study,item:Exercise,result:boolean|number):Study {
  const {lesson,index,kind}=item
  const entry=study.entries[lesson]
  const key=mainKey(lesson)!
  const progress=entry.chapters?.[key]
  let changed:Entry
  if(kind==='mistake') {
    if(typeof result!=='number' || !Number.isInteger(result) || result<0 || result>2) throw new RangeError('Expected option index')
    // Preserve the explicit upgrade boundary, including a started but empty map.
    changed=progress?.answers
      ?updateProgress(entry,key,{answers:{...progress.answers,[index]:result}})
      :{...entry,answer:result}
  } else {
    if(typeof result!=='boolean') throw new TypeError('Expected mastery decision')
    const known=progress?.known??[]
    if(known.includes(index)===result) return study
    changed=updateProgress(entry,key,{known:result?[...known,index]:known.filter(i=>i!==index)})
  }
  return {...study,entries:{...study.entries,[lesson]:changed}}
}
