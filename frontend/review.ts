import type { LecturePath } from '../content/cs231n/chapter'
import { diagnostics, type Diagnostic } from '../content/cs231n/diagnostics'
import { checks as foundations } from '../content/cs231n/l2/workshopPractice'
import { checks as torch, torchCore } from '../content/cs231n/l6/workshopPractice'
import { checks as capstone, tinyCore } from '../content/cs231n/l11/workshopPractice'
import { groups, lessons } from '../content/cs231n/lessons'
import { chapterFor, type Detail } from './chapters'
import { completed, type Entry, type Study } from './journal'
import { coreProgress, rateCard, remember } from './learningPath'
import { mainKey, updateProgress, workshopFor, type WorkshopKey } from './progress'

export const coreLessons=lessons.filter(l=>groups.some(g=>!('optional' in g && g.optional) && g.ids.includes(l.id)))

const basicSteps={torch:torchCore,capstone:tinyCore}
export function basicStep(key:WorkshopKey,index:number) {
  return key==='foundations' ? -1 : basicSteps[key].indexOf(index)
}

export function overview(study:Study) {
  const records=coreLessons.map(l=>study.entries[l.id]??{})
  const results=coreLessons.map((l,i)=>completed(records[i],l))
  const tasks=results.flat()
  const workshops=lessons.flatMap(({id})=>{
    const w=workshopFor(id)
    if(!w) return []
    const known=study.entries[id]?.chapters?.[w.key]?.known??[]
    const optional=w.key==='foundations'
    const title=optional ? [w.title[0]+' · As needed',w.title[1]+' · 按需'] as const
      : [w.title[0]+' · Basic',w.title[1]+' · 基础'] as const
    const size=w.key==='foundations'?w.size:basicSteps[w.key].length
    const done=known.filter(i=>optional || basicStep(w.key,i)>=0).length
    return [{...w,title,size,done}]
  })
  const projects=workshops.filter(w=>w.key!=='foundations')
  return {
    core:{done:records.filter(e=>coreProgress(e).mastered).length,total:records.length},
    videos:records.filter(e=>e.watched).length,
    coding:records.filter(e=>e.practice).length,
    quizzes:results.filter(row=>row[4]).length,
    tasks:{done:tasks.filter(Boolean).length,total:tasks.length},
    steps:{done:projects.reduce((n,w)=>n+w.done,0),total:projects.reduce((n,w)=>n+w.size,0)},
    workshops,
  }
}

export const workshopChecks={foundations,torch,capstone}
type Exercise = {lesson:number; index:number} & (
  {kind:'new'|'known'; workshop?:never} |
  {kind:'mistake'; workshop?:WorkshopKey} |
  {kind:'recall'; workshop:'foundations'}
)
type Oral = {kind:'oral'; lesson:number; check:LecturePath['checks'][number]}
export type ReviewItem = Exercise | Oral | {kind:'case'; diagnostic:Diagnostic}

