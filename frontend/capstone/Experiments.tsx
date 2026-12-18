import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { useMaterial } from '../StudyItem'
import { Bars, Slider, Switch } from '../StudyChapter'
import { budget, example, groups, peakRate, schedule, uniformWeights, vocab, windowSize } from './model'

type Props={en:boolean}
const fmt=(n:number)=>Number(n.toFixed(6))
const positions=Array.from({length:windowSize},(_,i)=>i)

function Windows({en}:Props) {
  const [index,set]=useState(3)
  const [cue,choose]=useState(0)
  const {x,y}=example(vocab[cue])
  const result=x.slice(0,index+1)+' → '+y[index]
  useMaterial('X='+x+', Y='+y+', i='+index+', prefix → target: '+result)
  return <>
    <Slider label={en?'Cue ID':'提示 ID'} value={cue} set={choose} min={0} max={7}/>
    {['X','Y'].map((name,r)=><div className="tiny-tokens" key={name}>
      <b>{name}</b>
      {positions.map(i=><button key={i} className={!r&&i<index?'read':''} aria-pressed={i===index}
        aria-label={name+'['+i+'] = '+(r?y:x)[i]} onClick={()=>set(i)}>{(r?y:x)[i]}</button>)}
    </div>)}
    <output>t = {index} · {result}</output>
  </>
}

function Mask({en}:Props) {
  const [index,set]=useState(3)
  const [mode,choose]=useState(1)
  const weights=uniformWeights(index,!!mode)
  const future=weights.slice(index+1).reduce((a,b)=>a+b,0)
  useMaterial('Equal scores, causal='+!!mode+', query='+index+', weights='+weights+', future mass='+future)
  return <>
    <Switch choices={en?['Full','Causal']:['双向','因果']} set={choose} index={mode}/>
    <div className="tiny-mask">
      <div className="tiny-matrix" role="img" aria-label={en?'Attention at equal scores':'等分数注意力权重'}>
        {positions.map(i=>uniformWeights(i,!!mode).map((w,j)=>
          <i key={i*8+j} className={index===i?'selected':''}
            style={{backgroundColor:w?'rgba(89,215,176,'+(.2+.8*w)+')':undefined}}/>))}
      </div>
      <div><strong>Q{index}</strong><small>{en?'Visible keys':'可见键数'}</small>
        <b>{weights.filter(Boolean).length} / 8</b>
        <small>{en?'Future mass':'未来权重和'}</small><b>{fmt(future)}</b></div>
    </div>
    <Slider label={en?'Query':'查询行'} value={index} set={set} min={0} max={7}/>
    <output>A[{index}] = [{weights.map(fmt).join(', ')}]</output>
  </>
}

function Residual({en}:Props) {
  const [a,setA]=useState(2)
  const [f,setF]=useState(-1)
  const u=3+a
  const result='X = 3 → U = '+u+' → Z = '+(u+f)
  useMaterial('One feature, fixed branch outputs A='+a+', F='+f+'; '+result)
  return <>
    <Slider label="Attn" min={-4} max={4} value={a} set={setA}/>
    <Slider label="FFN" min={-4} max={4} value={f} set={setF}/>
    <div className="tiny-path">{[3,u,u+f].map((n,i)=><div key={i}>
      <small>{['X','U','Z'][i]}</small><strong>{n}</strong>
    </div>)}</div>
    <output>{result}<br/>{en?'Residual change':'残差变化'} = {a+f}</output>
  </>
}

