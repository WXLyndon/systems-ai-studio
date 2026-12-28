import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { cases, choices } from '../../content/cs231n/l2/decisions'
import type { Pair } from '../../content/cs231n/lessons'
import { compact, Parallel } from '../lessonUI'
import type { LessonView } from '../Reader'
import { useClearSelectionOnUnmount, useDynamicExample } from '../StudyItem'

type Props=Pick<LessonView,'language'|'workshop'>
const topics:Pair[]=[
  ['Probability and likelihood','概率与似然'],['Regression losses','回归损失'],
  ['One class or many tags?','单选分类与多标签'],['Optional · entropy and KL','进阶 · 熵与 KL'],
  ['Precision, recall and thresholds','精确率、召回率与阈值'],
]
export function FoundationsLink({language,workshop,step}:Props & {step:number}) {
  return <button className="study-link foundation-link" onClick={()=>workshop?.open(step)}>
    {language==='en'?'Explore':'选读补遗'} · {compact(topics[step],language)}<ArrowRight size={14}/>
  </button>
}

function Feedback({language,text,correct}:Pick<Props,'language'> & {text:Pair;correct:boolean}) {
  useClearSelectionOnUnmount()
  const en=language==='en'
  return <div role="status">
    <strong>{correct?(en?'Good fit':'选对了'):(en?'Try again':'再想想')}</strong>
    <Parallel text={text} language={language}/>
  </div>
}

export function Decisions({language,workshop}:Props) {
  const en=language==='en'
  const [index,setIndex]=useState(0)
  const [choice,pick]=useState<number>()
  const task=cases[index]
  const correct=choice===task.correct
  const feedback=choice===undefined?undefined:correct?task.why:task.hint
  const example=useDynamicExample([...task.question,...choices.flat()].join('\n'))
  return <section className="l4-board task-choice" data-example={example}>
    <div className="row">
      <strong>{en?'Choose a loss and a metric':'换个任务，选损失和指标'}</strong>
      <span>{index+1} / {cases.length}</span>
    </div>
    <p className="guide">{en?'Try one case. The loss guides training. The metric tells you how well the model meets the goal. What should it predict and which mistakes matter?':
      '先试一题。损失指导训练，指标评价效果。想想要预测什么，哪种错误更要紧。'}</p>
    <Parallel text={task.question} language={language}/>
    <div className="answers">{choices.map((label,i)=><button key={i} aria-pressed={choice===i}
      className={choice!==i?'':correct?'correct':'wrong'} onClick={()=>pick(i)}>
      <span>{String.fromCharCode(65+i)}</span>{compact(label,language)}
    </button>)}</div>
    {feedback && <Feedback key={choice} text={feedback} language={language} correct={correct}/>}
    <div className="row">
      {feedback && <FoundationsLink language={language} workshop={workshop} step={task.step}/>}
      <button className="secondary" onClick={()=>{pick(undefined);setIndex((index+1)%cases.length)}}>
        {index+1===cases.length?(en?'Start over':'再来一轮'):(en?'Next case':'换个情境')}
      </button>
    </div>
  </section>
}
