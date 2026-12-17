import { useState } from 'react'
import { useMaterial } from './StudyItem'
import { RotateCcw } from 'lucide-react'
import type { Pair } from '../content/cs231n/lessons'

type Experiment = {
  label: Pair
  range: [number, number, number, number]
  equation: string
  calculate: (n: number) => [string, number][]
}
const labs: Record<number, Experiment> = {
  12: { label: ['Angle in degrees', '夹角（度）'], range: [0,180,5,45], equation: 'sim = cos(θ)',
    calculate: d => [['sim', Math.cos(d*Math.PI/180)]] },
  13: { label: ['Second conditional probability', '第二步条件概率'], range: [0,1,0.01,0.5], equation: 'p = 0.8 × p₂ × 0.25',
    calculate: p => [['p',0.8*p*0.25]] },
}
export function ExperimentPanel({id, english}: {id: number; english: boolean}) {
  const model = labs[id]
  const [n, setN] = useState(model?.range[3])
  const [min,max,step,init] = model.range
  const results = model.calculate(n)
  useMaterial(`${model.equation} · ${model.label.join(" / ")} = ${n}\n${results.map(([k,v])=>k+" = "+Number(v.toFixed(4))).join(", ")}`)
  const scale = Math.max(1, ...results.map(([,value]) => Math.abs(value)), ...model.calculate(max).map(([,value]) => Math.abs(value)))
  return <section className="simulation">
    <div className="row"><strong>{model.equation}</strong>
      <button className="icon" title={english ? 'Reset' : '重置'} onClick={() => setN(init)}><RotateCcw/></button></div>
    <label>{model.label[english?0:1]} <b>{n}</b>
      <input type="range" min={min} max={max} step={step} value={n} onChange={e => setN(Number(e.target.value))}/>
    </label>
    {results.map(([label,value]) => <div key={label} className="sim-row">
      <span>{label}</span>
      <div className="bar"><i style={{ width: Math.abs(value)/scale*100+'%', background: value<0?'#ff905f':'#52cebb' }}/></div>
      <b>{Number(value.toFixed(4))}</b>
    </div>)}
  </section>
}
