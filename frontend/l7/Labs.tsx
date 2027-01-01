import { useState } from 'react'
import { useDynamicExample } from '../StudyItem'
import { Bars, Slider, Switch, type Experiment } from '../StudyChapter'
import { backwardTrace, captionMetrics, embeddingGradient, memory, unroll } from './model'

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
  const example=useDynamicExample('a dog runs, h₀=0.5, h = tanh(w h_prev + x), w='+w+', x=['+x+', -0.1, 0.3]\n'+result)
  return <div data-example={example}>
    <div className="study-cells">{['a','dog','runs'].map((token,i)=><div key={token}>
      <small>ID {i+1} · {token}</small>x = {[x,-.1,.3][i]}
    </div>)}</div>
    <Trace values={h} label="h"/>
    <Slider label="w" value={w} set={setW} min={-2} max={2} step={.1}/>
    <Slider label="x₁" value={x} set={setX} min={-1} max={1} step={.1}/>
    <output>{en?'Inputs':'输入'} = [{x}, −0.1, 0.3]<br/>{result}</output>
  </div>
}

function Targets({en}:{en:boolean}) {
  const [padding,setPad]=useState(1)
  const [same,setSame]=useState(0)
  const words=['a','dog','runs','EOS']
  const input=['BOS',...words,...Array(padding-1).fill('PAD')]
  const targets=[...words,...Array(padding).fill('PAD')]
  const labels=same?input:targets
  const count=targets.filter(t=>t!=='PAD').length
  const example=useDynamicExample('Inputs '+input.join(' ')+' → targets '+labels.join(' ')+
    '; mask based on valid next targets, N='+count+', aligned='+!same)
  return <div data-example={example}>
    <Switch choices={en?['Next token','Copy input (bug)']:['预测下一词','照抄输入（错误）']} index={same} set={setSame}/>
    <Slider label="PAD" value={padding} set={setPad} min={1} max={3}/>
    <table className="token-grid"><tbody>{[input,labels].map((row,r)=><tr key={r}>
      <th scope="row">{(en?['In','Aim']:['输入','目标'])[r]}</th>
      {row.map((word,i)=><td key={i} className={i>=count?'ignored':same?'mismatch':''}>{word}</td>)}
    </tr>)}</tbody></table>
    <output>{en?'Scored positions':'计分位置'} = {count} / {input.length} · {same
      ? (en?'Same word in each scored column. The model can copy.':'计分列上下相同，模型可以靠复制得分。')
      : (en?'dog → runs · runs → EOS. Ignore gray columns.':'dog → runs，runs → EOS。灰色列跳过。')}</output>
  </div>
}

function Backward({en}:{en:boolean}) {
  const [steps,setSteps]=useState(1)
  const [w,setW]=useState(.8)
  const trace=backwardTrace(w,.5,[.2,-.1,.3],1).reverse()
  const terms=trace.slice(0,steps).map(s=>s.contribution)
  const sum=terms.reduce((a,b)=>a+b)
  const result=steps===1?String(fmt(sum)):terms.map(v=>'('+fmt(v)+')').join(' + ')+' ≈ '+fmt(sum)
  const {t,previous,state,gradient,slope,contribution}=trace[steps-1]
  const sub='₀₁₂₃'
  const h='h'+sub[t], prev='h'+sub[t-1]
  const incoming=t===3?'h₃ − 1':'∂L/∂h'+sub[t+1]+' × (1 − h'+sub[t+1]+'²) × w'
  const product=fmt(gradient)+' × '+fmt(slope)+' × '+fmt(previous)+' ≈ '+fmt(contribution)
  const example=useDynamicExample('h=tanh('+w+' h_prev + x), h₀=0.5, x=[0.2,-0.1,0.3], L=(h₃−1)²/2. Backward contributions from t=3 to t='+t+': '+result+
    '\n∂L/∂'+h+' = '+incoming+'. Contribution to w at t='+t+': '+product)
  return <div data-example={example}>
    <p className="guide">h₀ = 0.5 · x = [0.2, −0.1, 0.3] · L = (h₃ − 1)² / 2</p>
    <Slider label="w" value={w} set={setW} min={-2} max={2} step={.1}/>
    <Switch choices={['3','3 → 2','3 → 2 → 1']} index={steps-1} set={i=>setSteps(i+1)}/>
    <div className="backward-path">{trace.map((s,i)=><div key={s.t} aria-current={s.t===t?'step':undefined}>
      <small>{['runs','dog','a'][i]} · h{sub[s.t]}</small>
      {i<steps?fmt(s.contribution):'…'}
    </div>)}</div>
    <div className="backward-step" aria-live="polite">
      <strong>{en?'Contribution to w at step '+t:'第 '+t+' 步对 w 的贡献'}</strong>
      <p>{en?'Incoming gradient':'传来的梯度'} · {incoming} ≈ {fmt(gradient)}</p>
      <p>{en?'Local tanh slope':'局部斜率'} · 1 − {h}² ≈ 1 − {fmt(state)}² ≈ {fmt(slope)}</p>
      <p>{en?'Previous state':'上一步状态'} · {prev} ≈ {fmt(previous)}</p>
      <code>{product}</code>
      {t>1 && <p>{en?'To reach ':'往前传到 '}{prev}{en?', replace the last factor with':' 时，最后一项换成'} w = {w}{en?'.':'。'}</p>}
    </div>
    <output>{steps===3?'∂L/∂w':(en?'Partial sum':'部分和')} = {result}</output>
  </div>
}

