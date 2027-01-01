import { useId, useMemo, useState } from 'react'
import { useDynamicExample } from '../StudyItem'
import { Move, RotateCcw } from 'lucide-react'
import { distribution, examples, labels, logits, neighbors, type Metric } from './model'

const colors = ['#83b5ff','#51d7bb','#ffa16d']
const shade = (label:string)=>colors[label==='A'?0:1]
const clamp = (v:number, limit:number)=>Math.max(-limit, Math.min(limit,v))

// Sample a 160 × 88 grid. Only the background is approximate, votes use exact distances.
function decisionRegion(k:number, metric:Metric) {
  const spans:string[] = []
  for(let y=-44;y<44;y++) {
    let start:number|undefined
    for(let x=-80;x<=80;x++) {
      const blue = x<80 && neighbors({x:(x+0.5)/8,y:(y+0.5)/8},k,metric).winner==='A'
      if(blue && start===undefined) start=x
      if(!blue && start!==undefined) {
        spans.push(`M${start} ${y}H${x}v1H${start}Z`)
        start=undefined
      }
    }
  }
  return spans.join('')
}

function Reset({en,reset}: {en:boolean; reset:()=>void}) {
  const title = en?'Reset':'重置'
  return <button className="icon" title={title} aria-label={title} onClick={reset}><RotateCcw size={16}/></button>
}

export function Neighbors({en}:{en:boolean}) {
  const grid = useId()
  const [metric,setMetric] = useState<Metric>('L1')
  const [k,setK] = useState(1)
  const [point,setPoint] = useState({x:0,y:0})
  const region = useMemo(()=>decisionRegion(k,metric),[k,metric])
  const {nearest,a,b,winner} = neighbors(point,k,metric)
  const example=useDynamicExample(`k-NN: ${metric}, k=${k}, point=(${point.x.toFixed(2)}, ${point.y.toFixed(2)}), votes A=${a}, B=${b}`)
  const hint = en?'Move the query with the arrow keys or drag it.':'拖动白点或按方向键移动查询点。'
  function update(x:number,y:number) {
    setPoint({x:clamp(Math.round(x*4)/4,9.5),y:clamp(Math.round(y*4)/4,5)})
  }
  function move(e:React.PointerEvent<SVGSVGElement>) {
    const matrix=e.currentTarget.getScreenCTM()
    if(!matrix) return
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse())
    update(p.x,-p.y)
  }
  return <figure className="l4-board knn" data-example={example}>
    <div className="row">
      <div className="l4-switch">{[1,3,5,7].map(v=>
        <button key={v} aria-pressed={k===v} onClick={()=>setK(v)}>k={v}</button>)}</div>
      <div className="l4-switch">{(['L1','L2'] as const).map(m=>
        <button key={m} aria-pressed={metric===m} onClick={()=>setMetric(m)}>{m}</button>)}</div>
      <Reset en={en} reset={()=>{setK(1);setMetric('L1');update(0,0)}}/>
    </div>
    <svg tabIndex={0} role="group" aria-label={hint} viewBox="-10 -5.5 20 11"
      onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);move(e)}}
      onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))move(e)}}
      onKeyDown={e=>{
        if(!['ArrowUp','ArrowDown','ArrowRight','ArrowLeft'].includes(e.key))return
        e.preventDefault()
        const dx = Number(e.key==='ArrowRight') - Number(e.key==='ArrowLeft')
        const dy = Number(e.key==='ArrowUp') - Number(e.key==='ArrowDown')
        update(point.x+dx/4,point.y+dy/4)
      }}>
      <defs><pattern id={grid} width="1" height="1" patternUnits="userSpaceOnUse">
        <path d="M0 1V0H1" fill="none" stroke="#b5ccee" strokeOpacity=".17" strokeWidth=".025"/>
      </pattern></defs>
      <g transform="scale(1,-1)">
        <rect x="-10" y="-5.5" width="20" height="11" fill="#153330"/>
        <path d={region} transform="scale(.125)" fill="#1c304f" shapeRendering="crispEdges"/>
        <rect x="-10" y="-5.5" width="20" height="11" fill={`url(#${grid})`}/>
        <path d="M-10 0H10M0 -6V6" stroke="#9aaccb" strokeOpacity=".5" strokeWidth=".025"/>
        {nearest.map(({x,y,label},i)=><g key={i}>
          <path d={metric==='L1'?`M${point.x} ${point.y}H${x}V${y}`:`M${point.x} ${point.y}L${x} ${y}`}
            stroke="white" strokeWidth=".055" strokeDasharray=".16 .12" fill="none"/>
          <circle cx={x} cy={y} r=".53" fill="none" stroke={shade(label)} strokeWidth=".05"/>
        </g>)}
        {examples.map(([x,y,label],i)=><g key={i} transform={`translate(${x} ${y}) scale(1,-1)`}>
          <circle r=".36" fill={shade(label)}/>
          <text y=".15" textAnchor="middle" fontWeight="700" fontSize=".44" fill="#101723">{label}</text>
        </g>)}
        <circle cx={point.x} cy={point.y} r=".32" fill="#101723" stroke="white" strokeWidth=".075"/>
        <circle cx={point.x} cy={point.y} r=".14" fill="white"/>
      </g>
    </svg>
    <figcaption>
      <div className="row metrics">
        <span>q = ({point.x}, {point.y})</span>
        <strong style={{color:shade(winner)}}>A {a} · B {b} → {winner}</strong>
      </div>
      <div className="distances">{nearest.map(({label,distance},i)=>
        <span key={i} style={{color:shade(label)}}>{label} · {distance.toFixed(2)}</span>)}</div>
      <small><Move size={14}/>{hint} {en?'Equal distances use sample order.':'等距时按样本顺序选取。'}</small>
    </figcaption>
  </figure>
}

