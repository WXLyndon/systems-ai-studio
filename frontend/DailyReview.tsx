import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronLeft, ChevronRight, Layers, RotateCcw, X } from 'lucide-react'
import { diagnostics, type Diagnostic } from '../content/cs231n/diagnostics'
import { cards as foundationCards } from '../content/cs231n/l2/workshopPractice'
import { lessons, type Pair } from '../content/cs231n/lessons'
import { chapterFor, levels } from './chapters'
import type { Language, SaveStatus, Study } from './journal'
import { compact, Parallel } from './lessonUI'
import { mainKey, workshopFor, type WorkshopKey } from './progress'
import { quizOptions } from './quizOptions'
import { basicStep, dailyDeck, overview, recordReview, reviewDay, reviewTargets, workshopChecks, type ReviewItem, type ReviewTarget } from './review'
import type { LessonView } from './Reader'
import './dailyReview.css'

type Props={
  study:Study
  save:(study:Study)=>void
  status:SaveStatus
  retry:()=>void
  close:()=>void
  revisit:(target:ReviewTarget)=>void
  nextLecture?:LessonView['nextLecture']
}

const labels:Record<ReviewItem['kind'],Pair>={
  oral:['Explain aloud','核心口述'],
  new:['Cards to learn','未掌握卡片'], mistake:['Quiz corrections','错题重练'],
  known:['Recall checks','已掌握抽查'], recall:['Foundations','补遗抽查'], case:['Troubleshooting','跨讲排障'],
}

function Progress({study}:{study:Study}) {
  const {core,videos,quizzes,coding,workshops}=overview(study)
  const rows=[
    {title:['Core mastered','核心掌握'] as Pair,done:core.done,size:core.total},
    {title:['Videos watched','视频观看'] as Pair,done:videos,size:core.total},
    {title:['Quizzes passed','深入学习 · 自测通过'] as Pair,done:quizzes,size:core.total},
    {title:['Coding practice','编程实践'] as Pair,done:coding,size:core.total},
    ...workshops,
  ]
  return <div className="daily-overview">
    {rows.map(({title,done,size})=><div key={title[0]}>
      <div className="row"><span>{compact(title,study.language)}</span><b>{done} / {size}</b></div>
      <div className="bar"><i style={{width:100*done/size+'%'}}/></div>
    </div>)}
  </div>
}

function Scenario({diagnostic:d,language,finish}:{
  diagnostic:Diagnostic;language:Language;finish?:(ok:boolean)=>void
}) {
  const [open,reveal]=useState(false)
  const en=language==='en'
  return <>
    <div className="eyebrow">{d.lessons.map(n=>'L'+n).join(' × ')}</div>
    <h3>{compact(d.title,language)}</h3>
    <Parallel text={d.problem} language={language}/>
    <p className="daily-hint">{en?'Name a hypothesis, a control and the result that would rule it out.':'先说出一个假设、一组对照，以及什么结果能推翻你的假设。'}</p>
    {open ? <>
      <div className="daily-feedback">
        <strong>{en?'Reference approach':'参考思路'}</strong>
        <Parallel text={d.check} language={language}/>
        <strong>{en?'Follow-up':'继续追问'}</strong>
        <Parallel text={d.followUp} language={language}/>
      </div>
      {finish && <div className="daily-actions">
        <button className="secondary" onClick={()=>finish(false)}>{en?'Need practice':'还需练习'}</button>
        <button className="primary" onClick={()=>finish(true)}>{en?'I can explain it':'可以独立解释'}</button>
      </div>}
    </> : <button className="primary" onClick={()=>reveal(true)}>{en?'Compare approaches':'展开参考思路'}</button>}
  </>
}

function originTitle(lesson:number,index:number,workshop:WorkshopKey|undefined,language:Language,card=false) {
  const en=language==='en'
  const title=workshop ? workshopFor(lesson)!.title : lessons.find(l=>l.id===lesson)!.title
  const basic=workshop?basicStep(workshop,index):-1
  const track=!workshop || workshop==='foundations'?'':basic>=0?(en?'Basic':'基础'):
    workshop==='torch'?(en?'Optional':'选学'):(en?'Optional engineering':'工程选学')
  return [`L${lesson}`,compact(title,language),track,
    (card?(en?'Card ':'卡片 '):(en?'Question ':'题目 '))+((basic>=0?basic:index)+1)].filter(Boolean).join(' · ')
}

