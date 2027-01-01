import registry from '../content/cs231n/registry.json' with { type:'json' }
import { torchCore } from '../content/cs231n/l6/workshopPractice.ts'
import type { Entry, Study, Tab } from './journal'

export type ChapterKey = keyof typeof registry.chapters
export type ChapterProgress = {
  section?:number
  answers?:Record<number,number>
  known?:number[]
}
export type Chapters = Partial<Record<ChapterKey,ChapterProgress>>

export const courseId = registry.course
export const defaultLesson = registry.defaultLesson
type Catalog = typeof registry.chapters
export type WorkshopKey = {[K in ChapterKey]: Catalog[K] extends {workshop:boolean} ? K : never}[ChapterKey]
export type MainKey = Exclude<ChapterKey,WorkshopKey>
type Practice = { key:WorkshopKey; lesson:number; size:number; open:`${WorkshopKey}Open`; title:readonly [string,string] }
const titles:Record<WorkshopKey,Practice['title']>={
  foundations:['Deep learning foundations','深度学习基础补遗'],
  torch:['PyTorch workshop','PyTorch 专项实践'],
  capstone:['Tiny Transformer','Tiny Transformer 综合实践'],
}
const keys = Object.keys(registry.chapters) as ChapterKey[]
const primary = new Map<number,MainKey>()
const practices = new Map<number,Practice>()
function isWorkshop(key:ChapterKey):key is WorkshopKey {
  return 'workshop' in registry.chapters[key]
}

for (const key of keys) {
  const {lesson,size}=registry.chapters[key]
  if (isWorkshop(key)) {
    if (practices.has(lesson)) throw new Error('Duplicate workshop host')
    practices.set(lesson,{key,lesson,size,open:`${key}Open`,title:titles[key]})
  } else primary.set(lesson,key)
}

// Preserve the original PyTorch export and its flat torchOpen storage field.
export const workshop = {key:'torch' as const, ...registry.chapters.torch}
export const workshopFor = (lesson:number)=>practices.get(lesson)
export const mainKey = (lesson:number)=>primary.get(lesson)

function chapterChanges(before:ChapterProgress={},after:ChapterProgress={}) {
  const answers=Object.keys(before.answers??{}).map(Number)
    .filter(i=>before.answers?.[i]!==after.answers?.[i]).map(i=>i+1)
  const removed=(before.known??[]).filter(i=>!after.known?.includes(i)).map(i=>i+1).sort((a,b)=>a-b)
  const from=before.section??0, to=after.section??0
  return {answers,removed,section:from===to?undefined:[from+1,to+1]}
}

const lectureFlags=['watched','read','lab','practice','reviewed','favorite'] as const

export function lectureChanges(current:Study,incoming:Study) {
  const next=new Map(Object.entries(incoming.entries))
  return Object.entries(current.entries).flatMap(([id,before])=>{
    const after=next.get(id)??{}
    const flags=lectureFlags.filter(field=>before[field] && !after[field])
    const answer=before.answer!==undefined && before.answer!==after.answer
    const key=mainKey(Number(id))
    const left=key && before.chapters?.[key], right=key && after.chapters?.[key]
    // A chapter can retain its old single answer. Even an empty answers map
    // enables chapter grading, while removing it can reactivate the old result.
    const wasSingle=before.answer!==undefined && !left?.answers
    const isSingle=after.answer!==undefined && !right?.answers
    const quizMode=key && wasSingle!==isSingle ? (isSingle?'single':'chapter') : undefined
    const changes=chapterChanges(left,right)
    if (!flags.length && !answer && !quizMode && !changes.answers.length && !changes.removed.length && !changes.section) return []
    return [{id,flags,answer,quizMode,...changes}]
  })
}

export function workshopChanges(current:Study,incoming:Study) {
  return Array.from(practices.values(),({key,lesson,size,title,open})=>{
    const before=current.entries[lesson]?.chapters?.[key]
    const after=incoming.entries[lesson]?.chapters?.[key]
    const wasOpen=!!current.entries[lesson]?.[open], isOpen=!!incoming.entries[lesson]?.[open]
    return {key,lesson,size,title,before:before?.known?.length??0,after:after?.known?.length??0,
      open:wasOpen===isOpen?undefined:isOpen,
      ...chapterChanges(before,after)}
  })
}

