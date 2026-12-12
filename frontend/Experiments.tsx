import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { Classifier } from './Classifier'
import type { Pair } from '../content/cs231n/lessons'

type Experiment = {
  label: Pair
  range: [number, number, number, number]
  equation: string
  calculate: (n: number) => [string, number][]
}
const labs: Record<number, Experiment> = {
  1: { label: ['Image width', '图像宽度'], range: [8,128,8,32], equation: 'H = 32, C = 3',
    calculate: w => [['32 × W × 3', 32*w*3]] },
  3: { label: ['Learning rate', '学习率'], range: [0,1.2,0.05,0.15], equation: 'L(w) = w²,  w₀ = 3',
    calculate: rate => Array.from({length:6},(_,t) => [`L${t}`, (3 * (1 - 2*rate)**t)**2]) },
  4: { label: ['Multiplier z', '乘数 z'], range: [-8,8,1,-4], equation: 'x = −2, y = 5, f = (x + y)z',
    calculate: z => [['f',3*z], ['∂f/∂x',z], ['∂f/∂y',z], ['∂f/∂z',3]] },
  5: { label: ['Stride', '步幅'], range: [1,5,1,1], equation: 'H = 12, K = 3, P = 0',
    calculate: s => [['H out',Math.floor(9/s)+1]] },
  6: { label: ['Residual slope', '残差分支斜率'], range: [-2,2,0.1,0.2], equation: 'y = x + F(x)',
    calculate: n => [['F′(x)',n], ['dy/dx',1+n]] },
  7: { label: ['Recurrent weight', '循环权重'], range: [0,2,0.1,0.8], equation: 'h₀ = 0.5,  hₜ = tanh(w · hₜ₋₁)',
    calculate: w => { let h = 0.5; return Array.from({length:5},(_,i) => [`h${i+1}`, h=Math.tanh(w*h)]) } },
  8: { label: ['First score', '第一个分数'], range: [-5,5,0.1,1], equation: 'softmax([s, 0])',
    calculate: s => [['α₁',1/(1+Math.exp(-s))], ['α₂',1/(1+Math.exp(s))]] },
  11: { label: ['Replicas', '副本数'], range: [1,16,1,4], equation: 'B micro = 8,  N accum = 2',
    calculate: n => [['B global',8*n*2]] },
  12: { label: ['Angle in degrees', '夹角（度）'], range: [0,180,5,45], equation: 'sim = cos(θ)',
    calculate: d => [['sim', Math.cos(d*Math.PI/180)]] },
  13: { label: ['Second conditional probability', '第二步条件概率'], range: [0,1,0.01,0.5], equation: 'p = 0.8 × p₂ × 0.25',
    calculate: p => [['p',0.8*p*0.25]] },
}
export function ExperimentPanel({id, english}: {id: number; english: boolean}) {
  const model = labs[id]
  const [n, setN] = useState(model?.range[3])
  if (id === 2) return <Classifier english={english} details/>
  const [min,max,step,init] = model.range
  const results = model.calculate(n)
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
