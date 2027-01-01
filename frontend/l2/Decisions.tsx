import { useContext, useId, useState } from 'react'
import { FoundationsLink } from '../foundations/FoundationsLink'
import { cases, choices } from '../../content/cs231n/l2/decisions'
import type { Pair } from '../../content/cs231n/lessons'
import { compact, Parallel } from '../lessonUI'
import type { LessonView } from '../Reader'
import { ClearSelectionContext, useDynamicExample } from '../StudyItem'

type Props=Pick<LessonView,'language'|'openFoundations'>

function Feedback({language,text,correct}:Pick<Props,'language'> & {text:Pair;correct:boolean}) {
  const id=useDynamicExample(undefined)
  const en=language==='en'
  return <div role="status" data-example={id}>
    <strong>{correct?(en?'Good fit':'选对了'):(en?'Try again':'再想想')}</strong>
    <Parallel text={text} language={language}/>
  </div>
}

export function Decisions({language,openFoundations,lossCase}:Props & Pick<LessonView,'lossCase'>) {
  const en=language==='en'
  const clearSelection=useContext(ClearSelectionContext)
  const guide=useId()
  const index=lossCase?.index??0
  const [choice,pick]=useState<number>()
  const task=cases[index]
  function choose(i:number) {
    if(i===index) return
    pick(undefined)
    lossCase?.select(i)
  }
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
    <div className="l4-switch">{cases.map(({title},i)=>
      <button key={i} aria-pressed={i===index} onClick={()=>choose(i)}>{compact(title,language)}</button>)}</div>
    <details className="task-guide">
      <summary onClick={()=>clearSelection(guide)}>{en?'How do I choose?':'怎么选？先看要预测什么'}</summary>
      <dl data-example={guide}>
        <dt>{en?'A number':'预测一个数'}</dt>
        <dd>{en?'If every unit of error costs the same, average the absolute errors (MAE).':'每差一个单位代价相同时，用平均绝对误差（MAE）。'}</dd>
        <dt>{en?'One of several classes':'多类单选'}</dt>
        <dd>{en?'Use Softmax cross-entropy. For equally costly mistakes, report accuracy.':'用 Softmax 交叉熵训练。分错代价相同时，看准确率。'}</dd>
        <dt>{en?'One or more yes/no decisions':'一个或多个是非判断'}</dt>
        <dd>{en?'Use binary cross-entropy (BCE) per decision. Recall measures the share of real positives found. F1 balances recall with precision, the share of alerts that were correct.':'每项用二元交叉熵（BCE）。怕漏掉正例，看召回率，也就是实际正例中找回了多少。还在意报出的有多准（精确率）时，可用 F1 兼顾两者。'}</dd>
      </dl>
    </details>
    <Parallel text={task.question} language={language}/>
    <div className="answers">{choices.map((label,i)=><button key={i} aria-pressed={choice===i}
      className={choice!==i?'':correct?'correct':'wrong'} onClick={()=>pick(i)}>
      <span>{String.fromCharCode(65+i)}</span>{compact(label,language)}
    </button>)}</div>
    {feedback && <Feedback key={choice} text={feedback} language={language} correct={correct}/>}
    <div className="row">
      {feedback && <FoundationsLink key={choice} language={language} openFoundations={openFoundations} step={task.step}/>}
      <button className="secondary" onClick={()=>choose((index+1)%cases.length)}>
        {index+1===cases.length?(en?'Start over':'再来一轮'):(en?'Next case':'换个情境')}
      </button>
    </div>
  </section>
}
