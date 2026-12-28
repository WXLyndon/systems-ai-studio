import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { useDynamicExample } from '../StudyItem'
import { Bars, Slider, Switch } from '../StudyChapter'
import { coin, losses, labels, information, metrics, validation, initialization,
  signals, methods, preprocess, stopping, curve, pixels } from './model'

type Props={en:boolean}
const fmt=(x:number)=>Number.isFinite(x)?String(Number(x.toPrecision(5))):'∞'
const colors=['#61debb','#ffab7a','#9fafff']

// All series use the same scale and evenly spaced x coordinates.
function Plot({lines,axis,at,max,until}:{
  lines:{name:string; values:number[]}[]
  axis:[string,string,string]; at:number; max:number; until?:number
}) {
  const x=(i:number)=>46+322*i/(lines[0].values.length-1)
  const y=(v:number)=>155-132*v/max
  return <>
    <div className="foundation-key">{lines.map(({name},i)=>
      <span key={name} style={{color:colors[i]}}>{name}</span>)}</div>
    <svg className="study-chart" viewBox="0 0 400 186" role="img" aria-label={lines.map(l=>l.name).join(', ')}>
      <g fill="#b7c4d4" fontSize="12">
        {[0,max/2,max].map(v=><g key={v}>
          <path d={'M46 '+y(v)+'H368'} stroke="#374252" strokeDasharray="3 4"/>
          <text x="40" y={y(v)+4} textAnchor="end">{Number(v.toPrecision(3))}</text>
        </g>)}
        {axis.map((name,i)=><text key={i} x={46+161*i} y="174" textAnchor="middle">{name}</text>)}
      </g>
      <path d={'M'+x(at)+' 23V155'} stroke="#95a2b4" strokeDasharray="3 3"/>
      {lines.map(({name,values},i)=>{
        const points=values.map((v,j)=>x(j)+','+y(v))
        return <g key={name} stroke={colors[i]} strokeWidth="2.5" fill="none">
          {until!==undefined && until<values.length-1 && <polyline points={points.slice(until).join(' ')} strokeDasharray="4 5" opacity=".45"/>}
          <polyline points={points.slice(0,(until??values.length-1)+1).join(' ')}/>
          <circle cx={x(at)} cy={y(values[at])} r="4" fill="#10151e"/>
          {until!==undefined && <rect x={x(until)-5} y={y(values[until])-5} width="10" height="10" stroke={colors[1]} fill="#10151e"/>}
        </g>
      })}
    </svg>
  </>
}

function Likelihood({en}:Props) {
  const [p,set]=useState(.5)
  const {variance,likelihood}=coin(p)
  const result='E[X] = '+p+' · Var = '+fmt(variance)+' · L = '+fmt(likelihood)
  const example=useDynamicExample('HHTH, p='+p+', '+result)
  return <div data-example={example}>
    <Plot lines={[{name:en?'P(HHTH) vs p':'正正反正的概率随 p 变化',values:Array.from({length:101},(_,i)=>coin(i/100).likelihood)}]}
      axis={['0','p = 0.5','1']} at={Math.round(p*100)} max={.12}/>
    <Slider label={en?'Heads p':'正面 p'} value={p} min={0} max={1} step={.01} set={set}/>
    <output>{result}<br/>{en?'Mean NLL':'平均 NLL'} = {fmt(-Math.log(likelihood)/4)}</output>
    <p>{en?'The more probability the model gives the observed outcomes, the smaller the average negative log-likelihood (NLL). In L2 each observed outcome is a photo’s true class.':
      '给实际结果的概率越大，平均负对数似然（NLL）就越小。换回 L2 的照片，实际结果就是每张图的真实类别。'}</p>
  </div>
}

function Regression({en}:Props) {
  const [advanced,show]=useState(false)
  const [error,set]=useState(4)
  const [delta,adjust]=useState(1)
  const {value,gradient}=losses(error,delta)
  const names=advanced?['MSE','MAE','Huber']:['MSE','MAE']
  const result=names.map((n,i)=>n+' = '+fmt(value[i])+(advanced?' · ∂L/∂r = '+fmt(gradient[i]):'')).join('\n')
  const example=useDynamicExample('r='+error+(advanced?', δ='+delta:'')+'\n'+result)
  return <div data-example={example}>
    <Plot lines={names.map((name,j)=>({name,values:Array.from({length:81},(_,i)=>losses((i-40)/10,delta).value[j])}))}
      axis={['−4','r = 0','4']} at={Math.round(error*10)+40} max={16}/>
    <Slider label="r" min={-4} max={4} step={.1} value={error} set={set}/>
    <output>{result}</output>
    <button className="secondary" aria-expanded={advanced} onClick={()=>show(!advanced)}>
      {en?'Optional · Compare Huber':'选学 · Huber 对照'}
    </button>
    {advanced && <>
      <p>{en?'Huber is quadratic near zero. Beyond ±δ it becomes linear, so the slope stops growing in magnitude. Try moving r across both joins.':
        'Huber 在零点附近是抛物线，超过 ±δ 后变成直线，斜率的绝对值不再增大。移动 r 穿过两处接点试试。'}</p>
      <Slider label="δ" min={.5} max={2} step={.5} value={delta} set={adjust}/>
    </>}
  </div>
}

