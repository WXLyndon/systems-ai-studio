import { useState } from 'react'
import { useDynamicExample } from '../StudyItem'
import { activate, activations, network, weightExperiment, type Activation } from './model'
import type { Language } from '../journal'
import { Parallel } from '../lessonUI'

export function Network({english,delta}: {english: boolean; delta?:number}) {
  const [row, setRow] = useState(0)
  const {x, h, a, scores, probabilities, loss} = network(row,delta)
  const initial=delta===undefined?undefined:network(row)
  const example=useDynamicExample(`Network sample ${row+1}, x=[${x}], hidden=[${h}], logits=[${scores}], loss=${loss.toFixed(6)}`+
    (delta===undefined?'':`, Δw=${delta.toFixed(5)}, Δscore=${(h[2]*delta).toFixed(5)}`))
  const xs = [81,286,491]
  const ys = [[92,190],[57,141,225],[92,190]]
  const layers = [x,h,scores]
  const colors = ['#87baff','#49dcca','#ff9868']
  const captions = english ? ['Input','Hidden · ReLU','Logits'] : ['输入','隐藏层 · ReLU','输出分数']
  return <figure className="l4-board network" data-example={example}>
    <div className="row">
      <strong>{delta===undefined?'MLP':english?'After one step':'更新后'} <span>2 → 3 → 2</span></strong>
      <div className="l4-switch">{[0,1].map(i=><button key={i} aria-pressed={row===i}
        onClick={()=>setRow(i)}>{english?'Sample':'样本'} {i+1}</button>)}</div>
    </div>
    <svg viewBox="0 0 580 272" role="img" aria-label={english?'Two inputs, three ReLU units and two class scores':'两个输入、三个 ReLU 单元和两个分类分数'}>
      {xs.slice(0,2).map((cx,k)=>ys[k].map((cy,i)=>ys[k+1].map((ty,j)=>{
        const disabled = h[k===0?j:i]===0
        const zero = k===1 && ((i===1 && j===0) || (i!==1 && j===1))
        return <line key={`${k}-${i}-${j}`} x1={cx} y1={cy} x2={xs[k+1]} y2={ty}
          stroke={disabled||zero?'#485266':colors[k]} strokeDasharray={disabled||zero?'4 5':undefined}
          strokeWidth={disabled||zero?1.2:1.8} opacity=".72"/>
      })))}
      {layers.map((values,k)=><g key={k} textAnchor="middle">
        <text x={xs[k]} y="19" fill={colors[k]} fontSize="14">{captions[k]}</text>
        {values.map((value,j)=>{
          const dim = k===1 && !value
          const col = dim ? '#788398':colors[k]
          return <g key={j} transform={`translate(${xs[k]}, ${ys[k][j]})`}>
            <rect x="-38" y="-19" width="76" height="38" rx="15" fill="#171d29" stroke={col} strokeWidth="1.6"/>
            <text y="6" fontFamily="var(--mono)" fontSize="18" fill={dim?'#a4aebf':'#fff'}>{Number(value.toFixed(3))}</text>
            {k===1 && <text y="37" fill="#b6bfce" fontSize="13">a = {a[j]}</text>}
            {k===2 && <text y="41" fill={colors[k]} fontSize="16">{(probabilities[j]*100).toFixed(1)}%</text>}
          </g>
        })}
      </g>)}
    </svg>
    {initial && <div className="score-change">
      {english?'Class 0 score':'类别 0 分数'} · {initial.scores[0]} + {h[2]} × {(delta??0).toFixed(5)} ≈ {scores[0].toFixed(5)}
    </div>}
    <div className="row network-key">
      <span>{english?'Dashed · zero contribution':'虚线 · 被截断或权重为零'}</span>
      <b>y = {row}　ℓ = {loss.toFixed(6)}</b>
    </div>
  </figure>
}

function activationReading(n:number) {
  const fixed=n.toFixed(4)
  return n!==0 && Number(fixed)===0 ? n.toExponential(3) : fixed
}