function finishedReading(study:Study,id:number) {
  if(study.entries[id]?.read) return true
  const {guided,cards}=chapterFor(id)!
  const marked=study.learningPath?.lessons[id]?.sections??[]
  return guided ? guided.core.every(n=>marked.includes(n-1)) : cards.every((_,i)=>marked.includes(i))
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
function interleave<T extends {lesson:number}>(rows:T[][],seed:number) {
  const active=rows.filter(row=>row.length)
  if(!active.length) return []
  // Each lecture returns to the first slot once per cycle. Advance its first
  // item by one then, even when the two rotation lengths share a divisor.
  const cycle=Math.floor(seed/active.length)
  const lists=rotate(active,seed).map((row,slot)=>rotate(row,cycle+slot+row[0].lesson))
  const out:T[]=[]
  for(let i=0;lists.some(list=>i<list.length);i++)
    for(const list of lists) if(i<list.length) out.push(list[i])
  return out
}

export function dailyDeck(study:Study,seed:number):ReviewItem[] {
  const oral:Oral[][]=[]
  // A learner can study the optional L11 or start Tiny directly from L8.
  const pools=lessons.filter(l=>mainKey(l.id)).map(({id:lesson})=>{
    const entry=study.entries[lesson]??{}, progress=entry.chapters?.[mainKey(lesson)!]
    const position=study.learningPath?.lessons[lesson]
    const {questions,cards,guided}=chapterFor(lesson)!
    const answers:Record<number,number|undefined>=progress?.answers??{0:entry.answer}
    const row:Record<'new'|'known'|'mistake',Exercise[]>={new:[],known:[],mistake:[]}
    questions.forEach((q,index)=>{
      if(answers[index]!==undefined && answers[index]!==q.correct)
        row.mistake.push({kind:'mistake',lesson,index})
    })
    const studied=(section:number)=>position?.sections?.includes(section-1) ||
      (entry.read && (!guided || guided.core.includes(section)))
    // Some core topics only have an advanced card. Reuse the ungraded
    // explanation prompt instead of attributing its result to that card.
    const automatic=guided?.cardSections.map((n,i)=>guided.cardDetails?.[i+1]?undefined:n)
    const prompts:Oral[]=[]
    for(const check of guided?.checks??[]) {
      if(!automatic?.includes(check.section) && studied(check.section))
        prompts.push({kind:'oral',lesson,check})
    }
    oral.push(prompts)
    cards.forEach((_,index)=>{
      const section=guided?automatic?.[index]:index+1
      const read=section!=null && studied(section)
      if(progress?.known?.includes(index)) row.known.push({kind:'known',lesson,index})
      else if(read || position?.revisit?.includes(index)) row.new.push({kind:'new',lesson,index})
    })
    return row
  })
  // A workshop has its own questions and may be the only activity on its host lecture.
  const recall:Exercise[]=[]
  const mistakes=pools.map(p=>p.mistake)
  for(const {id:lesson} of lessons) {
    const workshop=workshopFor(lesson)?.key
    if(!workshop) continue
    const progress=study.entries[lesson]?.chapters?.[workshop]
    if(!progress) continue
    const row:Exercise[]=[]
    workshopChecks[workshop].forEach((q,index)=>{
      if(progress.known?.includes(index)) {
        // Confirmed steps are locked. Their recall cards never change completion.
        if(workshop==='foundations') recall.push({kind:'recall',workshop,lesson,index})
      } else {
        const answer=progress.answers?.[index]
        if(answer!==undefined && answer!==q.correct) row.push({kind:'mistake',workshop,lesson,index})
      }
    })
    mistakes.push(row)
  }
  // Stagger the three starting lectures so rich pools can cover seven different lectures.
  const fresh=interleave(pools.map(p=>p.new),seed)
  const missed=interleave(mistakes,seed+3)
  const known=interleave(pools.map(p=>p.known),seed+5)
  const cases=diagnostics.filter(c=>{
    if(!c.lessons.every(id=>finishedReading(study,id))) return false
    if(c.needs==='metrics') return study.entries[2]?.chapters?.foundations?.known?.includes(4) && study.entries[6]?.practice
    if(c.needs==='memory') return c.lessons.every((id,i)=>{
      const section=c.sections[i]
      return typeof section==='number' && study.learningPath?.lessons[id]?.sections?.includes(section-1)
    })
    return c.requiresCode===undefined || study.entries[c.requiresCode]?.practice
  })
  const diagnostic=rotate(cases,seed)[0]
  const prompts=interleave(oral,seed)
  const reminders=rotate(recall,seed)
  const prompt=prompts.slice(0,1)
  const count=3-prompt.length
  // Keep the first rotating slot so an old request can never starve other topics.
  // Reserve one of the remaining slots for a card explicitly marked "Revisit".
  const pending=fresh.findIndex(x=>study.learningPath?.lessons[x.lesson]?.revisit?.includes(x.index))
  if(pending>=count) {
    const [card]=fresh.splice(pending,1)
    fresh.splice(1,0,card)
  }
  const items:ReviewItem[]=[...fresh.slice(0,count),...prompt,...missed.slice(0,2),...reminders.slice(0,1),...known.slice(0,2),
    ...missed.slice(2),...fresh.slice(count),...known.slice(2),...prompts.slice(1,2),...reminders.slice(1,2)].slice(0,diagnostic?7:8)
  if(diagnostic) items.push({kind:'case',diagnostic})
  return items
}

// Links appear after grading the round. Closing it without following a link
// leaves the reader's position unchanged.
export type ReviewTarget = {lesson:number} & (
  {section:number|'assignment';detail?:Detail;workshop?:never} | {workshop:WorkshopKey;index:number;card?:boolean}
)

export function reviewTargets(deck:ReviewItem[],results:boolean[]) {
  const links=new Map<string,ReviewTarget>()
  deck.forEach((item,i)=>{
    if(results[i]===undefined) return
    if(item.kind==='case') {
      if(!results[i]) {
        const d=item.diagnostic
        d.lessons.forEach((lesson,j)=>{
          const section=d.sections[j], key=lesson+'/'+section
          if(d.needs==='scaling' && lesson===11) links.set(key,{lesson,section,detail:'deeper'})
          else if(!links.has(key)) links.set(key,{lesson,section})
        })
        if(d.needs==='metrics') links.set('foundations/4',{lesson:2,workshop:'foundations',index:4})
      }
      return
    }
    const {lesson}=item
    if(item.kind!=='oral' && item.workshop) {
      // Even a corrected workshop answer still needs hands-on confirmation.
      if(item.kind==='mistake' || !results[i])
        links.set(item.workshop+'/'+item.index,{lesson,workshop:item.workshop,index:item.index,
          ...(item.kind==='recall'?{card:true}:{})})
    } else if(item.kind==='mistake' || !results[i]) {
      const chapter=chapterFor(lesson)!
      const section=item.kind==='oral'?item.check.section:item.kind==='mistake'
        ?chapter.questionSections[item.index]:chapter.guided?.cardSections[item.index]
      if(!section) return
      const detail=item.kind==='oral'?undefined:item.kind==='mistake'
        ?chapter.questionDetails?.[item.index+1]:chapter.guided?.cardDetails?.[item.index+1]
      // Keep the fold hint when an oral prompt also points at the same section.
      const key=lesson+'/'+section
      if(detail) links.set(key,{lesson,section,detail})
      else if(!links.has(key)) links.set(key,{lesson,section})
    }
  })
  return [...links.values()]
}

export function recordReview(study:Study,item:Exercise,result:boolean|number):Study {
  const {lesson,index,kind,workshop}=item
  if(kind==='recall') return study
  const entry=study.entries[lesson]??{}
  const key=workshop??mainKey(lesson)!
  const progress=entry.chapters?.[key]
  let changed:Entry
  if(kind==='mistake') {
    if(typeof result!=='number' || !Number.isInteger(result) || result<0 || result>2) throw new RangeError('Expected option index')
    if(workshop && (workshopFor(lesson)?.key!==workshop || progress?.known?.includes(index) ||
      progress?.answers?.[index]===undefined)) return study
    // Preserve the explicit upgrade boundary, including a started but empty map.
    changed=progress?.answers
      ?updateProgress(entry,key,{answers:{...progress.answers,[index]:result}})
      :{...entry,answer:result}
  } else {
    if(typeof result!=='boolean') throw new TypeError('Expected mastery decision')
    const known=progress?.known??[]
    const revisit=study.learningPath?.lessons[lesson]?.revisit
    const mastered=known.includes(index), pending=revisit?.includes(index)??false
    if(mastered===result && pending!==result) return study
    const rated=rateCard(known,revisit,index,result)
    changed=updateProgress(entry,key,{known:rated.known})
    if(revisit || !result) study=remember(study,{revisit:rated.revisit},lesson)
  }
  return {...study,entries:{...study.entries,[lesson]:changed}}
}
