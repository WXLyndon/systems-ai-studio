import { useId, useState } from 'react'
import { useDynamicExample } from './StudyItem'
import { distribution, initialWeight, linear } from './l2/model'
import { Cat, Dog, Plane, RotateCcw, Move } from 'lucide-react'

const classes = [
  { name: '猫', en: 'Cat', icon: Cat, color: '#72aaff', center: [104, 83] },
  { name: '飞机', en: 'Plane', icon: Plane, color: '#43dbc0', center: [344, 86] },
  { name: '狗', en: 'Dog', icon: Dog, color: '#ff925e', center: [221, 188] },
]
const start = { x: 154, y: 104 }
const clamp = (n: number, max: number) => Math.max(12, Math.min(n, max - 12))

// Deterministic toy samples keep the feature plane stable while the query moves.
function makePoints() {
  let seed = 42
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const jitter = () => (random() + random() + random() - 1.5)
  return classes.flatMap(({color, center: [x, y]}, i) =>
    Array.from({ length: 32 }, () => ({
      cx: clamp(x + jitter()*94, 440), cy: clamp(y + jitter()*(i === 2 ? 45 : 61), 240),
      r: random()*1.35 + 2.7, color,
    })))
}
const samples = makePoints()

export function Classifier({ english, details = false }: { english: boolean; details?: boolean }) {
  const id = useId()
  const [point, setPoint] = useState(start)
  const [weight, setWeight] = useState(initialWeight)
  const [bias, setBias] = useState(0)
  const {scores, x, y, zones, edges} = linear(point,weight,bias)
  const probabilities = distribution(scores,0).probabilities.map(p=>100*p)
  const best = scores.indexOf(Math.max(...scores))
  const example=useDynamicExample(`Linear s=Wx+b. Compare the boundaries. x=[${x.toFixed(2)}, ${y.toFixed(2)}], w₁=${weight}, b=${bias}, scores=[${scores.map(s=>s.toFixed(2)).join(", ")}]`)
  const label = english ? 'Move the white point' : '拖动白点，观察分类变化'
  const reset = english ? 'Reset' : '重置'
  function move(e: React.PointerEvent<SVGSVGElement>) {
    const inverse = e.currentTarget.getScreenCTM()?.inverse()
    if (!inverse) return
    const p = new DOMPoint(e.clientX,e.clientY).matrixTransform(inverse)
    setPoint({ x: clamp(p.x,440), y: clamp(p.y,240) })
  }
  return <div className="linear-plot" data-example={example}>
  <figure className="classifier">
    <svg className="plane" viewBox="0 0 440 240" preserveAspectRatio="none"
      aria-label={english ? 'Feature plane. Move with the arrow keys.' : '特征平面，可用方向键移动样本'} role="group" tabIndex={0}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); move(e) }}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e) }}
      onKeyDown={e => {
        if (!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key)) return
        e.preventDefault()
        setPoint({ x: clamp(point.x + (e.key === 'ArrowLeft' ? -6 : e.key === 'ArrowRight' ? 6 : 0),440),
          y: clamp(point.y + (e.key === 'ArrowUp' ? -6 : e.key === 'ArrowDown' ? 6 : 0),240) })
      }}>
      <defs>
        <pattern id={`${id}-grid`} width="22" height="20" patternUnits="userSpaceOnUse">
          <path d="M22 0H0V20" stroke="#bdcff4" opacity=".15" fill="none"/>
        </pattern>
        {classes.map(({ color, center }, i) => <radialGradient key={color} id={`${id}-region${i}`}
          gradientUnits="userSpaceOnUse" cx={center[0]} cy={center[1]} r="175">
          <stop stopColor={color} stopOpacity=".24"/><stop offset="1" stopColor={color} stopOpacity=".045"/>
        </radialGradient>)}
      </defs>
      {zones.map((pts,i) => <polygon key={i} points={pts} fill={`url(#${id}-region${i})`}/>)}
      <rect width="440" height="240" fill={`url(#${id}-grid)`}/>
      <path d={edges} stroke="#cbd3df" strokeDasharray="5 5" opacity=".69" strokeWidth="1.3" fill="none"/>
      {samples.map(({color, r, cx, cy},i) => <g key={i} fill={color}>
        <circle cx={cx} cy={cy} r={r+2.6} opacity=".11"/>
        <circle cx={cx} cy={cy} r={r} stroke="#fff" strokeOpacity=".36" strokeWidth=".6"/>
      </g>)}
      <g transform={`translate(${point.x},${point.y})`}>
        <circle r="18" fill="white" opacity=".14"/><circle r="11.5" stroke="white" strokeWidth="1.6" fill="#141928"/>
        <circle r="5.5" fill="white"/>
      </g>
    </svg>
    <figcaption>
      <div className="prob-title">{english ? 'Class probabilities' : '类别概率'}<button title={reset} aria-label={reset} onClick={() => {setPoint(start); setWeight(initialWeight); setBias(0)}}><RotateCcw size={14}/></button></div>
      {classes.map(({name,en,icon: Icon,color},i) => <div className="prob" key={name}>
        <div><Icon size={15} style={{color}}/>{english ? en : name}
          {details && <small>s = {scores[i].toFixed(2)}</small>}
          <b style={best === i ? {color} : undefined}>{probabilities[i].toFixed(1)}%</b></div>
        <span><i style={{width: probabilities[i]+'%',backgroundColor:color}}/></span>
      </div>)}
      <small><Move size={13}/>{label}</small>
    </figcaption>
  </figure>
  {details && <div className="linear-controls">
    <div className="row metrics">
      <span>x = [{x.toFixed(2)}, {y.toFixed(2)}]</span>
      <span>s = [{scores.map(s=>s.toFixed(2)).join(', ')}]</span>
    </div>
    <label className="l4-slider">{english?'Cat weight':'猫的权重'} w₁
      <input type="range" aria-label={english?'Cat weight w₁':'猫的权重 w₁'} min="-2" max="-0.4" step="0.05" value={weight} onChange={e=>setWeight(e.target.valueAsNumber)}/>
      <b>{weight.toFixed(2)}</b>
    </label>
    <label className="l4-slider">{english?'Cat bias':'猫的偏置'} b
      <input type="range" aria-label={english?'Cat bias b':'猫的偏置 b'} min="-0.7" max="0.7" step="0.05" value={bias} onChange={e=>setBias(e.target.valueAsNumber)}/>
      <b>{bias.toFixed(2)}</b>
    </label>
  </div>}
  </div>
}
