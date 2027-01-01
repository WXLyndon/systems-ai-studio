import { useState } from 'react'
import { recall } from '../content/cs231n/electives'
import { useDynamicExample, useStudyItem } from './StudyItem'
import { labeledOptions } from './quizOptions'
import { chapterFor, workshopPages } from './chapters'
import { workshopFor, activeWorkshop, type ChapterProgress } from './progress'
import type { Position } from './learningPath'
import { CoreCheck, NextLecture } from './CoreCheck'
import { ArrowRight, BookOpen, Check, CirclePlay, ClipboardList, Code2, FileText, FlaskConical, Lightbulb, NotebookPen, RotateCcw, SquareArrowOutUpRight, Video } from 'lucide-react'
import { readings, schedule, slides } from '../content/cs231n/resources'
import { type Lesson } from '../content/cs231n/lessons'
import { type Tab, type Entry, completed, type Language } from './journal'
import { compact, Parallel, Formula, Resource } from './lessonUI'
import { electiveExcerpt, ElectiveNotes, ExperimentPanel } from './Experiments'

export const tabs = [
  { id: 'lecture', label: '课程视频', en: 'Lecture', icon: Video, field: 'watched', task: '观看视频', action: '视频已看完' },
  { id: 'concepts', label: '核心概念', en: 'Concepts', icon: BookOpen, field: 'read', task: '阅读核心概念', action: '已读完本节' },
  { id: 'visualizer', label: '交互实验', en: 'Visualizer', icon: FlaskConical, field: 'lab', task: '动手验证（含正文）', action: '实验已完成' },
  { id: 'assignment', label: '编程作业', en: 'Assignment', icon: Code2, field: 'practice', task: '完成编程练习', action: '练习已完成' },
  { id: 'quiz', label: '自测', en: 'Quiz', icon: ClipboardList, field: 'answer', task: '通过自测', action: '' },
  { id: 'review', label: '复习', en: 'Review', icon: RotateCcw, field: 'reviewed', task: '能独立复述', action: '能独立复述' },
] as const

export type LessonView = {
  lesson: Lesson; language: Language; entry: Entry; tab: Tab
  progress: ChapterProgress
  position: Position
  patchProgress: (changes:ChapterProgress,position?:Position) => void
  go: (tab: Tab,changes?:Entry) => void
  openReading?:(recap:boolean,section?:number,expand?:boolean)=>void
  revealDetail?:()=>void
  lossCase?:{index:number;select:(index:number)=>void}
  nextLecture?: {id:number;optional:boolean;open:()=>void}
  openTiny?:()=>void
  openFoundations?:(step:number)=>void
  workshop?: {origin:number;open:(step?:number)=>void;back:()=>void}
  patch: (changes: Entry) => void
  capture: (text: string) => void
}

function Lecture({lesson, language, entry, go}: LessonView) {
  const en = language === 'en'
  const video = `https://www.youtube.com/watch?v=${lesson.video}`
  const links = (year:2025|2026)=>slides(lesson.id,year).map((url,i,parts)=>
    <Resource key={url} href={url}><FileText/>{year} {year===2025?(en?'Video slides':'视频配套课件'):(en?'Slides':'课件')}{parts.length>1?' '+(i+1):''}</Resource>)
  return <>
    <div className="study-start">
      <strong>{en?'After the lecture':'看完这讲，怎样巩固？'}</strong>
      <p>{en?'Read the key ideas. Predict what will change, then test one example here or in the lab. Once you can explain it without notes, you can stop. Save longer quizzes and coding for later.':
        '读核心概念，先猜结果，再动手验证一个例子。正文和实验页选一处做就够了。合上笔记能讲清原因，就可以停。完整自测和编程另排时间。'}</p>
      <button className="study-link" onClick={()=>go('concepts',{watched:true})}>
        {entry.watched?(en?'Continue with concepts':'继续巩固本讲'):(en?'Already watched · Start studying':'我已看完视频，开始巩固')}<ArrowRight size={15}/>
      </button>
    </div>
    <div className="lecture-video">
      <Resource href={video}>
        <CirclePlay/>
        <span><strong>{en?'Watch on YouTube':'在 YouTube 观看'}</strong>Stanford Online · Spring 2025</span>
        <small>{en?'Opens in a new tab':'在新标签页打开'}</small>
      </Resource>
    </div>
    <div className="resources lecture-links">
      {links(2026)}
      <Resource href={schedule}><BookOpen/>{en?'2026 schedule & readings':'2026 课表与阅读材料'}</Resource>
      {links(2025)}
    </div>
    {lesson.id===5 && <p className="guide">{en?'The Spring 2026 schedule links to an L5 PDF dated 2025 on its cover.':'2026 课表链接的 L5 课件封面仍标有 2025 年。'}</p>}
    <div className="resources">
      {readings[lesson.id]?.map(([href,title])=><Resource key={href} href={href}><BookOpen/>{title[en?0:1]}</Resource>)}
      <Resource href="https://cs231n.github.io/"><BookOpen/>{en?'Course notes index':'课程笔记目录'}</Resource>
    </div>
    <h2>{en?'Watch for':'带着问题看视频'}</h2>
    <Parallel text={lesson.quiz.ask} language={language}/>
  </>
}