function LossCurve({p,loss,color,en}:{p:number; loss:number; color:string; en:boolean}) {
  const ceiling = Math.max(4,4*Math.ceil(loss/4))
  const x = (probability:number)=>38+400*probability
  const y = (value:number)=>134-116*value/ceiling
  // Parameterize by loss so the steep tail is sampled finely near p = 0.
  const points = Array.from({length:161},(_,i)=>{
    const v = ceiling*i/160
    return `${x(Math.exp(-v))},${y(v)}`
  }).join(' ')
  const title = en?'Loss vs. target probability':'交叉熵损失与真实类别概率'
  return <svg className="loss-curve" role="img" viewBox="0 0 464 176" aria-label={title}>
    <title>{title}</title>
    {[0,1,2,3,4].map(i=><g key={i}>
      <path d={`M38 ${y(i*ceiling/4)}H438 M${x(i/4)} 18V134`} stroke="#313c4c" fill="none"/>
      <text x="25" y={y(i*ceiling/4)+5} textAnchor="end">{i*ceiling/4}</text>
      <text x={x(i/4)} y="158" textAnchor="middle">{i/4}</text>
    </g>)}
    <text x="435" y="38" textAnchor="end">ℓ ≈ −ln(pᵧ)</text>
    <polyline fill="none" stroke="#c8d8e9" strokeWidth="2.3" points={points}/>
    <path d={`M38 ${y(loss)}H${x(p)}V134`} stroke={color} strokeWidth="1.8" strokeDasharray="4 4" fill="none"/>
    <circle cx={x(p)} cy={y(loss)} r="10" fill={color} opacity=".23"/>
    <circle cx={x(p)} cy={y(loss)} r="5.5" fill={color} stroke="white" strokeWidth="1.8"/>
  </svg>
}

const fmt = (n:number)=>Math.abs(n)>0 && Math.abs(n)<0.01?n.toExponential(4):n.toFixed(4)

export function Temperature({en}:{en:boolean}) {
  const [temp,setTemp]=useState(1)
  const {probabilities}=distribution([1,0],0,temp)
  const ratio=(probabilities[0]/probabilities[1]).toFixed(3)
  const example=useDynamicExample(`s=[1,0], T=${temp}, p₀/p₁=${ratio}`)
  return <figure className="l4-board scores" data-example={example}>
    <strong>{en?'Keep the two scores fixed':'固定两个分数'} · [1, 0]</strong>
    <label className="l4-slider">{en?'Temperature':'温度'} T
      <input type="range" aria-label={en?'Temperature T':'温度 T'} min=".25" max="3" step=".05"
        value={temp} onChange={e=>setTemp(e.target.valueAsNumber)}/>
      <b>{temp.toFixed(2)}</b>
    </label>
    <output>p ≈ [{probabilities.map(p=>p.toFixed(3)).join(', ')}] · p₀ / p₁ ≈ {ratio}</output>
  </figure>
}