export function Activations({english}: {english:boolean}) {
  const [kind,setKind] = useState<Activation>('ReLU')
  const [x,setX] = useState(1)
  const {value,slope} = activate(kind,x)
  const note=kind==='GELU' ? (english?'GELU · tanh approximation':'GELU · tanh 近似') :
    kind==='LeakyReLU'?'LeakyReLU · α = 0.01':kind
  const output=activationReading(value)
  const derivative=slope===null ? null : activationReading(slope)
  const example=useDynamicExample(`${note}, x=${x}, f(x)=${output}, slope=${derivative??"undefined"}`)
  const sx = (v:number)=>280+v*50
  const sy = (v:number)=>kind==='Sigmoid'||kind==='Tanh'?113-v*82:181-v*31
  const left=Math.max(-5,x-1.6), right=Math.min(5,x+1.6)
  const path = Array.from({length:201},(_,i)=>{
    const n = i/20-5
    return `${i?'L':'M'}${sx(n)},${sy(activate(kind,n).value)}`
  }).join(' ')
  return <figure className="l4-board curves" data-example={example}>
    <div className="l4-switch">{activations.map(k=><button key={k} aria-pressed={kind===k} onClick={()=>setKind(k)}>{k}</button>)}</div>
    {note!==kind && <small>{note}</small>}
    <svg viewBox="0 0 560 235" role="img" aria-label={kind}>
      <path d={`M20 ${sy(0)}H540 M280 10V210`} stroke="#758094" strokeWidth="1"/>
      {[-5,-3,-1,0,1,3,5].map(n=><text key={n} x={sx(n)} y="229" fill="#a5b0c1" fontSize="15" textAnchor="middle">{n}</text>)}
      <path d={path} stroke="#51dbca" fill="none" strokeWidth="3.2"/>
      <path d={`M${sx(x)} ${sy(0)}V${sy(value)}`} stroke="#9dabbe" strokeDasharray="4 4"/>
      {slope!==null && <path d={`M${sx(left)} ${sy(value+slope*(left-x))}L${sx(right)} ${sy(value+slope*(right-x))}`} stroke="#ffa069" strokeWidth="2.2"/>}
      <circle cx={sx(x)} cy={sy(value)} r="6" fill="#fff" stroke="#ff8b57" strokeWidth="3"/>
    </svg>
    <label className="l4-slider">x <input type="range" aria-label="x" min="-5" max="5" step=".1" value={x} onChange={e=>setX(+e.target.value)}/><b>{x.toFixed(1)}</b></label>
    <div className="row metrics"><span>f(x) = {output}</span>
      <span>f′(x) {derivative===null?(english?'undefined':'不存在'):'= '+derivative}</span>
    </div>
  </figure>
}

export function SingleUpdate({language}: {language:Language}) {
  const [rate,setRate] = useState(0.1)
  const result = weightExperiment(rate)
  const en=language==='en'
  const example=useDynamicExample(`Update only W₂[2,0] in one SGD step. w ← w − η∂L/∂w, η=${rate}, w=${result.old}, ∂L/∂w=${result.grad.toFixed(6)}, new w=${result.updated.toFixed(5)}, mean loss=${result.after.toFixed(5)}`)
  return <>
    <section className="l4-board weight-step" data-example={example}>
      <div className="row"><strong>W₂[2, 0]</strong><code>∂L/∂w = {result.grad.toFixed(6)}</code></div>
      <label className="l4-slider">η<input type="range" min="0" max="2" step=".05" value={rate}
        aria-label={language==='en'?'Learning rate':'学习率'} onChange={e=>setRate(+e.target.value)}/><b>{rate.toFixed(2)}</b></label>
      <div className="row metrics" aria-live="polite"><span>w　{result.old} → {result.updated.toFixed(5)}</span>
        <span>{en?'Mean loss':'平均损失'}　{result.before.toFixed(5)} → {result.after.toFixed(5)}</span></div>
    </section>
    <Parallel language={language} text={['Each step starts from the same weights. The gradient uses both samples. Change only W₂[2, 0]. The score changes by the hidden value times the weight change. Compare both samples below.',
    '每次预览都从同一组初始权重出发，用两个样本算平均损失的梯度。只改 W₂[2, 0]。分数的变化量等于隐藏单元输出乘以权重变化量。切换下方样本对比。']}/>
    <Network english={language==='en'} delta={result.updated-result.old}/>
  </>
}
