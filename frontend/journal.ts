import { useEffect, useState } from 'react'
import { lessons, type Lesson } from '../content/cs231n/lessons'
import { chapterFor } from './chapters'
import { courseId, defaultLesson, mainKey, readStudy, writeStudy, type Chapters, type StoredEntry } from './progress'

export type Language = 'en' | 'zh' | 'stack' | 'split'
export type Tab = 'lecture' | 'concepts' | 'visualizer' | 'assignment' | 'quiz' | 'review'
export interface Entry {
  note?: string
  watched?: boolean
  read?: boolean
  favorite?: boolean
  lab?: boolean
  practice?: boolean
  answer?: number
  reviewed?: boolean
  chapters?: Chapters
  torchOpen?: boolean
}
export interface Study {
  course: string
  lesson: number
  tab: Tab
  language: Language
  entries: Record<number, Entry>
}
export interface Snapshot {
  revision: number
  state: Study
  recoveredLesson?: number
  originalEntries?: Record<string,StoredEntry>
  conflictingKeys?: string[]
}
export type SaveStatus = 'saved' | 'saving' | 'failed' | 'conflict'
export const initial: Study = {
  course: courseId, lesson: defaultLesson, tab: 'concepts', language: 'stack', entries: { 1: { watched: true }, 2: { watched: true } },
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

export async function loadJournal(): Promise<Snapshot> {
  const response = await fetch('/api/journal', { cache: 'no-store' })
  if (!response.ok) throw new Error('Cannot open journal')
  const record = await response.json()
  record.state = record.state===null ? initial : readStudy(record.state)
  if (!lessons.some(l => l.id === record.state.lesson)) {
    if (!Number.isInteger(record.state.lesson)) throw new Error('Invalid lecture')
    return {...record,recoveredLesson:record.state.lesson,state:{...record.state,lesson:initial.lesson}}
  }
  return record
}

// Serial writes use immutable snapshots. Later edits stay queued until the earlier request returns.
export function useJournal(start: Snapshot) {
  const [study, setStudy] = useState(start.state)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [queue] = useState(() => {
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
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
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

    return {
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

  return { study, status, save: queue.stage, retry: queue.flush }
}