function Quiz({lesson, entry, language, patch,go}: LessonView) {
  const {quiz} = lesson
  const {choices,lines} = labeledOptions(quiz.choices)
  useStudyItem('quiz',0,quiz.ask,lines)
  const done = entry.answer !== undefined
  const feedback=useDynamicExample(undefined,String(done))
  const correct = entry.answer === quiz.correct
  const en = language === 'en'
  return <>
    <h2>{en?'Knowledge check':'知识自测'}</h2>
    <Parallel text={quiz.ask} language={language}/>
    <div className="answers">
      {choices.map(({index:i,label,text}) => <button key={i} disabled={done}
        className={done && i===quiz.correct?'correct':entry.answer===i?'wrong':''}
        onClick={() => patch({answer:i})}><span>{label}</span>{text}
        {done && i===quiz.correct && <Check size={18}/>}</button>)}
    </div>
    {done && <div className="explanation" data-example={feedback}>
      <h3>{correct ? (en?'Correct':'回答正确') : (en?'Try again':'再想一想')}</h3>
      <Parallel text={quiz.why} language={language}/>
      <div className="row">
        <button className="secondary" onClick={() => patch({answer:undefined})}><RotateCcw/>{en?'Reset answer':'重新作答'}</button>
        <button className="study-link" onClick={()=>go('concepts')}>{en?'Revisit concepts':'回看概念'}</button>
      </div>
    </div>}
  </>
}

function Recall({lesson,language}: LessonView) {
  const [open,setOpen] = useState(false)
  const {front,back}=recall[lesson.id]
  useStudyItem('card',0,front,[],open)
  const hints=useDynamicExample(undefined,String(open))
  const en = language==='en'
  return <>
    <h2>{en?'Recall without notes':'合上笔记，试着复述'}</h2>
    <Parallel language={language} text={front}/>
    <button className="secondary reveal" aria-expanded={open} onClick={()=>setOpen(!open)}><Lightbulb/>{open?(en?'Hide':'收起提示'):(en?'Check your explanation':'展开要点核对')}</button>
    {open && <div data-example={hints}>
      <Formula expression={lesson.formula}/><Parallel text={lesson.example} language={language}/>
      <Parallel text={back} language={language}/>
    </div>}
  </>
}

function ElectiveAssignment({lesson,language}:LessonView) {
  const en=language==='en', assignment=lesson.assignment
  const title=assignment?`Assignment ${assignment[0]} · ${assignment[1]}`:undefined
  useStudyItem('assignment',0,title?[title,title]:['Independent practice','独立练习'],lesson.task)
  return <>
    <h2>{title??(en?'Independent practice':'独立练习')}</h2>
    <Parallel text={lesson.task} language={language}/>
  </>
}

