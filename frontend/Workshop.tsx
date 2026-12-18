import { useRef, type ReactNode } from 'react'
import type { ChapterSection, Question } from '../content/cs231n/chapter'
import type { Pair } from '../content/cs231n/lessons'
import type { LessonView } from './Reader'
import { useMaterial } from './StudyItem'
import { Parallel, Formula, compact } from './lessonUI'
import { Title } from './Chapter'
import './workshop.css'

export function notes(section:ChapterSection) {
  return [...section.heading,...section.intro,...section.blocks.flatMap(b=>b.text),...section.tip].join('\n\n')
}

type Props=LessonView & {
  steps:ChapterSection[]
  checks:Question[]
  finish:Pair
  children:ReactNode
  activity:(index:number,en:boolean)=>ReactNode
}

export function Workshop({progress,language,patchProgress,capture,steps,checks,finish,children,activity}:Props) {
  const en=language==='en'
  const index=progress.section??0
  const section=steps[index], q=checks[index]
  useMaterial([...q.ask,...q.options].join('\n'),'check')
  const known=progress.known??[], answers=progress.answers??{}
  const done=known.includes(index), correct=answers[index]===q.correct
  const nav=useRef<HTMLDivElement>(null)
  function jump(i:number) {
    patchProgress({section:i})
    nav.current?.scrollIntoView({block:'start'})
  }
  return <div className="l4 workshop">
    {children}
    <div className="torch-steps" ref={nav}>
      <div className="row"><h3>{en?'CPU workshop':'CPU 实践'}</h3><span className="score">{known.length} / {steps.length}</span></div>
      <div className="number-strip" data-count={steps.length}>{steps.map((s,i)=><button key={i} className={known.includes(i)?'good':''}
        aria-current={index===i?'step':undefined} onClick={()=>jump(i)}>{i+1} · {compact(s.label,language)}</button>)}</div>
    </div>
    <Title language={language} text={section.heading}/>
    <Parallel text={section.intro} language={language}/>
    {section.blocks.map((b,i)=><div key={i} className="l4-block">
      {b.math && <Formula expression={b.math}/>}<Parallel text={b.text} language={language}/>
    </div>)}
    <div key={index}>{activity(index,en)}</div>
    <div className="takeaway"><Parallel text={section.tip} language={language}/></div>
    <div className="l4-question">
      <Parallel language={language} text={q.ask}/>
      <div className="answers">{q.options.map((o,i)=><button key={o} disabled={done} aria-pressed={answers[index]===i}
        className={answers[index]===i?correct?'correct':'wrong':''}
        onClick={()=>patchProgress({answers:{...answers,[index]:i}})}><span>{'ABC'[i]}</span>{o}</button>)}</div>
      {answers[index]!==undefined && <div className="explanation" role="status">
        <h3>{correct?(en?'Correct':'回答正确'):(en?'Try again':'再试一次')}</h3>
        <Parallel text={q.why} language={language}/>
      </div>}
    </div>
    <div className="code-controls">
      <button className={done?'finished':'primary'} disabled={!done&&!correct} aria-pressed={done}
        onClick={()=>patchProgress({known:done?known.filter(i=>i!==index):[...known,index]})}>
        {done?(en?'Verified · Undo':'已验证 · 撤销'):(en?'I verified the output':'我已运行并核对结果')}</button>
      {index<steps.length-1 && <button className="secondary" onClick={()=>jump(index+1)}>{en?'Next step':'下一步'}</button>}
      <button className="excerpt" onClick={()=>capture(notes(section))}>{en?'Save to notes':'摘录到笔记'}</button>
    </div>
    {known.length===steps.length && <p className="score">{known.length}/{steps.length} · {compact(finish,language)}</p>}
  </div>
}
