import { useState } from 'react'
import { useMaterial } from '../StudyItem'
import { Slider, type Experiment } from '../StudyChapter'
import { memory, unroll } from './model'

const fmt=(x:number)=>Number(x.toPrecision(4))
function Trace({values,label}:{values:number[];label:string}) {
  const limit=Math.max(1,...values.map(Math.abs))
  const points=values.map((v,i)=>[34+i*412/(values.length-1),83-v/limit*60])
  return <svg className="study-chart" viewBox="0 0 480 176" role="img"
    aria-label={label+' '+values.map(fmt).join(', ')}>
    <path d="M34 83 H446" stroke="#56657c" strokeDasharray="4 4"/>
    <polyline points={points.map(p=>p.join(',')).join(' ')} stroke="#59d7b0" strokeWidth="2" fill="none"/>
    {points.map(([x,y],i)=><g key={i} fill="#e0eaf8" textAnchor="middle" fontSize="12">
      <circle cx={x} cy={y} r="4" fill="#ff9868"/>
      {(values.length<8 || i%2===0) && <text x={x} y={y-10}>{Number(values[i].toPrecision(2))}</text>}
      <text x={x} y="165">t{i}</text>
    </g>)}
  </svg>
}

function Recurrence({en}:{en:boolean}) {
  const [w,setW]=useState(.8)
  const [x,setX]=useState(.2)
  const h=[.5,...unroll(w,.5,[x,-.1,.3]).map(s=>s.h)]
  const result='h₀…₃ = '+h.map(fmt).join(' → ')
  useMaterial('h = tanh(w h_prev + x), w='+w+', x=['+x+', -0.1, 0.3]\n'+result)
  return <>
    <Trace values={h} label="h"/>
    <Slider label="w" value={w} set={setW} min={-2} max={2} step={.1}/>
    <Slider label="x₁" value={x} set={setX} min={-1} max={1} step={.1}/>
    <output>{en?'Inputs':'输入'} = [{x}, −0.1, 0.3]<br/>{result}</output>
  </>
}

function Sensitivity() {
  const [w,setW]=useState(1.5)
  const [h,setH]=useState(0)
  const path=unroll(w,h,Array(8).fill(0))
  const values=[1,...path.map(s=>s.sensitivity)]
  const result='h₈ = '+fmt(path[7].h)+' · ∂h₈/∂h₀ = '+fmt(values[8])
  useMaterial('h=tanh(w h_prev), w='+w+', h₀='+h+', no input\n'+result)
  return <>
    <Trace values={values} label="∂hₜ/∂h₀"/>
    <Slider label="w" value={w} set={setW} min={-2} max={2} step={.1}/>
    <Slider label="h₀" value={h} set={setH} min={0} max={1} step={.05}/>
    <output>{result}</output>
  </>
}

function Gates() {
  const [f,setF]=useState(.9)
  const [i,setI]=useState(0)
  const [o,setO]=useState(.8)
  const path=memory(f,i,o,10)
  const result='c₁₀ = '+fmt(path[9].c)+' · h₁₀ = '+fmt(path[9].h)+' · f¹⁰ = '+fmt(f**10)
  useMaterial('c₀=1, c=f c_prev−0.5i, h=o tanh(c), f='+f+', i='+i+', o='+o+'\n'+result)
  return <>
    <Trace values={[1,...path.map(s=>s.c)]} label="c"/>
    <Slider label="f" value={f} set={setF} min={0} max={1} step={.05}/>
    <Slider label="i" value={i} set={setI} min={0} max={1} step={.05}/>
    <Slider label="o" value={o} set={setO} min={0} max={1} step={.05}/>
    <output>cₜ = f cₜ₋₁ − 0.5 i<br/>{result}</output>
  </>
}

export const labs:Experiment[]=[
  {section:1,name:['State trace','状态传递'],Figure:Recurrence,
    prompt:['Trace h from h₀ = 0.5. Set w to zero and change x₁. Can the last state still respond?',
      '从 0.5 开始追踪 h。把 w 设成零再调 x₁，末状态还能感受到变化吗？']},
  {section:4,name:['Sensitivity','梯度传播'],Figure:Sensitivity,
    prompt:['The curve shows ∂hₜ/∂h₀. Hold w at 1.5 and move h₀ away from zero. Then try a negative weight.',
      '曲线表示 ∂hₜ/∂h₀。固定 w 为 1.5，让初值离开零点。再试负权重。']},
  {section:5,name:['LSTM gates','记忆门控'],Figure:Gates,
    prompt:['Track c with a fixed candidate of −0.5. Close the output gate. Then vary f to isolate the direct memory path. Endpoints are idealized gates.',
      '曲线跟踪记忆 c，候选值固定为 −0.5。关闭输出门，再改变 f 检查直接记忆路径。端点代表理想化的门值。']},
]