function UpdateGate({en}:{en:boolean}) {
  const [z,setZ]=useState(.75)
  const result=z+' × 1 + '+fmt(1-z)+' × (−1) = '+fmt(2*z-1)
  const example=useDynamicExample('GRU h_prev=1, candidate=−1, h = '+result)
  return <div data-example={example}>
    <Slider label="z" min={0} max={1} step={.05} value={z} set={setZ}/>
    <Bars labels={en?['Old','Candidate']:['旧状态','候选值']} values={[z,1-z]} max={1}/>
    <output>h = {result}</output>
  </div>
}

function Sensitivity() {
  const [w,setW]=useState(1.5)
  const [h,setH]=useState(0)
  const path=unroll(w,h,Array(8).fill(0))
  const values=[1,...path.map(s=>s.sensitivity)]
  const result='h₈ = '+fmt(path[7].h)+' · ∂h₈/∂h₀ = '+fmt(values[8])
  const example=useDynamicExample('h=tanh(w h_prev), w='+w+', h₀='+h+', no input\n'+result)
  return <div data-example={example}>
    <Trace values={values} label="∂hₜ/∂h₀"/>
    <Slider label="w" value={w} set={setW} min={-2} max={2} step={.1}/>
    <Slider label="h₀" value={h} set={setH} min={0} max={1} step={.05}/>
    <output>{result}</output>
  </div>
}

function Gates() {
  const [f,setF]=useState(.9)
  const [i,setI]=useState(0)
  const [o,setO]=useState(.8)
  const path=memory(f,i,o,10)
  const result='c₁₀ = '+fmt(path[9].c)+' · h₁₀ = '+fmt(path[9].h)+' · f¹⁰ = '+fmt(f**10)
  const example=useDynamicExample('c₀=1, c=f c_prev−0.5i, h=o tanh(c), f='+f+', i='+i+', o='+o+'\n'+result)
  return <div data-example={example}>
    <Trace values={[1,...path.map(s=>s.c)]} label="c"/>
    <Slider label="f" value={f} set={setF} min={0} max={1} step={.05}/>
    <Slider label="i" value={i} set={setI} min={0} max={1} step={.05}/>
    <Slider label="o" value={o} set={setO} min={0} max={1} step={.05}/>
    <output>cₜ = f cₜ₋₁ − 0.5 i<br/>{result}</output>
  </div>
}

function Embedding() {
  const [word,choose]=useState(0)
  const [amount,set]=useState(3)
  const {ids,upstream,gradient}=embeddingGradient(word+2,amount)
  const names=['PAD','BOS','dog','EOS']
  const vector=(v:number[])=>'['+v.join(', ')+']'
  const rows=gradient.map((v,i)=>names[i]+' → '+vector(v))
  const example=useDynamicExample('Embedding IDs='+ids+'; dX='+JSON.stringify(upstream)+'; dE='+rows.join(', '))
  return <div data-example={example}>
    <Switch choices={['dog · EOS · dog','dog · EOS · EOS']} index={word} set={choose}/>
    <Slider label="dX[2,0]" min={-4} max={4} value={amount} set={set}/>
    <div className="study-cells">{ids.map((id,t)=><div key={t}><small>{names[id]}</small>{vector(upstream[t])}</div>)}</div>
    <output>dE · {rows.join(' · ')}</output>
  </div>
}

