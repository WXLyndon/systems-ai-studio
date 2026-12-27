import { useContext, useState } from 'react'
import { curves, patterns } from '../../content/cs231n/l3/curves'
import { ClearSelectionContext, useMaterial } from '../StudyItem'
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { descent, optimizers, regularized, schedule, totalSteps, trajectory, type Method, type State } from './model'

function Reset({en,onClick}:{en:boolean; onClick:()=>void}) {
  return <button className="icon" aria-label={en?'Reset':'重置'} onClick={onClick}><RotateCcw size={16}/></button>
}

function Slider({label,value,min,max,step=1,change}:{label:string;value:number;min:number;max:number;step?:number;change:(v:number)=>void}) {
  return <label className="l4-slider">{label}
    <input aria-label={label} type="range" min={min} max={max} step={step} value={value}
      onChange={e=>change(e.target.valueAsNumber)}/>
    <b>{value.toFixed(step===1?0:2)}</b>
  </label>
}

function Scrub({en,t,min=0,max=totalSteps,change}:{en:boolean;t:number;min?:number;max?:number;change:(t:number)=>void}) {
  return <div className="scrub">
    <button className="icon" aria-label={en?'Step back':'上一步'} disabled={t===min} onClick={()=>change(t-1)}><ChevronLeft/></button>
    <Slider label={en?'Step':'步数'} value={t} min={min} max={max} change={change}/>
    <button className="icon" aria-label={en?'Step forward':'下一步'} disabled={t===max} onClick={()=>change(t+1)}><ChevronRight/></button>
  </div>
}

export function Penalty({en}:{en:boolean}) {
  const [a,setA]=useState(1)
  const [lambda,setLambda]=useState(.1)
  const {data,penalty,total}=regularized(a,lambda)
  useMaterial(`J = data loss + λ(3a²+2)/2, a=${a}, λ=${lambda}, J=${total.toFixed(6)}`)
  return <figure className="l4-board opt-board penalty">
    <div className="row">
      <strong>{en?'Regularized objective':'带正则项的目标函数'}</strong>
      <Reset en={en} onClick={()=>{setA(1);setLambda(.1)}}/>
    </div>
    <div className="penalty-grid">
      <div className="weight-grid">
        <span>W</span>
        {[a,a,a,1,0,-1].map((n,i)=><b key={i} className={i<3?'shared':''}>{n.toFixed(1)}</b>)}
      </div>
      <div className="loss-parts">
        <div className="row"><span>{en?'Data loss':'数据损失'}</span><b>{data.toFixed(6)}</b></div>
        <div className="row"><span>{en?'L2 penalty':'L2 惩罚项'}</span><b>+ {penalty.toFixed(6)}</b></div>
        <div className="row"><span>{en?'Total J':'总目标 J'}</span><b>{total.toFixed(6)}</b></div>
      </div>
    </div>
    <div className="penalty-bar" aria-hidden="true">
      <i style={{width:100*data/3+'%'}}/><i style={{width:100*penalty/3+'%'}}/>
    </div>
    <Slider label={en?'Shared a':'共享权重 a'} value={a} min={-1.5} max={1.5} step={.1} change={setA}/>
    <Slider label={en?'Strength λ':'正则强度 λ'} value={lambda} min={0} max={.4} step={.01} change={setLambda}/>
  </figure>
}

// All curves use the same axes within a comparison. The highlighted circle is the selected update.
function Series({values,other,name,min,max,start,t}:{values:number[];other?:number[];name:string;min:number;max:number;start:number;t:number}) {
  const x=(i:number)=>60+424*i/(values.length-1)
  const y=(v:number)=>20+152*(max-v)/(max-min)
  const points=(arr:number[])=>arr.map((v,i)=>`${x(i)},${y(v)}`).join(' ')
  const j=t-start
  return <svg className="series" viewBox="0 0 510 202" role="img" aria-label={`${name}(${t}) = ${values[j].toFixed(4)}`}>
    {[min,(min+max)/2,max].map(v=><g key={v}>
      <path d={`M60 ${y(v)}H484`} stroke={v===0?'#697684':'#334253'}/>
      <text x="52" y={y(v)+5} textAnchor="end">{Number(v.toFixed(3))}</text>
    </g>)}
    {values.map((_,i)=>i===0 || (i+start)%4===0?<text key={i} x={x(i)} y="193" textAnchor="middle">{i+start}</text>:null)}
    {other && <polyline points={points(other)} className="reference-line"/>}
    <path d={`M${x(j)} 12V172`} stroke="#a5afc5" strokeDasharray="3 4"/>
    <polyline points={points(values)} className="main-line"/>
    {other && <circle cx={x(j)} cy={y(other[j])} r="8" stroke="#6edcc5" strokeWidth="2" fill="none"/>}
    {values.map((v,i)=><circle key={i} cx={x(i)} cy={y(v)} r={i===j?6:3} fill="#ff9a6a" stroke={i===j?'white':'none'} strokeWidth="2"/>)}
  </svg>
}

