import type { Entry, Study, Tab } from './journal'
import { activeWorkshop, mainKey, updateProgress, workshopFor, type ChapterProgress } from './progress'
import { tinyCore, tinyEngineering } from '../content/cs231n/l11/workshopPractice'

// The existing section cursor stays in the chapter. These fields describe the
// reader, independently of grades, mastered cards and the workshop cursor.
export type Position = {
  tab?:Tab
  sections?:number[]
  recap?:boolean
  quiz?:number
  review?:number
  revisit?:number[]
  torchExtended?:boolean
  torchOther?:number
  tinyOther?:number
}
export type LearningPath = {
  lessons:Record<number,Position>
  returnTo?:number
}

export function remember(study:Study,change:Position,lesson=study.lesson):Study {
  const {learningPath}=study
  const lessons=learningPath?.lessons
  return {...study,learningPath:{...learningPath,lessons:{
    ...lessons,[lesson]:{...lessons?.[lesson],...change},
  }}}
}

export function resumeTab(study:Study,id:number):Tab {
  const entry=study.entries[id]??{}
  if(study.lesson===id && !activeWorkshop(id,study.tab,entry)) return study.tab
  const last=study.learningPath?.lessons[id]?.tab
  if(last) return last
  const key=mainKey(id)
  // For an old journal we know the section, but not the last activity per lecture.
  return entry.watched || entry.read || (key && entry.chapters?.[key]?.section!==undefined) ? 'concepts':'lecture'
}

export function returnLesson(study:Study) {
  return study.learningPath?.returnTo ?? study.lesson
}

// The active step stays in the chapter. Remember the other route by its original index.
export function tinyDestination(order:number[],progress:ChapterProgress,position?:Position) {
  const other=position?.tinyOther
  if(other!==undefined && order.includes(other)) return other
  return order.find(i=>!progress.known?.includes(i))??order[0]
}

export function visit(study:Study,lesson:number,options:{tab?:Tab;workshop?:boolean;step?:number}={}):Study {
  const origin=study.lesson
  const current=activeWorkshop(origin,study.tab,study.entries[origin]??{})
  const target=workshopFor(lesson)
  const opening=options.workshop && target
  const tab=opening?'assignment':options.tab??resumeTab(study,lesson)
  let {step}=options
  // Re-selecting the active workshop must not apply the default entry route.
  if(origin===lesson && tab===study.tab && !!opening===!!current && step===undefined) return study
  const tiny=study.entries[lesson]?.chapters?.capstone
  // The sidebar and L8 link both advertise the basic project, including for old six-step journals.
  if(opening && opening.key==='capstone' && step===undefined && tiny &&
      (tiny.section===undefined || tinyEngineering.includes(tiny.section))) {
    step=tinyDestination(tinyCore,tiny,study.learningPath?.lessons[lesson])
  }
  if(step!==undefined && (!opening || !Number.isInteger(step) || step<0 || step>=opening.size))
    throw new RangeError('Unknown workshop step')
  // Visiting several workshops in a row retains the original lecture as home.
  let next=current?study:remember(study,{tab:study.tab})
  const path:LearningPath={...next.learningPath,lessons:next.learningPath?.lessons??{}}
  if(opening) path.returnTo=current?returnLesson(study):origin
  else delete path.returnTo
  next={...next,lesson,tab,learningPath:path}
  function setWorkshop(id:number,open:boolean) {
    const practice=workshopFor(id)
    if(!practice || !!next.entries[id]?.[practice.open]===open) return
    next={...next,entries:{...next.entries,[id]:{...next.entries[id],[practice.open]:open}}}
  }
  if(current && origin!==lesson) setWorkshop(origin,false)
  setWorkshop(lesson,!!opening)
  if(opening && step!==undefined) {
    if(opening.key==='capstone' && tiny?.section!==undefined &&
        tinyEngineering.includes(tiny.section)!==tinyEngineering.includes(step)) {
      next=remember(next,{tinyOther:tiny.section})
    }
    if(opening.key==='torch') {
      const section=next.entries[lesson]?.chapters?.torch?.section??0
      const extended=!!path.lessons[lesson]?.torchExtended || section>=4
      if(extended!==(step>=4)) next=remember(next,{torchExtended:!extended,torchOther:section})
    }
    const entry=updateProgress(next.entries[lesson],opening.key,{section:step})
    next={...next,entries:{...next.entries,[lesson]:entry}}
  }
  return opening?next:remember(next,{tab})
}

// Grade from either the lecture or the daily deck. A forgotten card must remain
// eligible even when the original journal has no matching section mark.
export function rateCard(known:number[],revisit:number[]|undefined,index:number,mastered:boolean) {
  const updated=known.filter(i=>i!==index)
  const pending=(revisit??[]).filter(i=>i!==index)
  if(mastered) updated.push(index)
  else pending.push(index)
  return {known:updated,revisit:pending}
}

export function coreProgress(entry:Entry) {
  const done=[entry.read,entry.lab,entry.reviewed].filter(Boolean).length
  return {done,mastered:done===3}
}

export function positionChanges(current:Study,incoming:Study) {
  const positions=current.learningPath?.lessons
  const ids=new Set([...Object.keys(positions??{}),...Object.keys(incoming.learningPath?.lessons??{}),String(current.lesson)])
  return [...ids].flatMap(id=>{
    const before=positions?.[Number(id)]??{}
    const after=incoming.learningPath?.lessons[Number(id)]
    const sections=before.sections?.filter(i=>!after?.sections?.includes(i)).map(i=>i+1).sort((a,b)=>a-b)??[]
    const forgotten=before.revisit?.filter(i=>!after?.revisit?.includes(i)).map(i=>i+1).sort((a,b)=>a-b)??[]
    const activeTabChanged=Number(id)===current.lesson && incoming.lesson===current.lesson && current.tab!==incoming.tab
    const moved=!!(before.tinyOther!==after?.tinyOther || before.torchOther!==after?.torchOther ||
      !!before.torchExtended!==!!after?.torchExtended || activeTabChanged || (before.tab && before.tab!==after?.tab) || !!before.recap!==!!after?.recap ||
      (before.quiz!==undefined && before.quiz!==after?.quiz) ||
      (before.review!==undefined && before.review!==after?.review))
    return sections.length || moved || forgotten.length ? [{id,sections,forgotten,moved}]:[]
  })
}
