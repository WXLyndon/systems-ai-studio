import { useContext, useId, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react'
import { ArrowLeft, ArrowRight, Check, Code2, Copy, Download, Lightbulb, NotebookPen } from 'lucide-react'
import type { Pair } from '../content/cs231n/lessons'
import type { GuidedSection } from '../content/cs231n/chapter'
import type { LessonView } from './Reader'
import type { Language } from './journal'
import { compact, Formula, Parallel } from './lessonUI'
import { ClearSelectionContext, useClearSelectionOnUnmount, useMaterial } from './StudyItem'
import { download } from './Notes'
import './l4/lecture.css'

export function Hint({label,children}:{label:string;children:ReactNode}) {
  const id=useId()
  const clear=useContext(ClearSelectionContext)
  const [open,setOpen]=useState(false)
  return <details onToggle={e=>{
    setOpen(e.currentTarget.open)
    if(!e.currentTarget.open) clear(id)
  }}>
    <summary>{label}</summary>
    <div data-example={id}>{open && children}</div>
  </details>
}

type Cell = {title:string; source:string; notes:string}
type Notebook = {file:string; script:string; python:string; cells:Cell[]}

export function makeNotebook(file:string, script:string, python:string, notes:(i:number)=>string):Notebook {
  const cells = python.trim().split(/^# %% /m).slice(1).map((part,i)=>{
    const [title,...lines] = part.split('\n')
    return {title,source:lines.join('\n').trim(),notes:notes(i)}
  })
  return {file,script,python,cells}
}

function codeParts(source:string) {
  return source.split(/(?=^# (?:Automatic checks|Notebook helpers|Lesson) · )/m).map(part=>({
    source:part.replace(/\n$/,''),
    hidden:part.startsWith('# Automatic checks · ') || part.startsWith('# Notebook helpers · '),
  }))
}

