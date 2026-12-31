import { useContext, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { notes, samplingChecks } from '../content/cs231n/electives'
import type { Lesson, Pair } from '../content/cs231n/lessons'
import type { Language } from './journal'
import { ClearSelectionContext, useDynamicExample, useMaterial } from './StudyItem'
import { compact, Formula, Parallel } from './lessonUI'
import { contrast, sequenceScore } from './electiveModel'

export function electiveExcerpt(lesson:Lesson,language:Language) {
  const lines=(pair:Pair)=>language==='en'||language==='zh'?[compact(pair,language)]:pair
  const formula=(math:string)=>'$$'+math+'$$'
  return [...lines(lesson.topic),...lines(lesson.lead),formula(lesson.formula),...lines(lesson.example),
    ...notes[lesson.id].flatMap(({title,text,math})=>[
      ...lines(title),...lines(text),...(math?[formula(math)]:[]),
    ])].join('\n\n')
}

export function ElectiveNotes({id,language}:{id:number;language:Language}) {
  const items=notes[id]
  useMaterial(items.flatMap(n=>[...n.title,n.math,...n.text]).filter(Boolean).join('\n'))
  return items.map(({title,text,math})=><section key={title[0]} className="worked">
    <h3>{compact(title,language)}</h3>
    <Parallel text={text} language={language}/>
    {math && <Formula expression={math}/>}
  </section>)
}

function Range({name,min,max,step,value,set}:{name:string;min:number;max:number;step:number;value:number;set:(v:number)=>void}) {
  return <label>{name} <b>{value}</b>
    <input aria-label={name} type="range" min={min} max={max} step={step} value={value}
      onChange={e=>set(e.target.valueAsNumber)}/>
  </label>
}

function format(v:number) {
  if(v===Infinity) return '∞'
  return Math.abs(v)>1e-12 && Math.abs(v)<.0001?v.toExponential(2):String(Number(v.toFixed(4)))
}

function Reading({name,value}:{name:string;value:number}) {
  return <div className="sim-row">
    <span>{name}</span>
    <div className="bar"><i style={{width:Math.abs(value)*100+'%',background:value<0?'#ff905f':'#52cebb'}}/></div>
    <b>{format(value)}</b>
  </div>
}

function Reset({en,reset}:{en:boolean;reset:()=>void}) {
  const label=en?'Reset':'重置'
  return <button className="icon" aria-label={label} title={label} onClick={reset}><RotateCcw/></button>
}

const prompt:Pair=[
  'One positive at angle θ competes with K negatives of equal similarity. Lower τ, then move θ past 60° with the negatives at 0.5. Which score wins? Try identical features and vary K.',
  '正样本与锚点夹角为 θ，K 个负样本共享同一个相似度。先降低 τ，再保持负样本相似度 0.5，把 θ 调到超过 60°。谁的得分更高？试试所有特征相同，再改变 K。',
]

function ContrastLab({language}:{language:Language}) {
  const en=language==='en'
  const [angle,setAngle]=useState(45)
  const [negative,setNegative]=useState(.5)
  const [count,setCount]=useState(2)
  const [tau,setTau]=useState(.5)
  const {positive,probability,loss}=contrast(angle,negative,count,tau)
  const reading=`sim = cos(θ) = ${format(positive)}, s− = ${negative}, K = ${count}, τ = ${tau}, P(+) = ${format(probability)}, InfoNCE = ${format(loss)}`
  const example=useDynamicExample(`${compact(prompt,language)} θ = ${angle}°. ${reading}`)
  return <section className="simulation">
    <div className="row"><strong>sim = cos(θ)</strong>
      <Reset en={en} reset={()=>{setAngle(45);setNegative(.5);setCount(2);setTau(.5)}}/></div>
    <Parallel language={language} text={prompt}/>
    <div data-example={example}>
      <Range name={en?'Angle in degrees':'夹角（度）'} min={0} max={180} step={5} value={angle} set={setAngle}/>
      <Range name={en?'Negative similarity':'负样本相似度'} min={-1} max={1} step={.1} value={negative} set={setNegative}/>
      <Range name={en?'Negatives K':'负样本数 K'} min={1} max={10} step={1} value={count} set={setCount}/>
      <Range name={en?'Temperature τ':'温度 τ'} min={.1} max={1} step={.1} value={tau} set={setTau}/>
      <button className="secondary" onClick={()=>{setAngle(0);setNegative(1)}}>{en?'Identical features':'模拟表征坍塌'}</button>
      <Reading name="sim +" value={positive}/>
      <Reading name="sim −" value={negative}/>
      <Reading name="P(+)" value={probability}/>
      <output>InfoNCE = {format(loss)}</output>
    </div>
  </section>
}

function GenerationLab({language}:{language:Language}) {
  const en=language==='en'
  const clearSelection=useContext(ClearSelectionContext)
  const [second,setSecond]=useState(.5)
  const [index,setIndex]=useState(0)
  const [open,reveal]=useState(false)
  const {probability,nll}=sequenceScore(second)
  const {question,answer}=samplingChecks[index]
  function select(i:number) {
    clearSelection()
    setIndex(i)
    reveal(false)
  }
  const score=`p = 0.8 × ${second} × 0.25 = ${format(probability)}, −ln p = ${format(nll)}`
  useMaterial([score,...question,...(open?answer:[])].join('\n'))
  return <section className="simulation">
    <div className="row"><strong>p = 0.8 × p₂ × 0.25</strong>
      <Reset en={en} reset={()=>{setSecond(.5);select(0)}}/></div>
    <Range name={en?'Second conditional probability':'第二步条件概率'} min={0} max={1} step={.01}
      value={second} set={value=>{clearSelection();setSecond(value)}}/>
    <Reading name="p" value={probability}/>
    <output>−ln p = {format(nll)}</output>
    <p className="guide">{en?'A zero factor makes the sequence impossible and its negative log-likelihood infinite.':
      '任一步概率为零，整条序列的概率就为零，负对数似然趋于正无穷。'}</p>
    <h3>{en?'Which components do you need for sampling?':'生成时还需要哪些模块？'}</h3>
    <div className="sampling-checks">{samplingChecks.map((_,i)=>
      <button className="secondary" key={i} aria-pressed={index===i} onClick={()=>select(i)}>{en?'Case ':'情境 '}{i+1}</button>)}</div>
    <Parallel language={language} text={question}/>
    <button className="secondary reveal" aria-expanded={open} onClick={()=>open?select(index):reveal(true)}>
      {open?(en?'Hide':'收起'):(en?'Check explanation':'核对思路')}</button>
    {open && <Parallel language={language} text={answer}/>}
  </section>
}

export function ExperimentPanel({id,language}:{id:number;language:Language}) {
  return id===12?<ContrastLab language={language}/>:<GenerationLab language={language}/>
}
