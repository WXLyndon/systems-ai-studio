import { ArrowRight, Check, Circle } from 'lucide-react'
import type { LessonView } from './Reader'
import { coreProgress } from './learningPath'

export function NextLecture({lesson,nextLecture,language,openTiny,workshop,go}:LessonView) {
  if(!nextLecture) return null
  const en=language==='en'
  return <>{openTiny && <button className="primary" onClick={openTiny}>{en?'Project':'综合实践'} · Tiny Transformer<ArrowRight/></button>}
    {lesson.id===6 && workshop && <>
      <button className="primary" onClick={()=>workshop.open()}>{en?'Week 6 · PyTorch workshop':'第 6 周 · PyTorch 专项'}<ArrowRight/></button>
      <button className="secondary" onClick={()=>go('assignment')}>{en?'CIFAR-10 comparison':'CIFAR-10 对照实验'}<ArrowRight/></button>
    </>}
    <button className="secondary" onClick={nextLecture.open}>
    {nextLecture.optional?(en?'Optional':'选修'):(en?'Next lecture':'下一讲')} · L{nextLecture.id}<ArrowRight/>
  </button></>
}

export function CoreCheck({view}:{view:LessonView}) {
  const {entry,language,patch,go}=view
  const en=language==='en'
  const {done,mastered}=coreProgress(entry)
  return <footer className="core-check">
    <strong>{mastered?(en?'Core mastered':'本讲核心已掌握'):(en?'Core self-check':'本讲核心自评')} · {done}/3</strong>
    <p>{en?'Can you explain the idea without notes and predict what changes in a new example? Count any experiment you tried in the text.':
      '合上笔记能讲清原理，换个例子也能预测结果吗？按实际情况勾选，正文里做过的实验也算。'}</p>
    <div className="core-marks">
      {(['read','lab','reviewed'] as const).map((field,i)=>{
        const label=en?['Read the concepts','Tested an example','Can explain from memory'][i]:
          ['已读完本讲概念','已动手验证','能独立复述'][i]
        return <button key={field} aria-pressed={!!entry[field]} onClick={()=>patch({[field]:!entry[field]})}>
          {entry[field]?<Check size={15}/>:<Circle size={13}/>}{label}
        </button>
      })}
    </div>
    <div className="row">
      <button className="study-link" onClick={()=>go('quiz')}>{en?'Optional · Full quiz':'选学 · 完整自测'}</button>
      <NextLecture {...view}/>
    </div>
  </footer>
}