function Tags() {
  const [a,setA]=useState(2)
  const [b,setB]=useState(1)
  const {independent,exclusive,bce,ce}=labels(a,b)
  const result='BCE [1, 1] = '+fmt(bce)+' · CE [0] = '+fmt(ce)
  const example=useDynamicExample('z=['+[a,b]+'], sigmoid='+independent.map(fmt)+', softmax='+exclusive.map(fmt)+', '+result)
  return <div data-example={example}>
    <Slider label="z₀" min={-8} max={8} value={a} set={setA}/>
    <Slider label="z₁" min={-8} max={8} value={b} set={setB}/>
    <Bars max={1} labels={['Sigmoid 0','Sigmoid 1','Softmax 0','Softmax 1']} values={[...independent,...exclusive]}/>
    <output>{result}</output>
  </div>
}

function Divergence() {
  const [p,setP]=useState(.75)
  const [q,setQ]=useState(.5)
  const {entropy,ce,kl,reverse}=information(p,q)
  const result='H(p) = '+fmt(entropy)+' · H(p,q) = '+fmt(ce)+'\nKL(p‖q) = '+fmt(kl)+' · KL(q‖p) = '+fmt(reverse)
  const example=useDynamicExample('Binary p='+p+', q='+q+'\n'+result)
  return <div data-example={example}>
    <Slider label="p" min={0} max={1} step={.01} value={p} set={setP}/>
    <Slider label="q" min={0} max={1} step={.01} value={q} set={setQ}/>
    <div className="foundation-split">{[p,q].map((v,i)=><div key={i}>
      <b>{i?'q':'p'}</b><div><i style={{width:v*100+'%'}}/></div><span>{v} / {fmt(1-v)}</span>
    </div>)}</div>
    <output>{result}</output>
  </div>
}

function Threshold({en}:Props) {
  const [t,set]=useState(.7)
  const {tp,fp,fn,tn,accuracy,precision,recall,f1}=metrics(t)
  const result='TP '+tp+' · FP '+fp+' · FN '+fn+' · TN '+tn+'\nAcc = '+fmt(accuracy)+' · P = '+
    (precision===null?'—':fmt(precision))+'\nR = '+fmt(recall)+' · F1 = '+fmt(f1)+' · 5FN + FP = '+(5*fn+fp)
  const example=useDynamicExample('Validation [score,label]='+JSON.stringify(validation)+', threshold ≥ '+t+'\n'+result)
  return <div data-example={example}>
    <Slider label={en?'Threshold':'阈值'} min={0} max={1} step={.01} value={t} set={set}/>
    <div className="foundation-batch">{validation.map(([score,y])=>{
      const flag=score>=t
      return <div key={score} className={flag===!!y?'hit':'miss'}>
        {score.toFixed(2)}<b>{flag===!!y?'T':'F'}{flag?'P':'N'}</b>
      </div>
    })}</div>
    <output>{result}</output>
    <p>{en?`Caught ${tp} of ${tp+fn} defects (recall). Sent ${tp+fp} to inspection, with ${fp} false alarms. One miss costs as much as five false alarms.`:
      `共 ${tp+fn} 个缺陷，抓到 ${tp} 个（召回率 R）。送检 ${tp+fp} 个，其中误报 ${fp} 个。这里漏检一次的代价相当于误报五次。`}</p>
  </div>
}

function Weights({en}:Props) {
  const [inputs,setIn]=useState(64)
  const [outputs,setOut]=useState(32)
  const [method,choose]=useState(2)
  const {variance,observed,sample}=initialization(method,inputs,outputs)
  const result='σ = '+fmt(Math.sqrt(variance))+'\nW[0, :4] = ['+sample.map(fmt).join(', ')+']'
  const example=useDynamicExample(methods[method]+', fan in/out='+inputs+'/'+outputs+', Var='+variance+', measured='+observed+'\n'+result)
  return <div data-example={example}>
    <Switch choices={methods} index={method} set={choose}/>
    <Slider label="fan in" min={16} max={128} step={16} value={inputs} set={setIn}/>
    <Slider label="fan out" min={16} max={128} step={16} value={outputs} set={setOut}/>
    <Bars labels={en?['Target Var','Sample Var']:['目标方差','实测方差']} values={[variance,observed]}/>
    <output>{result}</output>
  </div>
}