function Practice({item,study,save,blocked,finish}:Pick<Props,'study'|'save'> & {
  item:ReviewItem;blocked:boolean;finish:(ok:boolean,corrected?:boolean)=>void
}) {
  const [open,reveal]=useState(false)
  const [choice,choose]=useState<number>()
  const [retried,setRetried]=useState(false)
  const {language}=study, en=language==='en'
  if(item.kind==='case') return <Scenario diagnostic={item.diagnostic} language={language} finish={finish}/>
  if(item.kind==='oral') return <>
    <div className="daily-origin">L{item.lesson} · {en?'Section':'小节'} {item.check.section}</div>
    <Parallel text={item.check.question} language={language}/>
    {open ? <>
      <div className="daily-feedback"><Parallel text={item.check.answer} language={language}/></div>
      <div className="daily-actions">
        <button className="secondary" onClick={()=>finish(false)}>{en?'Need practice':'还需练习'}</button>
        <button className="primary" onClick={()=>finish(true)}>{en?'I can explain it':'可以独立解释'}</button>
      </div>
    </> : <button className="primary" onClick={()=>reveal(true)}>{en?'Check my explanation':'核对口述'}</button>}
  </>
  const {lesson,index,kind,workshop}=item
  const cards=workshop ? foundationCards : chapterFor(lesson)!.cards
  const heading=<div className="daily-origin">{originTitle(lesson,index,workshop,language,kind!=='mistake')}</div>
  function grade(ok:boolean) {
    if(item.kind==='case'||item.kind==='oral') return
    const next=recordReview(study,item,ok)
    if(next!==study) save(next)
    finish(ok)
  }
  if(kind!=='mistake') return <>
    {heading}
    {kind==='recall' && <p className="daily-hint">{en?'Self-check for this round only. Your completed steps stay unchanged.':'仅本轮自评，保留专项完成进度。'}</p>}
    <Parallel text={cards[index].front} language={language}/>
    {open ? <>
      <div className="daily-feedback"><Parallel text={cards[index].back} language={language}/></div>
      <div className="daily-actions">
        <button className="secondary" disabled={blocked} onClick={()=>grade(false)}>{en?'Revisit':'再练一次'}</button>
        <button className="primary" disabled={blocked} onClick={()=>grade(true)}><Check/>{kind==='recall'?(en?'Recalled':'能复述'):(en?'Got it':'已掌握')}</button>
      </div>
    </> : <button className="primary" onClick={()=>reveal(true)}>{en?'Reveal answer':'查看答案'}</button>}
  </>
  const key=workshop??mainKey(lesson)!
  const question=workshop ? workshopChecks[workshop][index] : chapterFor(lesson)!.questions[index]
  const {choices}=quizOptions(key,index,question.options)
  const answered=choice!==undefined, correct=choice===question.correct
  return <>
    {heading}
    <Parallel text={question.ask} language={language}/>
    {workshop && <p className="daily-hint">{en?'This saves your answer. Verify the step in the workshop to complete it.':'改答会同步到专项，完成步骤仍需回到专项核对并确认。'}</p>}
    {!workshop && !study.entries[lesson].chapters?.[key]?.answers && <p className="daily-hint">
      {en?'This updates the previous single answer only.':'本次改答只更新旧版单题成绩。'}
    </p>}
    <div className="answers">{choices.map(({index:i,label,text})=>
      <button key={i} disabled={answered||blocked} aria-pressed={choice===i}
        className={answered && i===question.correct?'correct':choice===i?'wrong':''}
        onClick={()=>{choose(i);save(recordReview(study,item,i))}}><span>{label}</span>{text}</button>)}</div>
    {answered && <>
      <div className="daily-feedback" role="status">
        <strong>{correct?(en?'Correct':'回答正确'):(en?'Review the reasoning':'再看这一步')}</strong>
        <Parallel text={question.why} language={language}/>
      </div>
      <div className="daily-actions">
        {!correct && <button className="secondary" disabled={blocked} onClick={()=>{choose(undefined);setRetried(true)}}>{en?'Retry':'重答本题'}</button>}
        <button className="primary" onClick={()=>finish(correct,retried && correct)}>{en?'Continue':'继续'}<ArrowRight/></button>
      </div>
    </>}
  </>
}

