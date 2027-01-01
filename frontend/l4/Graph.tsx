import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useDynamicExample } from '../StudyItem'
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react'
import type { Pair } from '../../content/cs231n/lessons'
import type { Language } from '../journal'
import { Parallel } from '../lessonUI'
import { check, defaults, reverse, scalar, type Inputs } from './model'

type Node = keyof ReturnType<typeof scalar>
type Step = { caption:Pair; active:Node[]; equation:string; backward?:boolean }
const keys = ['x','y','z'] as const
function stepsFor(input: Inputs, skip: boolean): Step[] {
  const {x,y,z,q,m,f} = scalar(input,skip)
  const finish = skip?'m':'f'
  const steps: Step[] = [
    {active:['x','y','z'],equation:skip?'f = (x + y) × z + x':'f = (x + y) × z',
      caption:['Set the inputs. Predict the sign of the output, then take one step.', '调节输入，先猜输出的符号，再走一步。']},
    {active:['q'],equation:`q = ${x} + (${y}) = ${q}`,caption:['Add x and y. Cache q for the multiplication gradient.', '先把 x 和 y 相加，存下 q，求乘法的梯度时会用到它。']},
    {active:[finish],equation:`${finish} = ${q} × (${z}) = ${m}`,caption:['Multiply by z. Keep both factors for the reverse pass.', '乘以 z。反向传播需要用到这两个因子。']},
  ]
  if (skip) steps.push({active:['f'],equation:`f = ${m} + (${x}) = ${f}`,
    caption:['Reuse x through the shortcut. It now influences f along two paths.', '捷径再次使用 x。现在有两条路径会把 x 的影响传给 f。']})
  steps.push({active:['f'],backward:true,equation:'∂f/∂f = 1',
    caption:['Seed the output with one. The output increases by one per unit increase in itself.', '从输出端的 1 开始。输出对自身的导数为 1。']})
  if (skip) steps.push({active:['m','x'],backward:true,equation:'∂f/∂m = 1     (∂f/∂x)direct = 1',
    caption:['Addition sends one to each input. The shortcut gives x a partial contribution. The other path is still pending.', '加法给两个输入各传回 1。此时 x 只收到捷径的一份贡献，还有另一条路径没有算完。']})
  steps.push({active:['q','z'],backward:true,equation:`∂f/∂q = 1 × (${z})     ∂f/∂z = 1 × (${q})`,
    caption:['At the product, each gradient is scaled by the other factor. Read the cached values from the forward pass.', '经过乘法节点时，每个梯度都要乘上另一个因子。用的是前向传播存下的值。']})
  steps.push({active:['x','y'],backward:true,equation:`∂f/∂x = ${z}${skip?' + 1':''} = ${z+Number(skip)}     ∂f/∂y = ${z}`,
    caption:skip?['Add both contributions at x. Try z = −1 and repeat. The two paths cancel.', '把 x 收到的两份梯度加起来。试试设 z = −1 再走一遍，两条路径会抵消。']:
      ['Both inputs receive the full gradient of q. Compare the results with central differences below.', '两个输入都收到 q 的完整梯度。用下方的中心差分核对结果。']})
  return steps
}

function Diagram({input,skip,step,steps}: {input:Inputs;skip:boolean;step:number;steps:Step[]}) {
  const id = useId()
  const svg = useRef<SVGSVGElement>(null)
  const [compact,setCompact] = useState(false)
  useLayoutEffect(()=>{
    const container = svg.current!.parentElement!
    const measure = ()=>setCompact(container.clientWidth < 450)
    const monitor = new ResizeObserver(measure)
    measure()
    monitor.observe(container)
    return ()=>monitor.disconnect()
  },[])
  const v = scalar(input,skip)
  const g = reverse(input,skip)
  const current = steps[step]
  const product = skip?'m':'f'
  const locations: [Node, number, number][] = compact
    ? [['x',70,44],['y',220,44],['q',176,155],['z',330,155],[product,253,271]]
    : [['x',61,81],['y',61,196],['q',231,82],['z',231,196],[product,401,137]]
  if (skip) locations.push(compact?['f',70,271]:['f',568,137])
  const edges: [Node,Node,string][] = compact ? [
    ['x','q','M105 82 L144 114'],['y','q','M213 82 L196 113'],
    ['q',product,'M187 193 L232 229'],['z',product,'M320 193 L276 229'],
  ] : [
    ['x','q','M112 81 H172'],['y','q','M112 196 C145 196 140 97 172 97'],
    ['q',product,'M282 82 C318 82 310 123 342 123'],
    ['z',product,'M282 196 C318 196 310 151 342 151'],
  ]
  if (skip) edges.push(
    ['x','f',compact?'M70 82 V227':'M61 43 V20 Q61 10 73 10 H556 Q568 10 568 21 V92'],
    ['m','f',compact?'M200 271 H126':'M452 137 H509'])
  const passed = steps.slice(0,step+1)
  const active = current.active
  const highlight = current.backward?'#ff9868':'#53ddc2'
  return <svg ref={svg} className="trace" viewBox={compact?'0 0 390 315':skip?'0 0 630 245':'0 20 462 222'} role="img" aria-label={current.equation}>
    <defs>
      {['#566174',highlight].map((c,i)=><marker key={i} id={`${id}-dir${i}`} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto-start-reverse">
        <path d="M0 0L6 3L0 6Z" fill={c}/>
      </marker>)}
    </defs>
    {edges.map(([from,to,path])=>{
      const lit = current.backward ? active.includes(from) && steps[step-1].active.includes(to) : active.includes(to)
      const marker = `url(#${id}-dir${Number(lit)})`
      return <path key={from+to} d={path} fill="none" stroke={lit?highlight:'#566174'} strokeWidth={lit?2.7:1.7}
        markerStart={current.backward?marker:undefined} markerEnd={current.backward?undefined:marker}/>
    })}
    {locations.map(([node,x,y])=>{
      const visible = passed.some(s=>!s.backward && s.active.includes(node))
      const grad = passed.some(s=>s.backward && s.active.includes(node))
      const partial = node==='x' && skip && step<steps.length-1 && grad
      const bright = active.includes(node)
      return <g key={node} data-node={node} transform={`translate(${x} ${y})`} textAnchor="middle">
        <rect x="-50" y="-35" width="100" height="70" rx="12" fill={bright?(current.backward?'#35251f':'#113330'):'#191e29'} stroke={bright?highlight:'#364051'} strokeWidth="1.5"/>
        <text y="-6" fill={visible?'#ecf1fc':'#959fb2'} fontSize="16" fontWeight="600">{node} = {visible?v[node]:'?'}</text>
        <text y="19" fill={grad?'#ffad7c':'#8491a6'} fontSize="14">{partial?'∂f/∂x ↤ +1':`∂f/∂${node} = ${grad?g[node]:'?'}`}</text>
      </g>
    })}
  </svg>
}