export function Descent({en,mini=false}:{en:boolean;mini?:boolean}) {
  const [rate,setRate]=useState(.1)
  const [single,setSingle]=useState(mini)
  const [t,setT]=useState(mini?2:1)
  const [start,setStart]=useState(mini?0:3)
  const path=descent(rate,single,start)
  useMaterial(`w ← w − 2η(w − target). ${single?"Alternating targets +1, −1":"Full batch, target 0"}. w₀=${start}, η=${rate}, step=${t}, w=${path[t].toFixed(5)}`)
  const full=descent(rate,false,start)
  const bound=Math.ceil(Math.max(1,...path.map(Math.abs),...full.map(Math.abs)))
  return <figure className="l4-board opt-board descent">
    <div className="row">
      <div className="l4-switch">
        <button aria-pressed={!single} onClick={()=>setSingle(false)}>{en?'Full batch':'全批量'}</button>
        <button aria-pressed={single} onClick={()=>setSingle(true)}>{en?'Alternate ±1':'交替取 ±1'}</button>
      </div>
      <Reset en={en} onClick={()=>{setT(mini?2:1);setRate(.1);setSingle(mini);setStart(mini?0:3)}}/>
    </div>
    <div className="row trace-label"><span>{en?'Weight vs. step':'权重随步数变化'}</span>
      {single && <span className="reference-key">{en?'Full batch':'全批量'}</span>}
    </div>
    <Series values={path} name="w" min={-bound} max={bound} start={0} t={t} other={single?full:undefined}/>
    <div className="row metrics">
      <span>w({t}) = {path[t].toFixed(4)}</span>
      <span>w² = {(path[t]**2).toFixed(4)}</span>
    </div>
    <Slider label={en?'Initial w':'初始权重'} min={-3} max={3} value={start} change={setStart}/>
    <Slider label={en?'Learning rate':'学习率'} min={0} max={1.2} value={rate} step={.05} change={setRate}/>
    <Scrub en={en} max={path.length-1} t={t} change={setT}/>
    {single && <small>{en?'w² is the full loss minus its minimum of 1. The first target is +1.':'w² 是全批损失减去最低值 1。第一个目标是 +1。'}</small>}
  </figure>
}

export function Valley({en,initial='Momentum'}:{en:boolean;initial?:Method}) {
  const [method,setMethod]=useState<Method>(initial)
  const [rate,setRate]=useState(.1)
  const [t,setT]=useState(2)
  const path=trajectory(method,rate)
  const reference=trajectory('SGD',rate)
  const point=path[t]
  useMaterial(`${method} vs SGD, η=${rate}, step=${t}, u=${point.u.toFixed(4)}, v=${point.v.toFixed(4)}`)
  const sx=(u:number)=>260+62*u
  const sy=(v:number)=>146-53*v
  const coords=(series:State[])=>series.slice(0,t+1).map(p=>`${sx(p.u)},${sy(p.v)}`).join(' ')
  return <figure className="l4-board opt-board valley">
    <div className="row">
      <div className="l4-switch">
        {optimizers.map(alg=><button key={alg} aria-pressed={method===alg} onClick={()=>setMethod(alg)}>{alg}</button>)}
      </div>
      <Reset en={en} onClick={()=>{setMethod(initial);setRate(.1);setT(2)}}/>
    </div>
    <div className="row trace-label"><span>{method} · η = {rate.toFixed(2)}</span>
      {method!=='SGD' && <span className="reference-key">SGD</span>}
    </div>
    <svg className="contour" role="img" viewBox="0 0 520 292" aria-label={`${method} · (${point.u.toFixed(4)}, ${point.v.toFixed(4)})`}>
      {[32,24,18,12,8,4,2,1,.4,.1].map(c=>
        <ellipse key={c} cx="260" cy="146" rx={62*Math.sqrt(2*c)} ry={53*Math.sqrt(2*c/10)}
          stroke="#477287" strokeOpacity=".6" fill="#3ea9b3" fillOpacity=".043"/>)}
      <path d="M12 146H507M260 14V279" stroke="#99b4cb" strokeOpacity=".65"/>
      <text x="499" y="138">u</text><text x="269" y="23">v</text>
      {[-3,-2,-1,1,2,3].map(i=><text key={i} x={sx(i)} y="166" textAnchor="middle">{i}</text>)}
      {[-2,-1,1,2].map(i=><text key={i} x="249" y={sy(i)+5} textAnchor="end">{i}</text>)}
      <circle cx="260" cy="146" r="5" fill="#50edc1"/>
      {method!=='SGD' && <polyline points={coords(reference)} className="reference-line"/>}
      {method!=='SGD' && <circle cx={sx(reference[t].u)} cy={sy(reference[t].v)} r="6" stroke="#78e2c9" strokeWidth="2" fill="#133337"/>}
      <polyline points={coords(path)} className="main-line"/>
      {path.slice(0,t+1).map((p,i)=><circle key={i} cx={sx(p.u)} cy={sy(p.v)} r={i===t?6:3.3} fill="#ff9969" stroke={i===t?'white':'none'} strokeWidth="2"/>)}
      <text x={sx(3)} y={sy(2)-12} textAnchor="middle">(3, 2)</text>
    </svg>
    <div className="row metrics"><span>({point.u.toFixed(4)}, {point.v.toFixed(4)})</span><span>J = {point.loss.toFixed(5)}</span></div>
    <Slider label={en?'Learning rate':'学习率'} min={.01} max={.19} step={.01} value={rate} change={setRate}/>
    <Scrub en={en} t={t} change={setT}/>
    <small>{en?'Contours show equal loss. Mint marks the minimum.':'同一条椭圆上的损失相等，绿色点是最低点。'} {method==='AdamW'?'λ = 0.1':''}</small>
  </figure>
}

