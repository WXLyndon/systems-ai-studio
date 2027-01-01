import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronDown, Lightbulb, List, NotebookPen } from 'lucide-react'
import type { GuidedSection, LecturePath } from '../content/cs231n/chapter'
import type { Pair } from '../content/cs231n/lessons'
import { variations, type Variation } from '../content/cs231n/transfer'
import type { LessonView } from './Reader'
import { SectionMark, sectionExcerpt, Title, useCellReading } from './Chapter'
import { CoreCheck } from './CoreCheck'
import { levels } from './chapters'
import { compact, Formula, Parallel } from './lessonUI'
import { useDynamicExample, useMaterial, useStudyItem } from './StudyItem'
import './lectureGuide.css'

type Language = LessonView['language']
type Blocks = GuidedSection['blocks']
const number = (n:number)=>String(n).padStart(2,'0')

function Reading({blocks,language,after}:{blocks:Blocks;language:Language;after?:(index:number)=>ReactNode}) {
  return blocks.map(({text,math,mathFirst},i)=><div className="l4-block" key={i}>
    {mathFirst && math && <Formula expression={math}/>}
    <Parallel text={text} language={language}/>
    {!mathFirst && math && <Formula expression={math}/>}
    {after?.(i)}
  </div>)
}

// Only mounted explanations contribute to the current tutor context.
export function More({blocks,language}:{blocks:Blocks;language:Language}) {
  const id=useDynamicExample(blocks.flatMap(b=>[...b.text,b.math]).filter(Boolean).join('\n'))
  return <div data-example={id}><Reading blocks={blocks} language={language}/></div>
}

export function Disclosure({label,children,kind='',reveal}:{label:ReactNode;children:ReactNode;kind?:string;reveal?:()=>void}) {
  const [open,setOpen]=useState(false)
  const id=useId()
  const content=useDynamicExample(undefined,String(open))
  const toggle=useRef<HTMLButtonElement>(null)
  useLayoutEffect(()=>{
    if(!reveal) return
    setOpen(true)
    reveal()
    requestAnimationFrame(()=>{
      toggle.current?.focus({preventScroll:true})
      toggle.current?.scrollIntoView({block:'start'})
    })
  },[reveal])
  return <div className={'path-fold '+kind}>
    <button ref={toggle} aria-expanded={open} aria-controls={id} onClick={()=>setOpen(!open)}>
      <span>{label}</span><ChevronDown size={16}/>
    </button>
    <div id={id} data-example={content} hidden={!open}>{open && children}</div>
  </div>
}

function QuestionText({text,language}:{text:Pair;language:Language}) {
  return <span className={'pair '+language}>
    {language!=='zh' && <span lang="en">{text[0]}</span>}
    {language!=='en' && <span lang="zh-CN">{text[1]}</span>}
  </span>
}

function Feedback({children}:{children:ReactNode}) {
  const id=useDynamicExample(undefined)
  return <div className="path-feedback" data-example={id}>{children}</div>
}

function Summary({path,language,notes,capture}:{
  path:LecturePath;language:Language;notes:Pair[];capture:LessonView['capture']
}) {
  const en=language==='en'
  const id=useDynamicExample(notes.flat().join('\n'))
  return <div className="path-feedback" data-example={id}>
    {path.summary.map(({term,text},i)=><div key={i}>
      <strong>{compact(term,language)}</strong>
      <Parallel text={text} language={language}/>
    </div>)}
    <button className="excerpt" onClick={()=>capture(notes.map(p=>en||language==='zh'?compact(p,language):p.join('\n')).join('\n\n'))}>
      <NotebookPen size={14}/>{en?'Save lecture summary':'摘录本讲总结'}
    </button>
  </div>
}

function TryVariation({task,language,jump}:{task:Variation;language:Language;jump:(index:number)=>void}) {
  const en=language==='en'
  const [choice,pick]=useState<number>()
  const feedback=useDynamicExample(undefined,String(choice))
  useMaterial([...task.question,...task.choices.map((pair,i)=>'ABC'[i]+'. '+compact(pair,language))].join('\n'),'check')
  return <div className="variation">
    <Parallel text={task.question} language={language}/>
    <div className="answers">{task.choices.map((pair,i)=>
      <button key={i} aria-pressed={choice===i} className={choice!==i?'':i===task.correct?'correct':'wrong'}
        onClick={()=>pick(i)}><span>{'ABC'[i]}</span>{compact(pair,language)}</button>)}</div>
    {choice!==undefined && <div role="status" className="path-feedback" data-example={feedback}>
      <strong>{choice===task.correct?(en?'Correct':'回答正确'):(en?'Try again':'再想想')}</strong>
      <Parallel text={task.feedback[choice]} language={language}/>
      <button className="excerpt" onClick={()=>jump(task.section-1)}>
        <ArrowLeft size={14}/>{en?'Revisit section '+task.section:'回看第 '+number(task.section)+' 节'}
      </button>
    </div>}
  </div>
}