function notebook({cells,file}:Notebook) {
  const content = cells.flatMap(({title,source,notes},i)=>[
    {cell_type:'markdown',metadata:{},source:`## ${i+1}. ${title}\n\n${notes}`},
    ...codeParts(source).map(({source,hidden})=>({
      cell_type:'code',metadata:hidden?{jupyter:{source_hidden:true},cellView:'form'}:{},
      // Colab uses a form title. Keep the Python code and the visible TODO cells intact.
      execution_count:null,outputs:[],source:hidden?source.replace(/^# /,'#@title '):source,
    })),
  ])
  const doc = {nbformat:4,nbformat_minor:4,metadata:{kernelspec:{display_name:'Python 3',language:'python',name:'python3'}},cells:content}
  download(file,JSON.stringify(doc,null,2))
}

export function NotebookButton({en,book,label}: {en:boolean; book:Notebook; label?:string}) {
  return <button className="secondary" onClick={()=>notebook(book)}><Download/>{label??(en?'Download notebook':'下载完整 Notebook')}</button>
}

export function CodeCell({id,en,book,exercise=false}: {id:number; en:boolean; book:Notebook; exercise?:boolean}) {
  const [copied,setCopied] = useState<'ok'|'manual'>()
  const {cells} = book
  const {source,title} = cells[id]
  const preview=exercise?codeParts(source).filter(p=>!p.hidden).map(p=>p.source).join('\n').trim():source
  const displayed=copied==='manual'?source:preview
  useClearSelectionOnUnmount()
  useMaterial(`Example ${id+1} · ${title}\n${displayed}`,exercise?'exercise':'code')
  async function copy() {
    try { await navigator.clipboard.writeText(source); setCopied('ok') }
    catch { setCopied('manual') }
  }
  return <div className="code-cell">
    <div className="row"><span><Code2 size={16}/> {id+1}/{cells.length} · {title}</span>
      <button onClick={copy}>{copied==='ok'?<Check size={14}/>:<Copy size={14}/>}{copied==='ok'?(en?'Copied':'已复制'):(en?'Copy':'复制')}</button>
    </div>
    {copied==='manual' && <p role="alert">{en?'Select the code below to copy it manually.':'请选中下方代码手动复制。'}</p>}
    {displayed!==source && <p className="guide">{en?'Copy and download include the automatic checks. Run them in order.':'复制和下载均包含自动检查，请按顺序运行。'}</p>}
    <pre tabIndex={0}><code>{displayed.split('\n').map((line,i)=><span key={i} className={line.trimStart().startsWith('#')?'comment':''}>{line}{'\n'}</span>)}</code></pre>
  </div>
}

export function CodeDownloads({book,en,id}: {book:Notebook; en:boolean; id?:number}) {
  return <>
    <div className="code-controls">
      <NotebookButton book={book} en={en}/>
      <button className="secondary" onClick={()=>download(book.script,book.python)}><Download/>{en?'Full Python file':'完整 Python 文件'}</button>
    </div>
    {id!==undefined && id>0 && <p className="guide">{en?'Run cells 1 through '+(id+1)+' in the same session.':'请在同一个会话中从第 1 个单元格运行到第 '+(id+1)+' 个。'}</p>}
  </>
}

export function Title({text,language,ref}: {text:Pair;language:Language;ref?:Ref<HTMLHeadingElement>}) {
  return <h2 ref={ref} tabIndex={ref?-1:undefined}>
    {language==='zh'||language==='en'?compact(text,language):<>{text[0]}<span>{text[1]}</span></>}
  </h2>
}

const twoDigits = (n:number) => String(n).padStart(2,'0')

export function sectionExcerpt(section:GuidedSection,language:Language) {
  // A standalone takeaway can be saved without the introductory prompt.
  const pairs=section.reflection?[section.label,section.tip]:[section.heading,section.intro,section.tip]
  return pairs.map(pair=>
    language==='en'||language==='zh'?compact(pair,language):pair.join('\n')).join('\n\n')
}

// Spread items across the fewest rows that fit, then balance their widths.
export function navigationColumns(count:number,wide:number,compact:number) {
  const columns=(limit:number)=>Math.ceil(count/Math.ceil(count/limit))
  return {'--nav-columns':columns(wide),'--compact-columns':columns(compact)} as CSSProperties
}

export function SectionMark({index,marked,patchProgress,en}:{
  index:number;marked:number[];patchProgress:LessonView['patchProgress'];en:boolean
}) {
  const done=marked.includes(index)
  return <button className="study-link section-mark" aria-pressed={done}
    onClick={()=>patchProgress({section:index},{sections:done?marked.filter(i=>i!==index):[...marked,index]})}>
    <Check size={14}/>{done?(en?'Section read · Undo':'本节已读 · 撤销'):(en?'Mark section read':'标记本节已读')}
  </button>
}

// Share focus and return targets between the full chapter and guided outlines.
export function useCellReading(sections:GuidedSection[],index:number,language:Language,patchProgress:LessonView['patchProgress']) {
  const en=language==='en'
  const codeIndex=sections.findIndex(s=>s.codeCells)
  const cell=sections[codeIndex]?.blocks.findIndex(b=>b.reading===index+1)??-1
  type Target='heading'|number
  const pending=useRef<Target|undefined>(undefined)
  function select(section:number,target:Target) {
    pending.current=target
    patchProgress({section})
  }
  function focus(target:Target) {
    return (el:HTMLElement|null)=>{
      if(!el || pending.current!==target) return
      pending.current=undefined
      el.focus({preventScroll:true})
      el.scrollIntoView({block:target==='heading'?'start':'center'})
    }
  }
  function link(i:number) {
    const reading=sections[index].blocks[i].reading
    return reading!==undefined && <button className="cell-reading" onClick={()=>select(reading-1,'heading')} ref={focus(i)}>
      {en?`Cell ${i+1} · Read section ${twoDigits(reading)}`:`第 ${i+1} 格 · 先读第 ${twoDigits(reading)} 节`} · {compact(sections[reading-1].label,language)}
      <ArrowRight size={14}/>
    </button>
  }
  const back=cell>=0 && <button className="cell-reading" onClick={()=>select(codeIndex,cell)}>
    <ArrowLeft size={14}/>
    {sections[codeIndex].optional && (en?'Optional · ':'选学 · ')}
    {en?`See section ${twoDigits(codeIndex+1)}, cell ${cell+1}`:`查看第 ${twoDigits(codeIndex+1)} 节第 ${cell+1} 格`}
  </button>
  return {link,back,heading:cell>=0?focus('heading'):undefined}
}

export function Guide({language, patchProgress, progress, position, capture, sections, illustration, afterBlock, extra}: LessonView & {
  sections: GuidedSection[]
  illustration?: (index:number) => React.ReactNode
  afterBlock?: (section:number, block:number) => React.ReactNode
  extra?: (index:number) => React.ReactNode
}) {
  const idx = progress.section ?? 0
  const section = sections[idx]
  const marked=position?.sections??[]
  const en = language==='en'
  const nav = useRef<HTMLElement>(null)
  const reading=useCellReading(sections,idx,language,patchProgress)
  function select(i:number) {
    patchProgress({section:i})
    nav.current?.scrollIntoView({block:'start'})
  }
  function excerpt() {
    capture(sectionExcerpt(section,language))
  }
  return <>
    <nav ref={nav} className="l4-index" style={navigationColumns(sections.length,6,5)} aria-label={en?'Chapter sections':'本讲小节'}>
      {sections.map((s,i)=><button key={i} aria-current={idx===i?'step':undefined} onClick={()=>select(i)}>
        <span>{twoDigits(i+1)}</span>{compact(s.label,language)}{marked.includes(i) && <Check size={13} aria-label={en?'Read':'已读'}/>}
      </button>)}
    </nav>
    <section className="l4-section" key={idx}>
      <div className="row">
        <span className="eyebrow">SECTION {twoDigits(idx+1)} / {twoDigits(sections.length)}</span>
        <button className="excerpt" onClick={excerpt}><NotebookPen size={15}/>{en?'Save summary':'摘录本节要点'}</button>
      </div>
      <Title text={section.heading} language={language} ref={reading.heading}/>
      <Parallel text={section.intro} language={language}/>
      {illustration?.(idx)}
      {section.blocks.map(({text,math},i)=><div className="l4-block" key={i}>
        {math && <Formula expression={math}/>}
        <Parallel text={text} language={language}/>
        {reading.link(i)}
        {afterBlock?.(idx,i)}
      </div>)}
      <div className="takeaway"><h3><Lightbulb size={16}/>{en?'Check your understanding':'停下来想一想'}</h3>
        <Parallel text={section.tip} language={language}/>
        <SectionMark index={idx} marked={marked} patchProgress={patchProgress} en={en}/>
        {reading.back}
      </div>
      {extra?.(idx)}
    </section>
    <div className="row section-pages">
      {idx>0 && <button className="secondary" onClick={()=>select(idx-1)}><ArrowLeft/>{en?'Previous':'上一节'}</button>}
      {idx<sections.length-1 && <button className="primary" onClick={()=>select(idx+1)}>{en?'Next':'下一节'} · {compact(sections[idx+1].label,language)}<ArrowRight/></button>}
    </div>
  </>
}
