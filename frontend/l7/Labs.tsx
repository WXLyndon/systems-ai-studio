import { useState } from 'react'
import { useMaterial } from '../StudyItem'
import { Bars, Slider, Switch, type Experiment } from '../StudyChapter'
import { captionMetrics, embeddingGradient, memory, unroll } from './model'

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

function Embedding() {
  const [word,choose]=useState(0)
  const [amount,set]=useState(3)
  const {ids,upstream,gradient}=embeddingGradient(word+2,amount)
  const names=['PAD','BOS','dog','EOS']
  const vector=(v:number[])=>'['+v.join(', ')+']'
  const rows=gradient.map((v,i)=>names[i]+' → '+vector(v))
  useMaterial('Embedding IDs='+ids+'; dX='+JSON.stringify(upstream)+'; dE='+rows.join(', '))
  return <>
    <Switch choices={['dog · EOS · dog','dog · EOS · EOS']} index={word} set={choose}/>
    <Slider label="dX[2,0]" min={-4} max={4} value={amount} set={set}/>
    <div className="study-cells">{ids.map((id,t)=><div key={t}><small>{names[id]}</small>{vector(upstream[t])}</div>)}</div>
    <output>dE · {rows.join(' · ')}</output>
  </>
}

function Perplexity({en}:{en:boolean}) {
  const [margin,set]=useState(4)
  const [current,choose]=useState(0)
  const {mean,ppl,sentenceMean}=captionMetrics(margin,!!current)
  const result='N = 5 · CE = '+fmt(mean)+' · PPL = '+fmt(ppl)
  useMaterial('Four classes, next token score='+margin+', others 0. Labels='+(current?'current':'next')+'. '+result+
    '. Valid counts 2 and 3. Incorrect mean of sentence PPLs = '+fmt(sentenceMean))
  return <>
    <Switch choices={en?['Next token','Current token']:['下一词','当前词']} index={current} set={choose}/>
    <Slider label={en?'Logit gap':'分数差'} min={0} max={6} step={0.5} value={margin} set={set}/>
    <Bars labels={en?['Uniform PPL','Selected PPL']:['均匀 PPL','所选 PPL']} values={[4,ppl]}/>
    <output>{result}</output>
    <p className="guide">{en?'Incorrect aggregation · mean of sentence PPLs':'错误聚合 · 两句 PPL 的算术平均'} = {fmt(sentenceMean)}</p>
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
  {section:9,name:['Embedding','嵌入累加'],Figure:Embedding,
    prompt:['Each position sends the gradient below its token. Change the last ID and watch which row collects the last contribution.',
      '每个词元下方是该位置传回的梯度。切换末词，观察最后一项贡献落到哪一行。']},
  {section:10,name:['Perplexity','困惑度'],Figure:Perplexity,
    prompt:['The two captions have 2 and 3 valid targets. The slider raises the next-token score. Switch to current-token labels. Why do the two aggregation methods agree at a gap of zero but differ at four?',
      '两句各有 2 和 3 个有效目标。滑块调高下一词的分数。切换到当前词标签，为什么分数差为 0 时两种算法一致，调到 4 后却不同？']},
]