function Perplexity({en}:{en:boolean}) {
  const [margin,set]=useState(4)
  const [current,choose]=useState(0)
  const {mean,ppl,sentenceMean}=captionMetrics(margin,!!current)
  const result='N = 5 · CE = '+fmt(mean)+' · PPL = '+fmt(ppl)
  const example=useDynamicExample('Four classes, next token score='+margin+', others 0. Labels='+(current?'current':'next')+'. '+result+
    '. Valid counts 2 and 3. Incorrect mean of sentence PPLs = '+fmt(sentenceMean))
  return <div data-example={example}>
    <Switch choices={en?['Next token','Current token']:['下一词','当前词']} index={current} set={choose}/>
    <Slider label={en?'Logit gap':'分数差'} min={0} max={6} step={0.5} value={margin} set={set}/>
    <Bars labels={en?['Uniform PPL','Selected PPL']:['均匀 PPL','所选 PPL']} values={[4,ppl]}/>
    <output>{result}</output>
    <p className="guide">{en?'Incorrect aggregation · mean of sentence PPLs':'错误聚合 · 两句 PPL 的算术平均'} = {fmt(sentenceMean)}</p>
  </div>
}

export const labs:Experiment[]=[
  {section:1,name:['State trace','状态传递'],Figure:Recurrence,
    prompt:['Read a → dog → runs with h₀ = 0.5 and h = tanh(w × previous state + x). Set w to zero and change x₁. Can the last state still respond?',
      '从 h₀ = 0.5 开始，每步算 tanh(w × 旧状态 + x)。把 w 设成零再调 x₁，末状态还能感受到变化吗？']},
  {section:2,name:['Shift targets','对齐标签'],Figure:Targets,
    prompt:['Predict the denominator when PAD grows. Then try the faulty labels with the same scoring mask.',
      '多补两列 PAD，损失的分母会变吗？再固定计分位置，看看错误标签让模型学到了什么。']},
  {section:3,name:['Trace backward','倒着追三步'],Figure:Backward,
    prompt:['Use the default inputs from section 01 and a toy loss that pulls the last state toward 1. Start at w = 0.8 and reveal each contribution. Then predict which terms vanish at w = 0.',
      '沿用第 01 节的默认输入，用平方损失把末状态拉向 1。先用 w = 0.8 从末步往回点，逐个看梯度贡献。再猜猜把 w 调到 0，哪些项会消失？']},
  {section:4,name:['Sensitivity','梯度传播'],Figure:Sensitivity,
    prompt:['Here x = 0. The curve shows sensitivity to the initial state, ∂hₜ/∂h₀. Hold w at 1.5 and move h₀ away from zero. Then try a negative weight.',
      '这里没有新输入。曲线表示各步对初值的敏感度 ∂hₜ/∂h₀。固定 w 为 1.5，让初值离开零点。再试负权重。']},
  {section:5,name:['LSTM gates','记忆门控'],Figure:Gates,
    prompt:['Use f to retain memory, i to write and o to reveal it. The candidate is −0.5. Close the output gate. Then vary f to isolate the direct memory path. Endpoints are idealized gates.',
      'f 控制保留，i 控制写入，o 控制输出。曲线跟踪记忆 c，候选值为 −0.5。关闭输出门，再改变 f 检查直接记忆路径。端点代表理想化的门值。']},
  {section:6,name:['GRU mix','GRU 更新'],Figure:UpdateGate,
    prompt:['The old state is 1 and the candidate is −1. Where should z be for a perfect tie?',
      '旧状态是 1，候选值是 −1。把 z 调到哪里，正负两项刚好抵消？']},
  {section:9,name:['Embedding','嵌入累加'],Figure:Embedding,
    prompt:['Each position sends the gradient below its token. Change the last ID and watch which row collects the last contribution.',
      '每个词元下方是该位置传回的梯度。切换末词，观察最后一项贡献落到哪一行。']},
  {section:10,name:['Perplexity','困惑度'],Figure:Perplexity,
    prompt:['The two captions have 2 and 3 valid targets. The slider raises the next-token score. Switch to current-token labels. Why do the two aggregation methods agree at a gap of zero but differ at four?',
      '两句各有 2 和 3 个有效目标。滑块调高下一词的分数。切换到当前词标签，为什么分数差为 0 时两种算法一致，调到 4 后却不同？']},
]
