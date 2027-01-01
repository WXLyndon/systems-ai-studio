import { useRef, useState, type ReactNode } from 'react'
import type { Card, ChapterSection, Question } from '../content/cs231n/chapter'
import type { Pair } from '../content/cs231n/lessons'
import type { LessonView } from './Reader'
import { useDynamicExample, useMaterial } from './StudyItem'
import { Parallel, Formula, compact } from './lessonUI'
import { navigationColumns, Title } from './Chapter'
import { workshopFor } from './progress'
import { quizOptions } from './quizOptions'
import './workshop.css'

export function notes(section:ChapterSection,includeMath=false,language:LessonView['language']='stack') {
  const lines=(pair:Pair)=>language==='en'||language==='zh'?[compact(pair,language)]:pair
  const blocks=section.blocks.flatMap(({text,math})=>includeMath && math ? ['$$'+math+'$$',...lines(text)] : lines(text))
  return [...lines(section.heading),...lines(section.intro),...blocks,...lines(section.tip)].join('\n\n')
}

function Recall({card,language}: {card:Card; language:LessonView['language']}) {
  const [open,flip]=useState(false)
  const en=language==='en'
  useMaterial(card.front.join('\n'),open?'revealed':'card')
  const answer=useDynamicExample(undefined,String(open))
  return <section className="l4-board recall">
    <span className="eyebrow">{en?'Recall · explain it first':'复习卡 · 先试着复述'}</span>
    <Parallel text={card.front} language={language}/>
    {open && <div className="flash-back" data-example={answer}><Parallel text={card.back} language={language}/></div>}
    <button className="secondary" aria-expanded={open} onClick={()=>flip(!open)}>
      {open?(en?'Hide answer':'收起答案'):(en?'Reveal answer':'查看答案')}
    </button>
  </section>
}

type Props=LessonView & {
  route?:{order:number[];title:Pair;first:number}
  supplement?:{when:Pair[];cards:Card[];explain:(index:number,blocks:ReactNode)=>ReactNode}
  steps:ChapterSection[]
  checks:Question[]
  finish:Pair
  children:ReactNode
  activity:(index:number,en:boolean)=>ReactNode
}

export function Workshop({lesson,progress,language,patchProgress,capture,steps,checks,finish,children,activity,supplement,route}:Props) {
  const en=language==='en'
  const index=progress.section??0
  const section=steps[index], q=checks[index]
  const {choices,lines}=quizOptions(workshopFor(lesson.id)!.key,index,q.options)
  useMaterial([...q.ask,...lines].join('\n'),'check')
  const known=progress.known??[], answers=progress.answers??{}
  const order=route?.order??steps.map((_,i)=>i)
  const next=order[order.indexOf(index)+1]
  const verified=order.filter(i=>known.includes(i)).length
  const done=known.includes(index), correct=answers[index]===q.correct
  const feedback=useDynamicExample(undefined,String(answers[index]))
  const nav=useRef<HTMLDivElement>(null)
  function jump(i:number) {
    patchProgress({section:i})
    nav.current?.querySelectorAll<HTMLButtonElement>('.number-strip button')[order.indexOf(i)]?.focus({preventScroll:true})
    nav.current?.scrollIntoView({block:'start'})
  }
  const blocks=section.blocks.map((b,i)=><div key={i} className="l4-block">
    {b.math && <Formula expression={b.math}/>}<Parallel text={b.text} language={language}/>
  </div>)
  return <div className="l4 workshop">
    {children}
    <div className="torch-steps" ref={nav}>
      <div className="row"><h3>{route?compact(route.title,language):supplement?(en?'Study alongside lectures':'随讲补遗'):(en?'CPU workshop':'CPU 实践')}</h3><span className="score">{verified} / {order.length}</span></div>
      <div className="number-strip" style={navigationColumns(order.length,6,3)}>{order.map((i,n)=><button key={i} className={known.includes(i)?'good':''}
        aria-current={index===i?'step':undefined} onClick={()=>jump(i)}>{n+(route?.first??1)} · {compact(steps[i].label,language)}</button>)}</div>
    </div>
    {supplement && <p className="eyebrow">{compact(supplement.when[index],language)}</p>}
    <Title language={language} text={section.heading}/>
    <Parallel text={section.intro} language={language}/>
    {!supplement && blocks}
    <div key={index}>{activity(index,en)}</div>
    {supplement?.explain(index,blocks)}
    <div className="takeaway"><Parallel text={section.tip} language={language}/></div>
    <div className="l4-question">
      <Parallel language={language} text={q.ask}/>
      <div className="answers">{choices.map(({index:i,label,text})=><button key={i} disabled={done} aria-pressed={answers[index]===i}
        className={answers[index]===i?correct?'correct':'wrong':''}
        onClick={()=>patchProgress({answers:{...answers,[index]:i}})}><span>{label}</span>{text}</button>)}</div>
      {answers[index]!==undefined && <div className="explanation" role="status" data-example={feedback}>
        <h3>{correct?(en?'Correct':'回答正确'):(en?'Try again':'再试一次')}</h3>
        <Parallel text={q.why} language={language}/>
      </div>}
    </div>
    {supplement && <Recall key={'card-'+index} card={supplement.cards[index]} language={language}/>}
    <div className="code-controls">
      <button className={done?'finished':'primary'} disabled={!done&&!correct} aria-pressed={done}
        onClick={()=>patchProgress({known:done?known.filter(i=>i!==index):[...known,index]})}>
        {done?(en?'Verified · Undo':'已验证 · 撤销'):supplement?(en?'Complete section':'确认完成本节'):
          (en?'I verified the output':'我已运行并核对结果')}</button>
      {next!==undefined && <button className="secondary" onClick={()=>jump(next)}>{en?'Next step':'下一步'}</button>}
      <button className="excerpt" onClick={()=>capture(notes(section,true,language))}>{en?'Save to notes':'摘录到笔记'}</button>
    </div>
    {verified===order.length && <p className="score">{verified}/{order.length} · {compact(finish,language)}</p>}
  </div>
}
