import { lazy, Suspense, useState } from 'react'
import { ArrowRight, BookOpen, Check, CirclePlay, ClipboardList, Code2, FileText, FlaskConical, Lightbulb, NotebookPen, RotateCcw, SquareArrowOutUpRight, Video } from 'lucide-react'
import { type Lesson } from '../content/cs231n/lessons'
import { type Tab, type Entry, completed, type Language } from './journal'
import { compact, Parallel, Formula, Resource } from './lessonUI'
import { ExperimentPanel } from './Experiments'

export const tabs = [
  { id: 'lecture', label: '课程视频', en: 'Lecture', icon: Video, field: 'watched', task: '观看视频', action: '视频已看完' },
  { id: 'concepts', label: '核心概念', en: 'Concepts', icon: BookOpen, field: 'read', task: '阅读核心概念', action: '已读完本节' },
  { id: 'visualizer', label: '交互实验', en: 'Visualizer', icon: FlaskConical, field: 'lab', task: '完成交互实验', action: '实验已完成' },
  { id: 'assignment', label: '编程作业', en: 'Assignment', icon: Code2, field: 'practice', task: '完成编程练习', action: '练习已完成' },
  { id: 'quiz', label: '自测', en: 'Quiz', icon: ClipboardList, field: 'answer', task: '通过自测', action: '' },
  { id: 'review', label: '复习', en: 'Review', icon: RotateCcw, field: 'reviewed', task: '独立复述知识点', action: '已完成复习' },
] as const

export type LessonView = {
  lesson: Lesson; language: Language; entry: Entry; tab: Tab
  go: (tab: Tab) => void
  patch: (changes: Entry) => void
  capture: (text: string) => void
}

const LectureTwo = lazy(() => import('./l2/LectureTwo'))
const LectureThree = lazy(() => import('./l3/LectureThree'))
const LectureFour = lazy(() => import('./l4/LectureFour'))

function Lecture({lesson, language}: LessonView) {
  const [playing, setPlaying] = useState(false)
  const en = language === 'en'
  const video = `https://www.youtube.com/watch?v=${lesson.video}`
  const slides = `https://cs231n.stanford.edu/slides/2025/lecture_${lesson.id}`
  return <>
    {playing ? <iframe className="movie" title={lesson.title[0]} src={`https://www.youtube-nocookie.com/embed/${lesson.video}?autoplay=1`} allow="autoplay; fullscreen; picture-in-picture"/>
      : <button className="movie cover" onClick={() => setPlaying(true)}>
        <CirclePlay size={54} strokeWidth={1.45}/>
        <strong>{en?'Play lecture':'播放课程视频'}</strong>
        <span>Stanford Online · Spring 2025 · YouTube</span>
      </button>}
    <div className="resources">
      <Resource href={video}><Video/>{en?'Open on YouTube':'在 YouTube 观看'}</Resource>
      <Resource href={`${slides}${lesson.id===1?'_part_1':''}.pdf`}><FileText/>Slides {lesson.id===1?'I':''}</Resource>
      {lesson.id===1 && <Resource href={slides+'_part_2.pdf'}><FileText/>Slides II</Resource>}
      <Resource href="https://cs231n.stanford.edu/2025/schedule.html"><BookOpen/>{en?'Course schedule':'课程表与阅读材料'}</Resource>
    </div>
    {lesson.id===2 && <div className="resources">
      <Resource href="https://cs231n.github.io/classification/"><BookOpen/>{en?'k-NN and validation':'近邻分类与验证集'}</Resource>
      <Resource href="https://cs231n.github.io/linear-classify/"><BookOpen/>{en?'Linear classifiers and Softmax':'线性分类与 Softmax'}</Resource>
    </div>}
    {lesson.id===3 && <div className="resources">
      <Resource href="https://cs231n.github.io/optimization-1/"><BookOpen/>{en?'Gradients and optimization':'梯度与优化'}</Resource>
      <Resource href="https://cs231n.github.io/neural-networks-3/"><BookOpen/>{en?'Training and monitoring':'训练与诊断'}</Resource>
    </div>}
    {lesson.id===4 && <div className="resources">
      <Resource href="https://cs231n.github.io/optimization-2/"><BookOpen/>{en?'Backpropagation notes':'反向传播笔记'}</Resource>
      <Resource href="https://cs231n.github.io/neural-networks-1/"><BookOpen/>{en?'Network architecture':'网络结构与激活'}</Resource>
      <Resource href="https://cs231n.github.io/neural-networks-3/"><BookOpen/>{en?'Gradient checks':'梯度检查指南'}</Resource>
    </div>}
    <h2>{en?'Watch for':'带着问题看视频'}</h2>
    <Parallel text={lesson.quiz.ask} language={language}/>
  </>
}