export function activeWorkshop(id:number,tab:Tab,entry:Entry) {
  const practice=workshopFor(id)
  return tab==='assignment' && practice && entry[practice.open] ? practice : undefined
}

export function activeKey(id:number,tab:Tab,entry:Entry) {
  return activeWorkshop(id,tab,entry)?.key ?? mainKey(id)
}

export function updateProgress(entry:Entry,key:ChapterKey,change:ChapterProgress):Entry {
  return {...entry,chapters:{...entry.chapters,[key]:{...entry.chapters?.[key],...change}}}
}

// A stored "chapters" field predates the runtime map and has no defined shape.
// A symbol follows immutable entry spreads without reserving another JSON key.
const legacyChapters = Symbol('legacy chapters')
type RuntimeEntry = Entry & { [legacyChapters]?:unknown }

// Keep the SQLite JSON, PUT payload and both export formats compatible with
// older clients. Preserve absent answers vs {} (legacy quiz vs started quiz).
export type StoredEntry = Omit<Entry,'chapters'> & { chapters?:unknown } & Partial<
  Record<`${ChapterKey}Section`,number> &
  Record<`${ChapterKey}Answers`,Record<number,number>> &
  Record<`${ChapterKey}Known`,number[]>
>
type StoredStudy = Omit<Study,'entries'|'course'> & {entries:Record<string,StoredEntry>}

function readEntry({chapters:legacy,...entry}:StoredEntry):RuntimeEntry {
  const chapters:Chapters={}
  for (const key of keys) {
    const section=`${key}Section` as const
    const answers=`${key}Answers` as const
    const known=`${key}Known` as const
    if (!(section in entry || answers in entry || known in entry)) continue
    const data:ChapterProgress={}
    if (section in entry) data.section=entry[section]
    if (answers in entry) data.answers=entry[answers]
    if (known in entry) data.known=entry[known]
    chapters[key]=data
    delete entry[section]
    delete entry[answers]
    delete entry[known]
  }
  const result:RuntimeEntry={...entry,chapters}
  if (legacy!==undefined) result[legacyChapters]=legacy
  return result
}

function writeEntry({chapters,[legacyChapters]:legacy,...base}:RuntimeEntry):StoredEntry {
  const record:StoredEntry={...base}
  if (legacy!==undefined) record.chapters=legacy
  for (const key of keys) {
    const progress=chapters?.[key]
    if (progress?.section!==undefined) record[`${key}Section`]=progress.section
    if (progress?.answers!==undefined) record[`${key}Answers`]=progress.answers
    if (progress?.known!==undefined) record[`${key}Known`]=progress.known
  }
  return record
}

export function readStudy(data:StoredStudy):Study {
  if ('course' in data && data.course!==courseId) throw new Error('Unexpected course')
  const entries=Object.fromEntries(Object.entries(data.entries).map(([k,v])=>[k,readEntry(v)]))
  const path=data.learningPath
  const position=path?.lessons[workshop.lesson]
  const step=entries[workshop.lesson]?.chapters?.torch?.section
  // In old backups the step can imply the full route even when the flag does
  // not. Once full, the other cursor must point into the four shared steps.
  if(path && step!==undefined && !torchCore.includes(step) &&
      position?.torchOther!==undefined && !torchCore.includes(position.torchOther)) {
    const cursor={...position,torchExtended:true,torchOther:torchCore[0]}
    const learningPath={...path,lessons:{...path.lessons,[workshop.lesson]:cursor}}
    return {...data,course:courseId,entries,learningPath}
  }
  return {...data,course:courseId,entries}
}

export function writeStudy({course,entries,...rest}:Study):StoredStudy {
  if (course!==courseId) throw new Error('Unexpected course')
  return {...rest,entries:Object.fromEntries(Object.entries(entries).map(([k,v])=>[k,writeEntry(v)]))}
}