export function Scores({en,lossMode=false,guided=false}:{en:boolean; lossMode?:boolean; guided?:boolean}) {
  const names = en?['Cat','Plane','Dog']:['猫','飞机','狗']
  const sample=guided && lossMode ? 1 : 0
  const [base,setBase] = useState(logits[sample])
  const [target,setTarget] = useState(labels[sample])
  const [temp,setTemp] = useState(1)
  const [offset,setOffset] = useState(false)
  const scores=base.map(s=>s+(offset?1000:0))
  const {probabilities,gradient,loss,shifted}=distribution(scores,target,temp)
  const formula=guided || lossMode?'p=softmax(s)':`p=softmax(s/T), T=${temp}`
  const example=useDynamicExample(`${formula}, s=[${scores.join(", ")}], offset=${offset?1000:0}${lossMode?", ℓ=−log p[y], y="+target:""}`)
  function reset() {
    setBase(logits[sample])
    setTarget(labels[sample])
    setTemp(1)
    setOffset(false)
  }
  return <figure className="l4-board scores" data-example={example}>
    <div className="row score-actions">
      {guided && lossMode ? <strong>{en?'Photo 2 · Plane':'样本 2 · 真实类别为飞机'}</strong> : lossMode ? <>
        <b>{en?'Target':'真实类别'}</b>
        <div className="l4-switch">{names.map((name,i)=>
          <button key={i} aria-pressed={target===i} onClick={()=>setTarget(i)}>{name}</button>)}</div>
      </> : <div className="l4-switch">
        <button aria-pressed={offset} onClick={()=>setOffset(!offset)}>{en?'Shift all':'全部平移'} +1000</button>
      </div>}
      <Reset en={en} reset={reset}/>
    </div>
    <div className={guided?'score-grid simple-scores':'score-grid'}>
      <span>Logits</span><span>{en?'Probability':'概率'} p</span>{!guided && <span>{lossMode?'∂ℓ / ∂s':'(s − max) / T'}</span>}
      {names.map((name,i)=><div key={i} className="score-item">
        <label style={{color:colors[i]}}>
          <span>{name}</span>
          <input type="range" aria-label={name+' logit'} aria-valuetext={String(scores[i])} value={base[i]} min={-5} max={5} step={.1}
            onChange={e=>setBase(base.map((s,j)=>j===i?e.target.valueAsNumber:s))}/>
          <b>{scores[i].toFixed(1)}</b>
        </label>
        <div className="p-bar">
          <i style={{width:100*probabilities[i]+'%',background:colors[i]}}/>
          <b>{fmt(probabilities[i])}</b>
        </div>
        {!guided && <b className={lossMode && target===i?'truth':''}>{fmt(lossMode?gradient[i]:shifted[i])}</b>}
      </div>)}
    </div>
    {guided && <div className="row metrics" aria-live="polite">
      <span>{en?'Highest score':'最高分'} · {names.filter((_,i)=>scores[i]===Math.max(...scores)).join(' / ')}</span>
      <span>{lossMode?(en?'Loss ':'损失 ')+fmt(loss):'∑ p = 1'}</span>
    </div>}
    {lossMode ? <div className="loss-output">
      <div className="row metrics">
        <span>ℓ ≈ −ln({probabilities[target].toPrecision(6)})</span><strong>{fmt(loss)}</strong>
      </div>
      <LossCurve p={probabilities[target]} loss={loss} color={colors[target]} en={en}/>
      {!guided && <div className="row metrics">
        <span>∑ ∂ℓ / ∂s = {Number(gradient.reduce((a,b)=>a+b,0).toFixed(10))}</span>
        <span>N = 1 · T = 1</span>
      </div>}
    </div> : !guided && <>
      <label className="l4-slider">{en?'Temperature':'温度'} T
        <input type="range" aria-label={en?'Temperature T':'温度 T'} min=".25" max="3" step=".05" value={temp} onChange={e=>setTemp(e.target.valueAsNumber)}/>
        <b>{temp.toFixed(2)}</b>
      </label>
      <div className="row metrics"><span>∑ p = {probabilities.reduce((a,b)=>a+b,0).toFixed(4)}</span>
        <span>p₀ / p₁ = {Number((probabilities[0]/probabilities[1]).toPrecision(5))}</span></div>
    </>}
  </figure>
}