function Activity(props: LessonView) {
  const {lesson, language, tab, capture} = props
  if (tab === 'lecture') return <Lecture {...props}/>
  const Page = chapterFor(lesson.id)?.Page
  if (Page) return <Page {...props}/>

  const en = language === 'en'
  const mono = en || language === 'zh'
  const assignment = lesson.assignment
  const topic = <h2>{mono ? compact(lesson.topic,language) : <>{lesson.topic[0]}<span>{lesson.topic[1]}</span></>}</h2>
  return <>
    {tab === 'concepts' && <>
      <div className="section-head">
        {topic}
        <button className="excerpt" onClick={()=>capture(electiveExcerpt(lesson,language))}>
          <NotebookPen size={15}/>{en?'To notes':'摘录到笔记'}
        </button>
      </div>
      <Parallel text={lesson.lead} language={language}/>
      <Formula expression={lesson.formula}/>
      <div className="worked"><h3><Lightbulb size={16}/>{en?'Worked example':'数值示例'}</h3>
        <Parallel text={lesson.example} language={language}/>
      </div>
      <ElectiveNotes id={lesson.id} language={language}/>
      {lesson.id===13 && <section className="worked">
        <Resource href="https://cs231n.stanford.edu/slides/2026/lecture_14.pdf"><FileText/>{en?'Stanford L14 · External slides':'Stanford L14 · 外部课件'}</Resource>
      </section>}
    </>}
    {tab === 'visualizer' && <>
      {topic}
      <ExperimentPanel key={lesson.id} id={lesson.id} language={language}/>
      <Parallel language={language} text={lesson.example}/>
      <Formula expression={lesson.formula}/>
    </>}
    {tab==='assignment' && <>
      <ElectiveAssignment {...props}/>
      <div className="resources">
        {assignment && <Resource href={`https://cs231n.github.io/assignments2026/assignment${assignment[0]}/`}><FileText/>{en?'2026 handout & starter code':'2026 作业说明与代码包'}</Resource>}
        <Resource href="https://colab.research.google.com/"><SquareArrowOutUpRight/>{en?'Open Colab':'打开 Colab'}</Resource>
        <Resource href="https://cs231n.github.io/setup-instructions/"><BookOpen/>{en?'Setup guide':'环境指南'}</Resource>
      </div>
      <p className="guide">{en?'Use your own notebook copy. Check off this exercise here after verifying your results.':'在自己的 Notebook 副本中完成练习，核对结果后回到这里手动标记。'}</p>
    </>}
    {tab==='quiz' && <Quiz {...props}/>}
    {tab==='review' && <Recall {...props}/>}
  </>
}

export function Reader(props: LessonView) {
  const {lesson, language, entry, tab, go, patch} = props
  const en = language === 'en'
  const idx = tabs.findIndex(t=>t.id===tab)
  const active = tabs[idx]
  const next = tab==='visualizer'?tabs.find(t=>t.id==='review'):tabs[idx+1]
  const practice=tab==='assignment'?workshopFor(lesson.id):undefined
  const opened=activeWorkshop(lesson.id,tab,entry)
  const WorkshopPage=opened && workshopPages[opened.key]
  const done = completed(entry,lesson)[idx]
  const guided=chapterFor(lesson.id)?.guided
  const back=props.workshop
  return <div className="reader">
    {opened && back && <button className="study-link workshop-back" onClick={back.back}>
      <ArrowRight size={15}/>{en?'Return to L':'返回 L'}{back.origin}{en?' · Resume':' · 继续上次学习'}
    </button>}
    {practice && <div className="l4-switch workshop-switch">
      <button aria-pressed={!opened} onClick={()=>go('assignment')}>
        L{lesson.id} {en?'assignments':'作业'}</button>
      <button aria-pressed={!!opened} onClick={()=>back?.open()}>{compact(practice.title,language)}</button>
    </div>}
    {tab==='visualizer' && <p className="study-hint">{entry.lab?
      (en?'Lab already confirmed. Try a new variation if you like.':'实验已确认，可以选一个新条件再试。'):
      (en?'Already tested an example in the text? You can mark the lab complete here.':'正文里的实验也算。做过了可以直接标记完成。')}</p>}
    {WorkshopPage?<WorkshopPage {...props}/>:<Activity {...props}/>}
    {tab==='concepts' && !guided && <CoreCheck view={props}/>}
    {tab!=='concepts' && !opened && <footer className="reader-actions">
      {active.id !== 'quiz' && <button aria-pressed={done} className={done?'finished':'primary'} onClick={()=>patch({[active.field]:!done})}>
        <Check/>{done?(en?'Completed · Undo':'已完成 · 撤销'):(en?'Mark complete':active.action)}
      </button>}
      {tab==='visualizer' && props.openReading?
        <button className="secondary" onClick={()=>props.openReading?.(true)}>{en?'Check & recap':'理解检查与复述'}<ArrowRight/></button>:
        next && <button className="secondary" aria-label={en?'Next activity: '+next.en:'下一项 · '+next.label} onClick={()=>go(next.id)}>{en?next.en:next.label}<ArrowRight/></button>}
      {tab==='review' && <NextLecture {...props}/>}
    </footer>}
  </div>
}
