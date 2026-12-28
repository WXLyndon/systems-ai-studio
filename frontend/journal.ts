import { useEffect, useState } from 'react'
import { lessons, type Lesson } from '../content/cs231n/lessons'
import { chapterFor } from './chapters'
import type { LearningPath } from './learningPath'
import { courseId, defaultLesson, mainKey, readStudy, writeStudy, type Chapters, type StoredEntry, type WorkshopKey } from './progress'

export type Language = 'en' | 'zh' | 'stack' | 'split'
export type Tab = 'lecture' | 'concepts' | 'visualizer' | 'assignment' | 'quiz' | 'review'
export interface Entry extends Partial<Record<`${WorkshopKey}Open`,boolean>> {
  note?: string
  watched?: boolean
  read?: boolean
  favorite?: boolean
  lab?: boolean
  practice?: boolean
  answer?: number
  reviewed?: boolean
  chapters?: Chapters
}
export interface Study {
  course: string
  lesson: number
  tab: Tab
  language: Language
  entries: Record<number, Entry>
  learningPath?: LearningPath
}
export interface Snapshot {
  instance: string
  revision: number
  state: Study
  recoveredLesson?: number
  originalEntries?: Record<string,StoredEntry>
  conflictingKeys?: string[]
}
export type RestoreResult = 'restored'|'busy'|'conflict'|'invalid'|'unverified'
export type SaveStatus = 'saved' | 'saving' | 'failed' | 'conflict' | 'unverified'
export const initial: Study = {
  course: courseId, lesson: lessons[0].id, tab: 'lecture', language: 'stack', entries: {},
}
export function completed(entry: Entry, lesson: Lesson) {
  const chapter=chapterFor(lesson.id)
  const key=mainKey(lesson.id)
  const answers=key && entry.chapters?.[key]?.answers
  const passed = chapter && answers
    ? chapter.questions.every((q,i)=>answers[i]===q.correct)
    : entry.answer === lesson.quiz.correct
  return [!!entry.watched, !!entry.read, !!entry.lab, !!entry.practice, passed, !!entry.reviewed]
}

export const instanceHeader = 'X-Studio-Instance'
export class JournalRecovery extends Error {
  original?: string
}

export async function loadJournal(): Promise<Snapshot> {
  const response = await fetch('/api/journal', { cache: 'no-store' })
  if (!response.ok) throw new Error('Cannot open journal')
  const instance = response.headers.get(instanceHeader)
  if (!instance) throw new JournalRecovery('请先重启更新后的本地服务，再刷新页面。')
  const record = await response.json()
  if (record.readOnly) {
    const error = new JournalRecovery(record.readOnly==='course'
      ? '学习记录的课程标识与 CS231n 不符，已禁止写入。请导出原始记录核对。'
      : '学习记录含有浏览器无法安全处理的数字，已禁止写入。请导出原始记录核对。')
    error.original = record.original
    throw error
  }
  record.instance = instance
  record.state = record.state===null ? initial : readStudy(record.state)
  if (!lessons.some(l => l.id === record.state.lesson)) {
    if (!Number.isInteger(record.state.lesson)) throw new Error('Invalid lecture')
    return {...record,recoveredLesson:record.state.lesson,state:{...record.state,lesson:defaultLesson}}
  }
  return record
}

// Serial writes use immutable snapshots. Later edits stay queued until the earlier request returns.
export function useJournal(start: Snapshot) {
  const [study, setStudy] = useState(start.state)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [queue] = useState(() => {
    const headers = { 'Content-Type': 'application/json', [instanceHeader]: start.instance }
    let revision = start.revision
    let writing = false
    let pending: Study | undefined
    let blocked = false
    let timer = 0

    async function flush() {
      clearTimeout(timer)
      if (!pending || writing || blocked) return
      const next = pending
      pending = undefined
      writing = true
      setStatus('saving')
      try {
        const body = JSON.stringify({ revision, state: writeStudy(next) })
        const result = await fetch('/api/journal', {
          method: 'PUT', headers,
          // Keep short saves alive on a quick reload, below the browser's 64 KiB budget.
          body, keepalive: new Blob([body]).size < 60 * 1024,
        })
        if (result.status === 409) {
          blocked = true
          setStatus('conflict')
          return
        }
        if (!result.ok) throw new Error('Write failed')
        revision = (await result.json()).revision
      } catch {
        pending ??= next
        setStatus('failed')
        return
      } finally {
        writing = false
      }
      if (pending) void flush()
      else setStatus('saved')
    }

    // The modal prevents editing during the write. Never enqueue an import
    // behind a draft or retry it automatically after an ambiguous response.
    async function restore(candidate:Study):Promise<RestoreResult> {
      if (blocked || pending || writing) return 'busy'
      const state=writeStudy(candidate)
      const body=JSON.stringify({revision,state})
      writing=true
      const stop=(reason:'conflict'|'unverified')=>{
        blocked=true
        setStatus(reason)
        return reason
      }
      try {
        const result=await fetch('/api/journal',{
          method:'PUT',headers,body,
        })
        if (result.status===409) return stop('conflict')
        if (result.status===400 || result.status===413) return 'invalid'
        if (!result.ok) return stop('unverified')
        const saved=await loadJournal()
        if (saved.instance!==start.instance || saved.revision!==revision+1 ||
            JSON.stringify(writeStudy(saved.state))!==JSON.stringify(state))
          return stop('unverified')
        revision=saved.revision
        setStudy(saved.state)
        return 'restored'
      } catch {
        return stop('unverified')
      } finally {
        writing=false
      }
    }

    return {
      restore,
      stage(next: Study) {
        pending = next
        setStudy(next)
        if (blocked) return
        setStatus('saving')
        clearTimeout(timer)
        timer = window.setTimeout(flush, 240)
      },
      flush,
      dirty: () => writing || !!pending || blocked,
    }
  })
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (queue.dirty()) {
        void queue.flush()
        e.preventDefault()
        e.returnValue = true
      }
    }
    const onHide = () => { if (document.hidden) void queue.flush() }
    window.addEventListener('beforeunload', warn)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [queue])

  return { study, status, save: queue.stage, retry: queue.flush, restore: queue.restore }
}
