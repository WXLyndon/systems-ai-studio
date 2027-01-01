import { useState, type ComponentType } from 'react'
import { BookOpen, Code2, RotateCcw } from 'lucide-react'
import type { Pair } from '../content/cs231n/lessons'
import { LectureGuide } from './LectureGuide'
import type { GuidedSection, LecturePath } from '../content/cs231n/chapter'
import type { LessonView } from './Reader'
import { CodeCell, CodeDownloads, Guide, makeNotebook, navigationColumns, Title } from './Chapter'
import { Review, Test } from './ChapterPractice'
import { useStudyItem } from './StudyItem'
import { compact, Parallel, Resource } from './lessonUI'
import './studyChapter.css'

export type Experiment = {
  inDetail?:boolean
  Detail?:ComponentType<{en:boolean}>
  name:Pair
  section:number
  prompt:Pair
  Figure:ComponentType<{en:boolean;inline?:boolean}>
}

export function chapterNotebook(sections:GuidedSection[],file:string,script:string,python:string) {
  const marked=sections.filter(s=>s.codeCells)
  if (marked.length!==1) throw new Error(file+' requires one code section')
  const codeSection=sections.indexOf(marked[0])
  const tasks=marked[0].blocks.map(block=>block.text)
  const book=makeNotebook(file,script,python,i=>tasks[i]?.join('\n\n'))
  if (book.cells.length!==tasks.length) throw new Error(file+' needs one task per code cell')
  return {sections,codeSection,tasks,book}
}

type Chapter = ReturnType<typeof chapterNotebook> & {
  labs:Experiment[]
  path?:LecturePath
  assignment:Pair
  link:[string,string]
  next:Pair
}

export function Slider({label,value,set,min,max,step=1}:{
  label:string;value:number;set:(n:number)=>void;min:number;max:number;step?:number
}) {
  return <label className="l4-slider">{label}
    <input type="range" aria-label={label} value={value} min={min} max={max} step={step}
      onChange={e=>set(e.currentTarget.valueAsNumber)}/>
    <b>{value}</b>
  </label>
}

export function Switch({choices,index,set}:{choices:string[];index:number;set:(i:number)=>void}) {
  return <div className="l4-switch">{choices.map((text,i)=>
    <button key={i} aria-pressed={i===index} onClick={()=>set(i)}>{text}</button>)}</div>
}

export function Bars({labels,values,unit='',max=Math.max(...values,1e-12),format=v=>String(Number(v.toPrecision(4)))}:{
  labels:string[];values:number[];unit?:string;max?:number;format?:(v:number)=>string
}) {
  return <div className="study-bars">{values.map((v,i)=><div key={i}>
    <span>{labels[i]}</span><i><b style={{width:v/max*100+'%'}}/></i>
    <code>{format(v)}{unit}</code>
  </div>)}</div>
}

function ExperimentBoard({lab,language,inline=false}:{lab:Experiment;language:LessonView['language'];inline?:boolean}) {
  const [version,reset]=useState(0)
  const {Figure,prompt,name}=lab
  const en=language==='en'
  return <section className="l4-board study-lab">
    <div className="row"><strong>{compact(name,language)}</strong>
      <button className="secondary" onClick={()=>reset(v=>v+1)}><RotateCcw size={14}/>{en?'Reset':'重置'}</button></div>
    <Parallel language={language} text={prompt}/>
    <Figure key={version} en={en} inline={inline}/>
  </section>
}

function Labs({labs,language,sections}:{labs:Experiment[];language:LessonView['language'];sections:GuidedSection[]}) {
  const [mode,setMode]=useState(0)
  const lab=labs[mode]
  useStudyItem('lab',mode,lab.name,lab.prompt)
  return <>
    <div className="lab-modes" style={navigationColumns(labs.length,6,3)}>{labs.map(({name,section,inDetail},i)=>{
      const badge=sections[section-1]?.optional || inDetail?(language==='en'?'Optional':'选学'):undefined
      return <button key={i} aria-pressed={mode===i} aria-description={badge} onClick={()=>setMode(i)}>
        {compact(name,language)}{badge && <small className="lab-extra" aria-hidden="true">{badge}</small>}
      </button>
    })}</div>
    <ExperimentBoard key={mode} lab={lab} language={language}/>
  </>
}

function Assignment({chapter,language}:{chapter:Chapter;language:LessonView['language']}) {
  const {assignment,tasks,book,link,next,sections,codeSection}=chapter
  const label=compact(sections[codeSection].label,language)
  const en=language==='en'
  useStudyItem('assignment',0,assignment,[...tasks.flat(),...next])
  return <>
    <Title text={assignment} language={language}/>
    <Parallel language={language} text={['Start with the independent CPU notebook. Run all cells in order in one Colab session. Compare your predictions with the checks below.',
      '先用本站独立练习。将 Notebook 上传到 Colab，在同一个 CPU 会话里依次运行全部代码格，把你的预测与下面的检查点对照。']}/>
    <CodeDownloads book={book} en={en}/>
    <div className="resources">
      <Resource href="https://colab.research.google.com/"><Code2/>{en?'Open Colab':'打开 Colab'}</Resource>
      <Resource href={link[0]}><BookOpen/>{link[1]}</Resource>
    </div>
    {tasks.map((text,i)=><section className="l4-board" key={i}>
      <h3>{book.cells[i].title}</h3><Parallel text={text} language={language}/>
    </section>)}
    <Parallel text={next} language={language}/>
    <p className="guide">{en?`See Concepts, section ${codeSection+1} (${label}) for the code. Mark this task complete after checking your results.`:`「核心概念」第 ${codeSection+1} 节「${label}」提供完整代码。核对结果后，手动标记本次练习完成。`}</p>
  </>
}

export function StudyChapter({chapter,...props}:LessonView & {chapter:Chapter}) {
  const {tab,language}=props
  const {sections,labs,book,codeSection,path}=chapter
  const en=language==='en'
  const visuals={
    illustration:(i:number)=>{
      const lab=labs.find(l=>l.section===i+1)
      return lab && !lab.inDetail && <ExperimentBoard lab={lab} language={language} inline/>
    },
    detailIllustration:(i:number)=>{
      const lab=labs.find(l=>l.section===i+1)
      if(lab?.Detail) return <div className="l4-board study-lab"><lab.Detail en={en}/></div>
      return lab?.inDetail && <ExperimentBoard lab={lab} language={language} inline/>
    },
    afterBlock:(i:number,j:number)=>i===codeSection && <CodeCell book={book} id={j} en={en}/>,
    extra:(i:number)=>i===codeSection && <CodeDownloads book={book} en={en}/>,
  }
  return <div className="l4 study-chapter">
    {tab==='concepts' && (path
      ? <LectureGuide view={props} path={path} sections={sections} {...visuals}/>
      : <Guide {...props} sections={sections} {...visuals}/>)}
    {tab==='visualizer' && <Labs labs={labs} language={language} sections={sections}/>}
    {tab==='assignment' && <Assignment chapter={chapter} language={language}/>}
    {tab==='quiz' && <Test {...props}/>}
    {tab==='review' && <Review {...props}/>}
  </div>
}