function Recap({path,view,jump,application}:{path:LecturePath;view:LessonView;jump:(index:number)=>void;application?:ReactNode}) {
  const {language,capture}=view
  const en=language==='en'
  const title:Pair=['Explain it without notes','合上笔记，讲给自己听']
  const variation=variations[view.lesson.id]
  const notes=path.summary.map(({term,text}):Pair=>[term[0]+' · '+text[0],term[1]+' · '+text[1]])
  useStudyItem('recap',0,title,[...path.checks.flatMap(c=>c.question),...path.recall,...path.next])
  return <section className="l4-section path-recap">
    <Title text={title} language={language}/>
    <p className="guide">{en?'Answer aloud, then open each question to compare. This practice does not change your quiz score.':
      '先口述，再点题目核对思路。这里可以反复练习，不改章节自测成绩。'}</p>
    {path.checks.map(({question,answer,section},i)=>
      <Disclosure kind="path-check" key={i} label={<><b>{number(i+1)}</b>
        <QuestionText text={question} language={language}/></>}>
        <Feedback>
          <Parallel text={answer} language={language}/>
          <button className="excerpt" onClick={()=>jump(section-1)}>
            <ArrowLeft size={14}/>{en?'Revisit section ':'回看第 '}{number(section)}{en?'':' 节'}
          </button>
        </Feedback>
      </Disclosure>)}
    {application??(variation && <Disclosure kind="path-variation" label={<>
      <b>{en?'Try one':'换个情境'}</b>{compact(variation.topic,language)}
    </>}>
      <TryVariation task={variation} language={language} jump={jump}/>
    </Disclosure>)}
    <div className="takeaway">
      <h3><Lightbulb size={16}/>{en?'One-minute recall':'一分钟复述'}</h3>
      <Parallel text={path.recall} language={language}/>
    </div>
    <Disclosure label={en?'Check the lecture summary':'展开本讲总结核对'} kind="path-summary">
      <Summary path={path} language={language} notes={notes} capture={capture}/>
    </Disclosure>
    <Parallel text={path.next} language={language}/>
    <CoreCheck view={view}/>
  </section>
}

type Props = {
  view:LessonView
  sections:GuidedSection[]
  path:LecturePath
  application?:ReactNode
  illustration?:(index:number)=>ReactNode
  detailIllustration?:(index:number)=>ReactNode
  afterBlock?:(index:number,block:number)=>ReactNode
  extra?:(index:number)=>ReactNode
}

