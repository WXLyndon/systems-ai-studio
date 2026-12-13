import { useEffect, useState } from 'react'
import { lessons, type Lesson } from '../content/cs231n/lessons'
import { questions as l2Questions } from '../content/cs231n/l2/practice'
import { questions as l3Questions } from '../content/cs231n/l3/practice'
import { questions as l4Questions } from '../content/cs231n/l4/practice'
import { questions as q5 } from '../content/cs231n/l5/practice'
import { questions as q6 } from '../content/cs231n/l6/practice'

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
  l2Section?: number
  l2Answers?: Record<number, number>
  l2Known?: number[]
  l3Section?: number
  l3Answers?: Record<number, number>
  l3Known?: number[]
  l4Section?: number
  l4Answers?: Record<number, number>
  l4Known?: number[]
  l5Section?: number
  l5Answers?: Record<number, number>
  l5Known?: number[]
  l6Section?: number
  l6Answers?: Record<number, number>
  l6Known?: number[]
  torchOpen?: boolean
  torchSection?: number
  torchKnown?: number[]
  torchAnswers?: Record<number, number>
}
export interface Study {
  lesson: number
  tab: Tab
  language: Language
  entries: Record<number, Entry>
}
export interface Snapshot {
  revision: number
  state: Study
  recoveredLesson?: number
  originalEntries?: Study['entries']
  conflictingKeys?: string[]
}
export type SaveStatus = 'saved' | 'saving' | 'failed' | 'conflict'
export const initial: Study = {
  lesson: 2, tab: 'concepts', language: 'stack', entries: { 1: { watched: true }, 2: { watched: true } },
}
export function completed(entry: Entry, lesson: Lesson) {
  const chapter = lesson.id===2 ? {answers:entry.l2Answers, questions:l2Questions}
    : lesson.id===3 ? {answers:entry.l3Answers, questions:l3Questions}
    : lesson.id===4 ? {answers:entry.l4Answers, questions:l4Questions}
    : lesson.id===5 ? {answers:entry.l5Answers, questions:q5}
    : lesson.id===6 ? {answers:entry.l6Answers, questions:q6} : undefined
  const passed = chapter?.answers
    ? chapter.questions.every((q,i)=>chapter.answers?.[i] === q.correct)
    : entry.answer === lesson.quiz.correct
  return [!!entry.watched, !!entry.read, !!entry.lab, !!entry.practice, passed, !!entry.reviewed]
}

export async function loadJournal(): Promise<Snapshot> {
  const response = await fetch('/api/journal', { cache: 'no-store' })
  if (!response.ok) throw new Error('Cannot open journal')
  const record = await response.json()
  if (record.state === null) record.state = initial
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
        const body = JSON.stringify({ revision, state: next })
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