export function Graph({language}: {language:Language}) {
  const [input,setInput] = useState(defaults)
  const [skip,setSkip] = useState(false)
  const [step,setStep] = useState(0)
  const [play,setPlay] = useState(false)
  const en = language==='en'
  const steps = stepsFor(input,skip)
  const current = steps[step]
  const last = steps.length-1
  const example=useDynamicExample(`${steps[0].equation}, x=${input.x}, y=${input.y}, z=${input.z}. Step ${step+1}/${steps.length}: ${current.equation}\n${current.caption.join("\n")}`)
  function seek(n:number) {setPlay(false);setStep(n)}
  useEffect(()=>{
    if (!play) return
    if (step===last) {setPlay(false);return}
    const id = setTimeout(()=>setStep(step+1),2300)
    return ()=>clearTimeout(id)
  },[play,step,last])
  return <div data-example={example}>
    <section className="l4-board trace-board">
      <div className="row">
        <div className="l4-switch">
          {[false,true].map(s=><button key={String(s)} aria-pressed={skip===s}
            onClick={()=>{seek(0);setSkip(s)}}>{s?'(x + y)z + x':'(x + y)z'}</button>)}
        </div>
        <button className="icon" aria-label={en?'Reset graph':'重置计算图'} title={en?'Reset graph':'重置计算图'}
          onClick={()=>{seek(0);setInput(defaults);setSkip(false)}}><RotateCcw/></button>
      </div>
      <div className="variables">{keys.map(k=><label className="l4-slider" key={k}>{k}
        <input type="range" aria-label={k} min="-8" max="8" step="1" value={input[k]}
          onChange={e=>{setPlay(false);setInput({...input,[k]:+e.target.value})}}/><b>{input[k]}</b>
      </label>)}</div>
      <div className="graph-scroll">
        <Diagram input={input} skip={skip} step={step} steps={steps}/>
      </div>
      <div className="timeline">
        {steps.map((s,i)=><button key={i} aria-label={`${en?'Step':'步骤'} ${i+1}`} aria-current={i===step?'step':undefined}
          className={(s.backward?'reverse ':'')+(i<=step?'reached':'')} onClick={()=>seek(i)}/>)}
      </div>
      <div className="trace-controls row">
        <b style={{color:current.backward?'var(--accent)':'var(--mint)'}}>{current.backward?(en?'Backward':'反向传播'):(en?'Forward':'前向传播')}　{step+1}/{last+1}</b>
        <div>
          <button className="icon" aria-disabled={step===0} aria-label={en?'Step back':'上一步'} onClick={()=>{if(step)seek(step-1)}}><ChevronLeft/></button>
          <button className="secondary" onClick={()=>{if(step===last)setStep(0);setPlay(!play)}}>
            {play?<Pause/>:<Play/>}{play?(en?'Pause':'暂停'):(en?'Play':'播放')}
          </button>
          <button className="primary" onClick={()=>seek(step===last?0:step+1)}>
            {step===last?(en?'Replay':'重来'):(en?'Next':'下一步')}<ChevronRight/>
          </button>
        </div>
      </div>
      <div className="trace-explain" aria-live="polite">
        <code>{current.equation}</code>
        <Parallel text={current.caption} language={language}/>
      </div>
    </section>
    {step===last && <div className="gradient-table">
      <h3>{en?'Central difference':'中心差分核对'} · h = 10⁻⁵</h3>
      <table>
        <thead><tr><th></th><th>{en?'Analytic':'解析梯度'}</th><th>{en?'Numeric':'数值梯度'}</th><th>{en?'Abs. error':'绝对误差'}</th></tr></thead>
        <tbody>{keys.map(k=>{
          const {numeric,analytic,error} = check(input,skip,k,1e-5)
          return <tr key={k}><th>{k}</th><td>{analytic}</td><td>{numeric.toFixed(5)}</td><td>{error.toExponential(2)}</td></tr>
        })}</tbody>
      </table>
    </div>}
  </div>
}