function Rates({en}:Props) {
  const [step,set]=useState(30)
  const point=(s:number)=>[26+(s-1)*360/79,142-schedule(s)/peakRate*120]
  const [x,y]=point(step)
  const result='step = '+step+' / 80 · lr = '+fmt(schedule(step))
  useMaterial('Warmup 5, cosine to 80. '+result)
  return <>
    <svg className="study-chart" viewBox="0 0 410 172" role="img" aria-label={en?'Learning rate over 80 steps':'80 步学习率曲线'}>
      <path d="M26 142H386M26 82H386M26 22H386" stroke="#374252" strokeDasharray="3 4"/>
      <polyline points={Array.from({length:80},(_,i)=>point(i+1).join(',')).join(' ')} fill="none" stroke="#59d7b0" strokeWidth="3"/>
      <path d={'M'+x+' 142V'+y} stroke="#fdab7b"/>
      <circle cx={x} cy={y} r="5" fill="#ff9965"/>
      <g fontSize={12} fill="#ced8e5"><text x="62" y="17">{peakRate}</text><text x="23" y="160">1</text><text x="41" y="160">5</text><text x="374" y="160">80</text></g>
    </svg>
    <Slider label={en?'Update':'更新步'} min={1} max={80} value={step} set={set}/>
    <output>{result}</output>
  </>
}

function Chunks({en}:Props) {
  const [micro,set]=useState(3)
  const sizes=groups(micro)
  const [mode,choose]=useState(0)
  const weights=sizes.map(n=>mode?1/sizes.length:n/8)
  const result='B = '+sizes.join(' + ')+' · '+(en?'last weight':'末组权重')+' = '+fmt(weights.at(-1)!)
  useMaterial('Eight sequences. '+(mode?'Equal groups':'By tokens')+'; '+result)
  return <>
    <Slider label={en?'Microbatch':'微批大小'} value={micro} min={1} max={8} set={set}/>
    <Switch choices={en?['By tokens','Equal groups']:['按词元','各组等权']} index={mode} set={choose}/>
    <div className="tiny-chunks">{sizes.map((n,i)=>
      <div key={i} style={{flexGrow:weights[i]}}>{fmt(100*weights[i])}%</div>)}</div>
    <output>{result}</output>
  </>
}

function Cost({en}:Props) {
  const [t,set]=useState(8)
  const [b,setB]=useState(8)
  const stats=budget(b,t)
  const result='B='+b+' · T='+t+' · '+stats.flops.toLocaleString('en-US')+' FLOPs'
  useMaterial(result+', '+JSON.stringify(stats))
  return <>
    <Slider label={en?'Batch':'批大小'} value={b} set={setB} min={1} max={8}/>
    <Slider label={en?'Prefix':'前缀长度'} value={t} set={set} min={1} max={8}/>
    <Bars labels={en?['Linear','QKᵀ + AV']:['线性层','QKᵀ + AV']} values={[stats.linear,stats.attention]}/>
    <output>{result}<br/>P = {stats.params} · {stats.bytes/1024} KiB</output>
  </>
}

const experiments=[Windows,Mask,Residual,Rates,Chunks,Cost]
const prompts=[
  ['Choose a token to expose its prefix and target.','点击字符，查看当前前缀与预测目标。'],
  ['Assume equal scores. Slide across rows and toggle the mask.','假设分数相等。切换掩码，逐行观察能看到哪些键。'],
  ['Trace one feature with fixed branch outputs. Set both to zero.','用给定支路输出跟踪一个特征。试着把两条支路都调到零。'],
  ['Find the last warmup update and the cosine midpoint.','找出预热结束位置和余弦衰减的中点。'],
  ['Adjust group size. When does equal weighting distort the final group?','改变分组大小。什么时候等权会扭曲末组的贡献？'],
  ['Shorten the prefix with the position table fixed at 8. Compare forward FLOPs.','位置表容量固定为 8。缩短前缀，比较前向计算量。'],
]

export function Experiment({index,en}:Props & {index:number}) {
  const [version,reset]=useState(0)
  const Figure=experiments[index]
  return <section className="l4-board study-lab">
    <div className="row"><strong>{prompts[index][en?0:1]}</strong>
      <button className="secondary" onClick={()=>reset(n=>n+1)}><RotateCcw/>{en?'Reset':'重置'}</button>
    </div>
    <Figure key={version} en={en}/>
  </section>
}
