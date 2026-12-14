import registry from '../content/cs231n/registry.json' with { type:'json' }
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
export const workshop = {key:'torch' as const, ...registry.chapters.torch}
export type MainKey = Exclude<ChapterKey,typeof workshop.key>
const keys = Object.keys(registry.chapters) as ChapterKey[]
const primary = new Map<number,MainKey>()
for (const key of keys) {
  if (key!==workshop.key) primary.set(registry.chapters[key].lesson,key)
}

export function mainKey(lesson:number) {
  return primary.get(lesson)
}

export function activeKey(id:number,tab:Tab,entry:Entry) {
  return id===workshop.lesson && tab==='assignment' && entry.torchOpen ? workshop.key : mainKey(id)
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
  return {...data,course:courseId,entries}
}

export function writeStudy({course,entries,...rest}:Study):StoredStudy {
  if (course!==courseId) throw new Error('Unexpected course')
  return {...rest,entries:Object.fromEntries(Object.entries(entries).map(([k,v])=>[k,writeEntry(v)]))}
}
