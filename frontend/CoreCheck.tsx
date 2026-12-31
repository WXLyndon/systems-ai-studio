import { ArrowRight, Check, Circle } from 'lucide-react'
import type { LessonView } from './Reader'
import { coreProgress } from './learningPath'

export function NextLecture({nextLecture,language,openTiny}:LessonView) {
  if(!nextLecture) return null
  const en=language==='en'
  return <>{openTiny && <button className="primary" onClick={openTiny}>{en?'Project':'综合实践'} · Tiny Transformer<ArrowRight/></button>}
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
    <p>{en?'Count a hands-on example here or in the lab. Tick what you can do.':
      '按实际情况勾选。在正文里动手验证过，就不用去实验页重做。'}</p>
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