export function Schedule({en}:{en:boolean}) {
  const [t,setT]=useState(12)
  const [warmup,setWarmup]=useState(4)
  const [peak,setPeak]=useState(.1)
  const values=Array.from({length:totalSteps},(_,i)=>schedule(i+1,warmup,peak,.01))
  useMaterial(`Warmup + cosine, warmup=${warmup}, peak=${peak}, step=${t}/${totalSteps}, η=${values[t-1].toFixed(5)}`)
  return <figure className="l4-board opt-board schedule">
    <div className="row">
      <strong>{en?'Linear warmup + cosine':'线性预热与余弦衰减'}</strong>
      <Reset en={en} onClick={()=>{setT(12);setWarmup(4);setPeak(.1)}}/>
    </div>
    <Series values={values} name="η" min={0} max={peak} start={1} t={t}/>
    <div className="row metrics">
      <span>η({t}) = {values[t-1].toFixed(5)}</span>
      <span>{t<=warmup?(en?'Warmup':'预热'):(en?'Decay':'衰减')}</span>
    </div>
    <Slider label={en?'Warmup steps':'预热步数'} min={1} max={12} value={warmup} change={setWarmup}/>
    <Slider label={en?'Peak rate':'峰值学习率'} min={.02} max={.2} value={peak} step={.01} change={setPeak}/>
    <Scrub en={en} t={t} min={1} change={setT}/>
  </figure>
}

export function Diagnosis({en}:{en:boolean}) {
  const clearSelection=useContext(ClearSelectionContext)
  const [run,setRun]=useState(0)
  const [step,setStep]=useState(0)
  const [guess,setGuess]=useState<string>()
  const {train,validation,pattern,next}=curves[run]
  const best=validation.indexOf(Math.min(...validation))
  const gap=(validation[step]-train[step]).toFixed(2)
  const example=String.fromCharCode(65+run)
  const lang=en?0:1
  function select(i:number) {
    clearSelection()
    setRun(i)
    setStep(0)
    setGuess(undefined)
  }
  useMaterial(`Synthetic three-class cross-entropy, no penalty. Run ${example}, step ${step}. Train=[${train}], validation=[${validation}], gap (val − train)=${gap}.${guess?` ${patterns[pattern][lang]}. ${next[lang]}`:''}`)
  return <figure className="l4-board opt-board diagnosis">
    <div className="row">
      <strong>{en?'Read the curves':'训练曲线诊断'}</strong>
      <Reset en={en} onClick={()=>select(0)}/>
    </div>
    <small>{en?'Four synthetic runs · three-class cross-entropy, no penalty. Gap = validation − train. Find the lowest validation point.':
      '四组模拟数据 · 三分类交叉熵，两边均去掉正则项。差值 = 验证损失 − 训练损失。找出验证损失最低的点。'}</small>
    <div className="l4-switch">{curves.map((_,i)=>
      <button key={i} aria-pressed={run===i} onClick={()=>select(i)}>{en?'Run ':'组 '}{String.fromCharCode(65+i)}</button>)}</div>
    <Series values={train} other={validation} name={en?'Train':'训练'} min={0}
      max={Math.ceil(Math.max(...train,...validation)*2)/2} start={0} t={step}/>
    <div className="row trace-label">
      <span>{en?'Train':'训练'} {train[step].toFixed(2)}</span>
      <span className="reference-key">{en?'Validation':'验证'} {validation[step].toFixed(2)}</span>
      <span>{en?'Gap':'差值'} {gap}</span>
    </div>
    <Scrub en={en} t={step} max={train.length-1} change={value=>{clearSelection();setStep(value)}}/>
    <small>{en?'Which pattern best fits the whole run?':'完整曲线最符合哪一种情况？'}</small>
    <div className="l4-switch">{Object.entries(patterns).map(([key,label])=>
      <button key={key} aria-pressed={guess===key} onClick={()=>{clearSelection();setGuess(key)}}>{label[lang]}</button>)}</div>
    <div aria-live="polite">{guess && <div className="diagnosis-feedback">
      <strong>{guess===pattern?(en?'Correct':'判断正确'):(en?'Look again':'再对照曲线')} · {patterns[pattern][lang]}</strong>
      <div>{en?'First validation minimum at step ':'验证损失首次触底于第 '}{best}{en?'':' 步'} ({validation[best].toFixed(2)})</div>
      {next[lang]}
    </div>}</div>
  </figure>
}