export default function DailyReview({study,save,status,retry,close,revisit,nextLecture}:Props) {
  const language=study.language, en=language==='en'
  const t=(zh:string,english:string)=>en?english:zh
  const dialog=useRef<HTMLDialogElement>(null)
  const body=useRef<HTMLDivElement>(null)
  const [round,setRound]=useState(0)
  // Freeze the queue while grading changes the underlying pool.
  const [deck,setDeck]=useState(()=>dailyDeck(study,reviewDay(new Date())))
  const [results,setResults]=useState<boolean[]>([])
  const [corrected,setCorrected]=useState(0)
  const [retrying,setRetrying]=useState(false)
  const [screen,setScreen]=useState<'home'|'practice'|'cases'>('home')
  const [example,setExample]=useState(0)
  const item=deck[results.length]
  const missed=deck.filter((_,i)=>results[i]===false)
  const targets=item?[]:reviewTargets(deck,results)
  const blocked=status==='conflict'||status==='unverified'
  useLayoutEffect(()=>{
    const el=dialog.current!
    el.showModal()
    return ()=>el.close()
  },[])
  useLayoutEffect(()=>{
    body.current!.scrollTop=0
    body.current!.focus({preventScroll:true})
  },[screen,example,results.length])
  function again() {
    setDeck(dailyDeck(study,reviewDay(new Date())+round+1))
    setRound(round+1)
    setCorrected(0)
    setRetrying(false)
    setResults([])
    setScreen('home')
  }
  const title=screen==='cases'?t('跨讲排障','Troubleshooting'):t('每日复习','Daily review')
  return <dialog ref={dialog} className="daily" aria-labelledby="daily-title" onCancel={e=>{e.preventDefault();close()}}>
    <div className="row daily-head">
      <h2 id="daily-title"><Layers size={20}/>{title}</h2>
      <button className="icon" aria-label={t('关闭复习','Close review')} onClick={close}><X/></button>
    </div>
    <div className="daily-body" ref={body} tabIndex={-1}>
      {screen==='home' && <>
        <Progress study={study}/>
        <div className="daily-plan">
          <div className="row"><h3>{t('本轮练习','This round')}</h3><span>{deck.length} {t('项','items')} · {t('约 10 分钟','~10 min')}</span></div>
          {deck.length ? <>
            <div className="daily-mix">{Object.entries(labels).map(([kind,label])=>
              ((kind!=='recall' && kind!=='oral') || deck.some(x=>x.kind===kind)) &&
              <div key={kind}><b>{deck.filter(x=>x.kind===kind).length}</b>{compact(label,language)}</div>)}</div>
            <p className="daily-hint">{t('按已读内容和练习记录抽取。卡片标记和错题改答同步到原处。口述、补遗卡和排障题仅本轮自评。','Based on reading marks and practice. Card ratings and quiz corrections sync to their source. Oral prompts, Foundations cards and cases are self-checked for this round only.')}</p>
            <button className="primary" disabled={blocked} onClick={()=>setScreen('practice')}>{t('开始复习','Start review')}<ArrowRight/></button>
          </> : <p className="daily-hint">{t('还没有可抽取的记录。先标记已读小节或勾选「阅读核心概念」，或先练一张复习卡。下方的排障题可自由选做。','No core material or workshop items to draw yet. Mark a section or lecture as read, or rate a recall card. You can also explore the cases below.')}</p>}
        </div>
        <button className="daily-browse" onClick={()=>setScreen('cases')}>{t('跨讲排障','Troubleshooting')} · {diagnostics.length} {t('题','cases')}<ChevronRight size={16}/></button>
        <p className="daily-hint">{t('想接受追问？打开「AI 助教 → 快捷提问 → 阶段考核」。','For follow-up questions, open AI tutor → Quick prompts → Stage assessments.')}</p>
      </>}
      {screen==='cases' && <>
        <div className="row daily-pages">
          <button className="secondary" onClick={()=>setScreen('home')}>{t('返回','Back')}</button>
          <button className="icon" aria-label={t('上一题','Previous case')} disabled={!example} onClick={()=>setExample(example-1)}><ChevronLeft/></button>
          {example+1} / {diagnostics.length}
          <button className="icon" aria-label={t('下一题','Next case')} disabled={example===diagnostics.length-1} onClick={()=>setExample(example+1)}><ChevronRight/></button>
        </div>
        <Scenario key={example} diagnostic={diagnostics[example]} language={language}/>
      </>}
      {screen==='practice' && (item ? <>
        <div className="row daily-pages" aria-live="polite">
          <span>{compact(labels[item.kind],language)}</span>{results.length+1} / {deck.length}
        </div>
        <Practice key={results.length} study={study} save={save} item={item} blocked={blocked} finish={(ok,changed)=>{
          if(changed) setCorrected(n=>n+1)
          setResults([...results,ok && !changed])
        }}/>
      </> : <>
        <div className="eyebrow">{results.length} / {deck.length}</div>
        <h3>{t('本轮完成','Round complete')}</h3>
        {retrying && <b>{t('薄弱项重练结果','Retry results')}</b>}
        <p>{t('首次通过','First try')} {results.filter(Boolean).length} · {t('改答通过','Corrected')} {corrected} · {t('仍需练习','To revisit')} {missed.length-corrected}</p>
        {!!corrected && <p className="daily-hint">{t('改答通过的题也会再练一次，看看能否独立答对。','Retries include corrected answers for another independent attempt.')}</p>}
        {!!missed.length && <button className="secondary" disabled={blocked} onClick={()=>{
          setRetrying(true)
          setCorrected(0)
          setDeck(missed.map(item=>item.kind==='known'?{...item,kind:'new'}:item))
          setResults([])
        }}>
          <RotateCcw/>{t('只重练薄弱项','Retry missed items')}</button>}
        {!!targets.length && <div className="daily-return">
          <strong>{t('回看相关小节或核对专项步骤','Revisit a section or verify a workshop step')}</strong>
          {targets.map(target=>{
            const label=target.workshop?originTitle(target.lesson,target.index,target.workshop,language,target.card):
              target.section==='assignment'?'L6 · CIFAR-10 · '+t('混淆矩阵','Confusion matrix'):
              `L${target.lesson} · `+(en?'Section '+target.section:'第 '+target.section+' 节')+
              (target.detail?' · '+compact(levels[target.detail],language):'')
            return <button key={label} className="study-link" disabled={blocked}
              onClick={()=>{close();revisit(target)}}>{label}<ArrowRight size={14}/></button>
          })}
        </div>}
        <Progress study={study}/>
        <div className="daily-actions">
          <button className="secondary" onClick={again}><RotateCcw/>{t('再来一轮','New round')}</button>
          {nextLecture && !nextLecture.optional && <button className="secondary" disabled={blocked}
            onClick={()=>{close();nextLecture.open()}}>{t('下一讲','Next lecture')} · L{nextLecture.id}<ArrowRight/></button>}
          <button className="primary" onClick={close}>{t('返回课程','Back to course')}</button>
        </div>
      </>)}
    </div>
    <div className="daily-status" role="status">
      {blocked ? t('保存受阻。请关闭复习，按页面提示核对记录。','Save blocked. Close review and check the journal warning.')
        :status==='failed'?<>{t('本地保存失败','Save failed')} <button onClick={retry}>{t('重试','Retry')}</button></>
        :status==='saving'?t('正在保存…','Saving…'):t('进度已同步到本地','Progress saved locally')}
    </div>
  </dialog>
}
