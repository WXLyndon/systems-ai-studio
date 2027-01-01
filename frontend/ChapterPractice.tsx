import { useState } from 'react'
import { Check, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import type { LessonView } from './Reader'
import type { Pair } from '../content/cs231n/lessons'
import { rateCard } from './learningPath'
import { useDynamicExample, useStudyItem } from './StudyItem'
import { compact, Parallel } from './lessonUI'
import { chapterFor, levels } from './chapters'
import { mainKey } from './progress'
import { quizOptions } from './quizOptions'
import { navigationColumns } from './Chapter'

function NumberStrip({label,total,index,jump,checked}: {
  label:string;total:number;index:number;jump:(i:number)=>void;checked:(i:number)=>string
}) {
  return <div className="number-strip" style={navigationColumns(total,12,6)}>{Array.from({length:total},(_,i)=>
    <button key={i} aria-label={`${label} ${i+1}`} className={checked(i)}
      aria-current={index===i?'step':undefined} onClick={()=>jump(i)}>{i+1}</button>)}</div>
}

const legacyNotice:Pair=[
  'Your previous single-question result is preserved. Starting the new test will use the full chapter score for this lesson. Your old response counts toward question 1.',
  '原单题结果已保留。开始新版自测后，本讲将按整章成绩判定，旧答案会自动计入第 1 题。',
]

export function Test({entry,lesson,progress,position,patchProgress,language,openReading}:LessonView) {
  const {questions,questionSections,questionDetails,guided}=chapterFor(lesson.id)!
  const en = language==='en'
  const answers = progress.answers ?? {}
  const correct = (i:number)=>answers[i]===questions[i].correct
  const first = questions.findIndex((_,i)=>!correct(i))
  const [index,setIndex] = useState(position?.quiz??(first===-1?0:first))
  function jump(i:number) {
    setIndex(i)
    patchProgress({},{quiz:i})
  }
  const q = questions[index]
  const section=questionSections[index]
  const detail=questionDetails?.[index+1]
  const {choices,lines}=quizOptions(mainKey(lesson.id)!,index,q.options)
  const legacy=entry.answer!==undefined && !progress.answers
  useStudyItem(legacy?'notice':'quiz',index,legacy?legacyNotice:q.ask,legacy?[]:lines)
  const score = questions.filter((_,i)=>correct(i)).length
  const answered = answers[index] !== undefined
  const explanation=useDynamicExample(undefined,String(answers[index]))
  if (legacy) return <div className="l4-board">
    <Parallel language={language} text={legacyNotice}/>
    <button className="secondary reveal" onClick={()=>patchProgress({answers:{0:entry.answer!}})}>{en?'Start new test':'开始新版自测'}</button>
  </div>
  const allCorrect = score===questions.length
  const retry = ()=>{
    const remaining = {...answers}
    delete remaining[index]
    patchProgress({answers:remaining})
  }
  const advance = ()=>{
    for (let offset=1;offset<=questions.length;offset++) {
      const j=(index+offset)%questions.length
      if (!correct(j)) {jump(j);return}
    }
  }
  return <>
    <div className="row">
      <h3>{en?'Optional · Chapter quiz':'选学 · 章节自测'}</h3>
      <span className="score">{score} / {questions.length} {allCorrect?(en?'· Passed':'· 已通过'):(en?'correct':'答对')}</span>
    </div>
    <NumberStrip label={en?'Question':'题目'} total={questions.length} index={index} jump={jump}
      checked={i=>correct(i)?'good':answers[i]===undefined?'':'miss'}/>
    <p className="guide">{en?'Answer all questions correctly to pass. Core progress is separate.':'全部答对即可通过，成绩不影响核心掌握。'}
      {openReading && <button className="study-link" onClick={()=>openReading(true)}>
        {en?'Core · Explain without notes':'核心 · 理解检查与复述'}</button>}</p>
    <div className="l4-question">
      <Parallel text={q.ask} language={language}/>
      <div className="answers">{choices.map(({index:i,label,text})=>
        <button key={i} disabled={answered} className={answered && i===q.correct?'correct':answers[index]===i?'wrong':''}
          onClick={()=>patchProgress({answers:{...answers,[index]:i}},{quiz:index})}>
          <span>{label}</span>{text}{answered && i===q.correct && <Check size={16}/>}
        </button>)}</div>
      {answered && <div className="explanation" data-example={explanation}>
        <h3>{correct(index)?(en?'Correct':'回答正确'):(en?'Revisit this step':'再看这一步')}</h3>
        <Parallel language={language} text={q.why}/>
        <div className="row">
          <button className="secondary" onClick={retry}><RotateCcw/>{en?'Retry':'重答本题'}</button>
          {openReading && <button className="study-link" onClick={()=>openReading(false,section,!!detail)}>
            {!guided?.core.includes(section) && (en?'Optional · ':'选学 · ')}
            {en?'Revisit section '+section:'回看第 '+section+' 节'}
            {detail && ' · '+compact(levels[detail],language)}</button>}
          {!allCorrect && questions.some((_,i)=>!correct(i) && i!==index) &&
            <button className="secondary" onClick={advance}>{en?'Next target':'下一道待练题'}<ChevronRight/></button>}
        </div>
      </div>}
    </div>
  </>
}

export function Review({lesson,progress,position,patchProgress,language}:LessonView) {
  const {cards}=chapterFor(lesson.id)!
  const en = language==='en'
  const known=progress.known ?? []
  const [index,setIndex] = useState(()=>position?.review??Math.max(0,cards.findIndex((_,i)=>!known.includes(i))))
  const [open,setOpen] = useState(false)
  useStudyItem('card',index,cards[index].front,[],open)
  const answer=useDynamicExample(undefined,String(open))
  function jump(i:number,updated?:ReturnType<typeof rateCard>) {
    const review=(i+cards.length)%cards.length
    setIndex(review)
    setOpen(false)
    patchProgress(updated?{known:updated.known}:{},updated?{review,revisit:updated.revisit}:{review})
  }
  function grade(mastered:boolean) {
    const updated=rateCard(known,position?.revisit,index,mastered)
    for(let n=1;n<cards.length;n++){
      if(!updated.known.includes((index+n)%cards.length))return jump(index+n,updated)
    }
    jump(mastered ? index+1 : index,updated)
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
        <div className="flash-back" data-example={answer}><Parallel language={language} text={cards[index].back}/></div>
        <div className="recall-actions"><button className="secondary" onClick={()=>grade(false)}>{en?'Revisit':'再练一次'}</button>
          <button className="primary" onClick={()=>grade(true)}><Check/>{en?'Got it':'已掌握'}</button></div>
      </> : <button className="secondary" onClick={()=>setOpen(true)}>{en?'Reveal answer':'查看答案'}</button>}
    </section>
    <p className="guide">{en?'Use as many cards as you need. Green marks are separate from your self-check. Confirm below when you can explain the main idea without notes.':'按需选卡练习，先复述再查看答案。绿色代表已掌握的卡片。能合上笔记讲清本讲要点，就可以在下方确认。'}</p>
  </>
}