function Quiz({lesson, entry, language, patch}: LessonView) {
  const {quiz} = lesson
  const done = entry.answer !== undefined
  const correct = entry.answer === quiz.correct
  const en = language === 'en'
  return <>
    <h2>{en?'Knowledge check':'知识自测'}</h2>
    <Parallel text={quiz.ask} language={language}/>
    <div className="answers">
      {quiz.choices.map((option,i) => <button key={i} disabled={done}
        className={done && i===quiz.correct?'correct':entry.answer===i?'wrong':''}
        onClick={() => patch({answer:i})}><span>{'ABC'[i]}</span>{option}
        {done && i===quiz.correct && <Check size={18}/>}</button>)}
    </div>
    {done && <div className="explanation">
      <h3>{correct ? (en?'Correct':'回答正确') : (en?'Try again':'再想一想')}</h3>
      <Parallel text={quiz.why} language={language}/>
      <button className="secondary" onClick={() => patch({answer:undefined})}><RotateCcw/>{en?'Reset answer':'重新作答'}</button>
    </div>}
  </>
}

function Recall({lesson,language}: LessonView) {
  const [open,setOpen] = useState(false)
  const en = language==='en'
  return <>
    <h2>{en?'Recall without notes':'合上笔记，试着复述'}</h2>
    <Parallel language={language} text={[
      `Explain “${lesson.topic[0]}” in your own words. Write down the formula and give one example.`,
      `用自己的话解释「${lesson.topic[1]}」，试着写出公式，再举一个具体的例子。`,
    ]}/>
    <button className="secondary reveal" aria-expanded={open} onClick={()=>setOpen(!open)}><Lightbulb/>{open?(en?'Hide':'收起提示'):(en?'Check your explanation':'展开要点核对')}</button>
    {open && <><Formula expression={lesson.formula}/><Parallel text={lesson.example} language={language}/></>}
  </>
}

function Activity(props: LessonView) {
  const {lesson, language, tab, capture} = props
  if (tab === 'lecture') return <Lecture {...props}/>
  if (lesson.id === 2) return <Suspense fallback="…"><LectureTwo {...props}/></Suspense>
  if (lesson.id === 3) return <Suspense fallback="…"><LectureThree {...props}/></Suspense>
  if (lesson.id === 4) return <Suspense fallback="…"><LectureFour {...props}/></Suspense>

  const en = language === 'en'
  const mono = en || language === 'zh'
  const assignment = lesson.assignment
  const topic = <h2>{mono ? compact(lesson.topic,language) : <>{lesson.topic[0]}<span>{lesson.topic[1]}</span></>}</h2>
  return <>
    {tab === 'concepts' && <>
      <div className="section-head">
        {topic}
        <button className="excerpt" onClick={()=>capture((mono ? compact(lesson.lead,language) : lesson.lead.join('\n')))}>
          <NotebookPen size={15}/>{en?'To notes':'摘录到笔记'}
        </button>
      </div>
      <Parallel text={lesson.lead} language={language}/>
      <Formula expression={lesson.formula}/>
      <div className="worked"><h3><Lightbulb size={16}/>{en?'Worked example':'数值示例'}</h3>
        <Parallel text={lesson.example} language={language}/>
      </div>
    </>}
    {tab === 'visualizer' && <>
      {topic}
      <ExperimentPanel key={lesson.id} id={lesson.id} english={en}/>
      <Parallel language={language} text={lesson.example}/>
      <Formula expression={lesson.formula}/>
    </>}
    {tab==='assignment' && <>
      <h2>{assignment ? `Assignment ${assignment[0]} · ${assignment[1]}` : (en?'Independent practice':'独立练习')}</h2>
      <Parallel text={lesson.task} language={language}/>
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
  const next = tabs[idx+1]
  const done = completed(entry,lesson)[idx]
  const action = [2,3,4].includes(lesson.id) && tab==='concepts' ? '已读完本讲概念' : active.action
  return <div className="reader">
    <Activity {...props}/>
    <footer className="reader-actions">
      {active.id !== 'quiz' && <button aria-pressed={done} className={done?'finished':'primary'} onClick={()=>patch({[active.field]:!done})}>
        <Check/>{done?(en?'Completed · Undo':'已完成 · 撤销'):(en?'Mark complete':action)}
      </button>}
      {next && <button className="secondary" aria-label={en?'Next activity: '+next.en:'下一项 · '+next.label} onClick={()=>go(next.id)}>{en?next.en:next.label}<ArrowRight/></button>}
    </footer>
  </div>
}
