import { useState } from 'react'
import { Check, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import type { LessonView } from './Reader'
import { useStudyItem } from './StudyItem'
import { Parallel } from './lessonUI'
import type { Card, Question } from '../content/cs231n/chapter'

function NumberStrip({label,total,index,jump,checked}: {
  label:string;total:number;index:number;jump:(i:number)=>void;checked:(i:number)=>string
}) {
  return <div className="number-strip">{Array.from({length:total},(_,i)=>
    <button key={i} aria-label={`${label} ${i+1}`} className={checked(i)}
      aria-current={index===i?'step':undefined} onClick={()=>jump(i)}>{i+1}</button>)}</div>
}

export function Test({entry,patch,language,questions,field}: LessonView & {
  questions: Question[]; field: 'l2Answers' | 'l3Answers' | 'l4Answers' | 'l5Answers' | 'l6Answers'
}) {
  const en = language==='en'
  const answers = entry[field] ?? {}
  const correct = (i:number)=>answers[i]===questions[i].correct
  const first = questions.findIndex((_,i)=>!correct(i))
  const [index,setIndex] = useState(first===-1?0:first)
  const q = questions[index]
  useStudyItem('quiz',index,q.ask,q.options)
  const score = questions.filter((_,i)=>correct(i)).length
  const answered = answers[index] !== undefined
  if (entry.answer!==undefined && !entry[field]) return <div className="l4-board">
    <Parallel language={language} text={['Your previous single-question result is preserved. Starting the new test will use the full chapter score for this lesson. Your old response counts toward question 1.',
      '原单题结果已保留。开始新版自测后，本讲将按整章成绩判定，旧答案会自动计入第 1 题。']}/>
    <button className="secondary reveal" onClick={()=>patch({[field]:{0:entry.answer!}})}>{en?'Start new test':'开始新版自测'}</button>
  </div>
  const allCorrect = score===questions.length
  const retry = ()=>{
    const remaining = {...answers}
    delete remaining[index]
    patch({[field]:remaining})
  }
  const advance = ()=>{
    for (let offset=1;offset<=questions.length;offset++) {
      const j=(index+offset)%questions.length
      if (!correct(j)) {setIndex(j);return}
    }
  }
  return <>
    <div className="row">
      <h3>{en?'Chapter quiz':'章节自测'}</h3>
      <span className="score">{score} / {questions.length} {allCorrect?(en?'· Passed':'· 已通过'):(en?'correct':'答对')}</span>
    </div>
    <NumberStrip label={en?'Question':'题目'} total={questions.length} index={index} jump={setIndex}
      checked={i=>correct(i)?'good':answers[i]===undefined?'':'miss'}/>
    <p className="guide">{en?'Answer every question correctly. Retry individual mistakes.':'全部答对后通过，可单独重答错题。'}</p>
    <div className="l4-question">
      <Parallel text={q.ask} language={language}/>
      <div className="answers">{q.options.map((option,i)=>
        <button key={i} disabled={answered} className={answered && i===q.correct?'correct':answers[index]===i?'wrong':''}
          onClick={()=>patch({[field]:{...answers,[index]:i}})}>
          <span>{'ABC'[i]}</span>{option}{answered && i===q.correct && <Check size={16}/>}
        </button>)}</div>
      {answered && <div className="explanation">
        <h3>{correct(index)?(en?'Correct':'回答正确'):(en?'Revisit this step':'再看这一步')}</h3>
        <Parallel language={language} text={q.why}/>
        <div className="row">
          <button className="secondary" onClick={retry}><RotateCcw/>{en?'Retry':'重答本题'}</button>
          {!allCorrect && questions.some((_,i)=>!correct(i) && i!==index) &&
            <button className="secondary" onClick={advance}>{en?'Next target':'下一道待练题'}<ChevronRight/></button>}
        </div>
      </div>}
    </div>
  </>
}

export function Review({entry,patch,language,cards,field}: LessonView & {
  cards: Card[]; field: 'l2Known' | 'l3Known' | 'l4Known' | 'l5Known' | 'l6Known'
}) {
  const en = language==='en'
  const known=entry[field] ?? []
  const [index,setIndex] = useState(()=>Math.max(0,cards.findIndex((_,i)=>!known.includes(i))))
  const [open,setOpen] = useState(false)
  useStudyItem('card',index,cards[index].front)
  function jump(i:number) {setIndex((i+cards.length)%cards.length);setOpen(false)}
  function grade(mastered:boolean) {
    const list = known.filter(i=>i!==index)
    if(mastered)list.push(index)
    patch({[field]:list})
    for(let n=1;n<cards.length;n++){
      if(!list.includes((index+n)%cards.length))return jump(index+n)
    }
    jump(mastered ? index+1 : index)
  }
  return <>
    <div className="row"><h3>{en?'Recall cards':'复习卡片'}</h3><span className="score">{en?'Known':'已掌握'} {known.length} / {cards.length}</span></div>
    <NumberStrip label={en?'Card':'卡片'} total={cards.length} index={index} jump={jump} checked={i=>known.includes(i)?'good':''}/>
    <section className="l4-board recall">
      <div className="row">
        <button className="icon" aria-label={en?'Previous card':'上一张'} onClick={()=>jump(index-1)}><ChevronLeft/></button>
        <span className="eyebrow">RECALL · {String(index+1).padStart(2,'0')}</span>
        <button className="icon" aria-label={en?'Next card':'下一张'} onClick={()=>jump(index+1)}><ChevronRight/></button>
      </div>
      <Parallel language={language} text={cards[index].front}/>
      {open ? <>
        <div className="flash-back"><Parallel language={language} text={cards[index].back}/></div>
        <div className="recall-actions"><button className="secondary" onClick={()=>grade(false)}>{en?'Revisit':'再练一次'}</button>
          <button className="primary" onClick={()=>grade(true)}><Check/>{en?'Got it':'已掌握'}</button></div>
      </> : <button className="secondary" onClick={()=>setOpen(true)}>{en?'Reveal answer':'查看答案'}</button>}
    </section>
    <p className="guide">{en?'Explain the idea aloud, then reveal the answer. Green cards are saved as known. Mark the session complete separately.':'先独立复述，再查看答案。绿色卡片代表已掌握。复述完本组后，单独标记本讲复习进度。'}</p>
  </>
}