export function LectureGuide({view,sections,path,illustration,detailIllustration,afterBlock,extra,application}:Props) {
  const {language,progress,patchProgress,capture}=view
  const en=language==='en'
  const index=progress.section??0
  const section=sections[index]
  const reading=useCellReading(sections,index,language,patchProgress)
  const {optional,detail,comparison,reflection}=section
  // Keep the original section indices for bookmarks even when a core path skips extras.
  const core=sections.flatMap((s,i)=>s.optional?[]:[i])
  const position=core.indexOf(index)
  const lastCore=core[core.length-1]
  const next=optional?sections.findIndex((s,i)=>i>index && s.optional):core[position+1]
  const recap=!!view.position?.recap
  const marked=view.position?.sections??[]
  const [menu,setMenu]=useState(false)
  // The checklist can change the reading position without going through jump().
  useLayoutEffect(()=>setMenu(false),[index,recap])
  const menuId=useId()
  const top=useRef<HTMLDivElement>(null)
  const moving=useRef(false)
  function jump(i:number,review=false) {
    moving.current=true
    setMenu(false)
    if(i!==index || review!==recap) patchProgress(i===index?{}:{section:i},{recap:review})
  }
  // The recap can be opened from any section. Only explicit jumps move the bookmark.
  const finish=()=>jump(index,true)
  useLayoutEffect(()=>{
    if(!moving.current) return
    moving.current=false
    top.current?.focus({preventScroll:true})
    top.current?.scrollIntoView({block:'start'})
  },[index,recap,menu])
  const recapName=en?'Check & recap':'理解检查与复述'
  return <div className="lecture-path">
    <div className="path-top" ref={top} tabIndex={-1}>
      <div className="row path-tools">
        <strong className={recap?'':optional?.level}>
          {recap?recapName:optional?compact(levels[optional.level],language):
            (en?'Core ':'核心必学 ')+number(position+1)+' / '+number(core.length)}
          {!recap && (optional || position!==index) && (en?' · Section ':' · 第 ')+number(index+1)+(en?'':' 节')}
        </strong>
        <button aria-expanded={menu} aria-controls={menuId} onClick={()=>setMenu(!menu)}>
          <List size={16}/>{en?'Outline & extras':'本讲目录与选学'}<ChevronDown size={14}/>
        </button>
      </div>
      <nav hidden={!menu} id={menuId} aria-label={en?'Lecture outline':'本讲目录'}>
        <div className="l4-index">
          {core.map(i=><button key={i} aria-current={!recap && i===index?'step':undefined} onClick={()=>jump(i)}>
            <span>{number(i+1)}</span>{compact(sections[i].label,language)}{marked.includes(i) && <Check size={13} aria-label={en?'Read':'已读'}/>}
          </button>)}
          <button aria-current={recap?'step':undefined} onClick={finish}>{recapName}</button>
        </div>
        {sections.map(({label,optional:opt},i)=>opt && <button className="path-option" key={i}
          aria-current={!recap && i===index?'step':undefined} onClick={()=>jump(i)}>
          <b className={opt.level}>{compact(levels[opt.level],language)}</b>
          <strong>{marked.includes(i)?'✓ ':''}{number(i+1)} · {compact(label,language)}</strong>
          <span>{compact(opt.title,language)}</span>
        </button>)}
      </nav>
    </div>
    {recap?<Recap path={path} view={view} jump={jump} application={application}/>:<>
      {index===0 && <section className="path-goal">
        <div className="row">
          <strong>{en?'After the lecture':'课后巩固'} · {path.duration??'30–45'} {en?'min':'分钟'}</strong>
          <small>{en?'Extras are optional':'选学内容可跳过'}</small>
        </div>
        <Parallel text={path.goal} language={language}/>
        <div className="path-flow">{path.flow.map((term,i)=><span key={i}>
          {i>0 && <ArrowRight size={15}/>}{compact(term,language)}
        </span>)}</div>
      </section>}
      <section key={index} className="l4-section">
        <Title text={section.heading} language={language} ref={reading.heading}/>
        <Parallel text={section.intro} language={language}/>
        {comparison && <dl className="path-compare">
          {comparison.map(({label,text})=><div key={label[0]}>
            <dt>{compact(label,language)}</dt>
            <dd><Parallel text={text} language={language}/></dd>
          </div>)}
        </dl>}
        {illustration?.(index)}
        <Reading blocks={section.blocks} language={language} after={i=><>{reading.link(i)}{afterBlock?.(index,i)}</>}/>
        <div className="takeaway">
          <div className="row">
            <h3><Lightbulb size={16}/>{en?'Takeaway':'本节要点'}</h3>
            <button className="excerpt" onClick={()=>capture(sectionExcerpt(section,language))}>
              <NotebookPen size={14}/>{en?'Save summary':'摘录本节要点'}
            </button>
          </div>
          <Parallel text={section.tip} language={language}/>
          <SectionMark index={index} marked={marked} patchProgress={patchProgress} en={en}/>
          {reading.back}
        </div>
        {reflection && <Disclosure kind="path-reflection" label={<>
          <b>{en?'Try it · Optional':'想一想 · 选做'}</b>
          <QuestionText text={reflection.question} language={language}/>
        </>}>
          <Feedback><Parallel text={reflection.answer} language={language}/></Feedback>
        </Disclosure>}
        {detail && <Disclosure reveal={view.revealDetail} label={<><b className={detail.level}>{compact(levels[detail.level],language)}</b>{compact(detail.title,language)}</>}>
          {detailIllustration?.(index)}
          <More blocks={detail.blocks} language={language}/>
        </Disclosure>}
        {extra?.(index)}
      </section>
    </>}
    <div className="row section-pages">
      {recap?<button className="secondary" onClick={()=>jump(index)}><ArrowLeft/>{en?'Back to lesson':'返回正文'}</button>:
        optional?<button className="secondary" onClick={finish}><ArrowLeft/>{en?'Core recap':'回到主线复述'}</button>:
        position>0 && <button className="secondary" onClick={()=>jump(core[position-1])}><ArrowLeft/>{en?'Previous':'上一节'}</button>}
      {!recap && (index===lastCore?
        <button className="primary" onClick={finish}>{recapName}<ArrowRight/></button>:
        next>=0 && <button className="primary" onClick={()=>jump(next)}>
          {optional?(en?'Optional':'选学'):(en?'Next':'下一节')} · {compact(sections[next].label,language)}<ArrowRight/>
        </button>)}
      {(recap || (optional && next<0)) && <button className="secondary" onClick={()=>jump(0)}>{en?'Lecture overview':'本讲概览'}</button>}
    </div>
  </div>
}
