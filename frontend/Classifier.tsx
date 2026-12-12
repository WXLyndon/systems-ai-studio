import { useState } from 'react'
import { Cat, Dog, Plane, RotateCcw, Move } from 'lucide-react'

const classes = [
  { name: '猫', en: 'Cat', icon: Cat, color: '#72aaff', wx: -1.4, wy: 0.8, center: [104, 83] },
  { name: '飞机', en: 'Plane', icon: Plane, color: '#43dbc0', wx: 1.35, wy: 0.65, center: [344, 86] },
  { name: '狗', en: 'Dog', icon: Dog, color: '#ff925e', wx: 0, wy: -1.5, center: [221, 188] },
]
const origin = [220, 110]
const start = { x: 154, y: 104 }
const clamp = (n: number, max: number) => Math.max(12, Math.min(n, max - 12))

// For each pair the boundary satisfies (wi − wj) · (x − origin) = 0.
const [a, b, c] = classes
const topX = origin[0] - origin[1] * (a.wy - b.wy) / (a.wx - b.wx)
const bottomY = (item: typeof a, x: number) =>
  origin[1] + (x - origin[0]) * (item.wx - c.wx) / (item.wy - c.wy)
const junction = '220,110'
const top = `${topX},0`, left = `0,${bottomY(a,0)}`, right = `440,${bottomY(b,440)}`
const zones = [
  `0,0 ${top} ${junction} ${left}`,
  `${top} 440,0 ${right} ${junction}`,
  `${left} ${junction} ${right} 440,240 0,240`,
]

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
  const [point, setPoint] = useState(start)
  const scores = classes.map(k => (k.wx*(point.x-origin[0]) + k.wy*(origin[1]-point.y))/95)
  const maximum = Math.max(...scores)
  const exp = scores.map(n => Math.exp(n - maximum))
  const probabilities = exp.map(v => 100 * v / exp.reduce((sum, n) => sum+n, 0))
  const best = scores.indexOf(maximum)
  const label = english ? 'Move the white point' : '拖动白点，观察分类变化'
  const reset = english ? 'Reset' : '重置'
  function move(e: React.PointerEvent<SVGSVGElement>) {
    const inverse = e.currentTarget.getScreenCTM()?.inverse()
    if (!inverse) return
    const p = new DOMPoint(e.clientX,e.clientY).matrixTransform(inverse)
    setPoint({ x: clamp(p.x,440), y: clamp(p.y,240) })
  }
  return <figure className="classifier">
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
        <pattern id="grid" width="22" height="20" patternUnits="userSpaceOnUse">
          <path d="M22 0H0V20" stroke="#bdcff4" opacity=".15" fill="none"/>
        </pattern>
        {classes.map(({ color, center }, i) => <radialGradient key={color} id={`region${i}`}
          gradientUnits="userSpaceOnUse" cx={center[0]} cy={center[1]} r="175">
          <stop stopColor={color} stopOpacity=".24"/><stop offset="1" stopColor={color} stopOpacity=".045"/>
        </radialGradient>)}
      </defs>
      {zones.map((pts,i) => <polygon key={i} points={pts} fill={`url(#region${i})`}/>)}
      <rect width="440" height="240" fill="url(#grid)"/>
      <path d={`M${top} L${junction} L${left} M${junction} L${right}`} stroke="#cbd3df" strokeDasharray="5 5" opacity=".69" strokeWidth="1.3" fill="none"/>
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
      <div className="prob-title">{english ? 'Class probabilities' : '类别概率'}<button title={reset} aria-label={reset} onClick={() => setPoint(start)}><RotateCcw size={14}/></button></div>
      {classes.map(({name,en,icon: Icon,color},i) => <div className="prob" key={name}>
        <div><Icon size={15} style={{color}}/>{english ? en : name}
          {details && <small>s = {scores[i].toFixed(2)}</small>}
          <b style={best === i ? {color} : undefined}>{probabilities[i].toFixed(1)}%</b></div>
        <span><i style={{width: probabilities[i]+'%',backgroundColor:color}}/></span>
      </div>)}
      <small><Move size={13}/>{label}</small>
    </figcaption>
  </figure>
}