function Flow({en}:Props) {
  const [method,choose]=useState(3)
  const [depth,set]=useState(8)
  const [layer,inspect]=useState(4)
  const {forward,backward}=signals(method,depth)
  const result='RMS(x'+layer+') = '+fmt(forward[layer])+' · RMS(g'+layer+') = '+fmt(backward[layer])+
    '\nRMS(x'+depth+') = '+fmt(forward[depth])+' · RMS(g0) = '+fmt(backward[0])
  const example=useDynamicExample('Width 32, '+methods[method]+', depth='+depth+', layer='+layer+
    '\nx RMS='+forward.map(fmt)+'\ng RMS='+backward.map(fmt))
  return <div data-example={example}>
    <Switch choices={methods} index={method} set={choose}/>
    <Plot lines={[{name:en?'Activation →':'激活 →',values:forward},{name:en?'← Gradient':'← 梯度',values:backward}]}
      axis={['0',en?'Layer':'层',String(depth)]} at={layer} max={Math.ceil(Math.max(...forward,...backward))}/>
    <Slider label={en?'Depth':'深度'} min={1} max={12} value={depth} set={n=>{set(n);inspect(Math.min(n,layer))}}/>
    <Slider label={en?'Inspect':'查看层'} min={0} max={depth} value={layer} set={inspect}/>
    <output>{result}</output>
  </div>
}

function Validation({en}:Props) {
  return <><TrainingImage en={en}/><EarlyStopping en={en}/></>
}

function TrainingImage({en}:Props) {
  const [flip,choose]=useState(0)
  const {image,mean,sd,heldOut}=preprocess(!!flip)
  const example=useDynamicExample('Horizontal flip='+!!flip+', pixels='+pixels+', normalized='+image.map(fmt)+', z(9)='+fmt(heldOut))
  return <div data-example={example}>
    <Switch choices={en?['Original','Flip train image']:['原图','训练图水平翻转']} index={flip} set={choose}/>
    <div className="foundation-image">
      <div>{image.map(v=><b key={v} style={{backgroundColor:'rgba(89,215,176,'+(.24+.13*v)+')'}}>{fmt(v)}</b>)}</div>
      <span>μ = {mean}<br/>σ = {fmt(sd)}<br/>z(9) = {fmt(heldOut)}</span>
    </div>
  </div>
}

function EarlyStopping({en}:Props) {
  const [patience,set]=useState(2)
  const {best,stop}=stopping(patience)
  const latest=stop??curve.length
  const result=(en?'Stop':'停止')+' = '+(stop??(en?'not reached':'未触发'))
  const example=useDynamicExample('Independent validation loss='+curve+', patience='+patience+', best='+best+', stop='+stop+
    ', latest='+latest+' (resume), best loss='+curve[best-1]+', latest loss='+curve[latest-1])
  return <div data-example={example}>
    <Plot lines={[{name:en?'Validation loss · circle = Best, square = Latest':'验证损失 · 圆点为 Best，方框为 Latest',values:curve}]}
      axis={['1',en?'Epoch 5':'第 5 轮','9']} at={best-1} until={latest-1} max={1}/>
    <Slider label={en?'Patience':'耐心值'} min={1} max={5} value={patience} set={set}/>
    <output>{result}{latest<curve.length && (en?' · dashed = unseen':' · 虚线为未观察的轮次')}</output>
    <div className="snapshots">
      <p className="guide"><b style={{color:colors[0]}}>○ Best · {best} · loss = {curve[best-1]}</b><br/>
        {en?'Evaluate with the lowest loss seen.':'用已观察到的最低损失对应的模型评估。'}</p>
      <p className="guide"><b style={{color:colors[1]}}>□ Latest · {latest} · loss = {curve[latest-1]}</b><br/>
        {en?'Save the last completed epoch for recovery, including model, optimizer, scheduler, patience counter and RNG state.':
          '每轮结束保存续训状态，包括模型、优化器、调度器、早停计数和随机数状态。'}</p>
    </div>
  </div>
}

const experiments=[Likelihood,Regression,Tags,Divergence,Threshold,Weights,Flow,Validation]
const prompts=[
  ['Find the peak for HHTH.','寻找正、正、反、正的似然峰值。'],
  ['Compare a two-minute miss with a four-minute miss.','比较差 2 分钟和差 4 分钟的情况。'],
  ['Raise both logits together.','同时调高两个分数。'],
  ['Match the distributions, then swap them.','先让分布吻合，再交换两个不同的分布。'],
  ['Find the cheapest inspection rule.','找出代价最低的送检规则。'],
  ['Change the output width before comparing scales.','改变输出宽度，对比初始化尺度。'],
  ['Inspect both signals at the same layer.','比较同一层的两种信号。'],
  ['Flip the training image. Separately test patience on the loss curve.','先翻转训练图，再单独用损失曲线测试早停。'],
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
