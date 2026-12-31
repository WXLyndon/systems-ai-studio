import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { useDynamicExample } from '../StudyItem'
import { Bars, Slider, Switch } from '../StudyChapter'
import { budget, chunkWeights, example, fixedScores, sampling, strategies, peakRate, schedule, uniformWeights, vocab, windowSize } from './model'

type Props={en:boolean}
const fmt=(n:number)=>Number(n.toFixed(6))
const positions=Array.from({length:windowSize},(_,i)=>i)

function Windows({en}:Props) {
  const [index,set]=useState(3)
  const [cue,choose]=useState(0)
  const {x,y}=example(vocab[cue])
  const result=x.slice(0,index+1)+' → '+y[index]
  const exampleId=useDynamicExample('X='+x+', Y='+y+', i='+index+', prefix → target: '+result)
  return <div data-example={exampleId}>
    <Slider label={en?'Cue ID':'提示 ID'} value={cue} set={choose} min={0} max={7}/>
    {['X','Y'].map((name,r)=><div className="tiny-tokens" key={name}>
      <b>{name}</b>
      {positions.map(i=><button key={i} className={!r&&i<index?'read':''} aria-pressed={i===index}
        aria-label={name+'['+i+'] = '+(r?y:x)[i]} onClick={()=>set(i)}>{(r?y:x)[i]}</button>)}
    </div>)}
    <output>t = {index} · {result}</output>
  </div>
}

function Mask({en}:Props) {
  const [index,set]=useState(3)
  const [mode,choose]=useState(1)
  const [valid,setValid]=useState(windowSize)
  const weights=uniformWeights(index,!!mode,valid)
  const future=weights.slice(index+1).reduce((a,b)=>a+b,0)
  const exampleId=useDynamicExample('Equal scores, causal='+!!mode+', valid keys='+valid+', query='+index+', weights='+weights+', future mass='+future)
  return <div data-example={exampleId}>
    <Switch choices={en?['Full','Causal']:['双向','因果']} set={choose} index={mode}/>
    <div className="tiny-mask">
      <div className="tiny-matrix" role="img" aria-label={en?'Attention at equal scores':'等分数注意力权重'}>
        {positions.map(i=>uniformWeights(i,!!mode,valid).map((w,j)=>
          <i key={i*8+j} className={index===i?'selected':''}
            style={{backgroundColor:w?'rgba(89,215,176,'+(.2+.8*w)+')':undefined}}/>))}
      </div>
      <div><strong>Q{index}</strong><small>{en?'Visible keys':'可见键数'}</small>
        <b>{weights.filter(Boolean).length} / 8</b>
        <small>{en?'Loss mask':'计入损失'}</small><b>{Number(index<valid)}</b>
        <small>{en?'Future mass':'未来权重和'}</small><b>{fmt(future)}</b></div>
    </div>
    <Slider label={en?'Query':'查询行'} value={index} set={set} min={0} max={7}/>
    <Slider label={en?'Valid length':'有效长度'} value={valid} set={setValid} min={1} max={8}/>
    <output>A[{index}] = [{weights.map(fmt).join(', ')}]</output>
  </div>
}

function Residual({en}:Props) {
  const [a,setA]=useState(2)
  const [f,setF]=useState(-1)
  const u=3+a
  const result='X = 3 → U = '+u+' → Z = '+(u+f)
  const exampleId=useDynamicExample('One feature, fixed branch outputs A='+a+', F='+f+'; '+result)
  return <div data-example={exampleId}>
    <Slider label="Attn" min={-4} max={4} value={a} set={setA}/>
    <Slider label="FFN" min={-4} max={4} value={f} set={setF}/>
    <div className="tiny-path">{[3,u,u+f].map((n,i)=><div key={i}>
      <small>{['X','U','Z'][i]}</small><strong>{n}</strong>
    </div>)}</div>
    <output>{result}<br/>{en?'Residual change':'残差变化'} = {a+f}</output>
  </div>
}

function Rates({en}:Props) {
  const [step,set]=useState(30)
  const point=(s:number)=>[26+(s-1)*360/79,142-schedule(s)/peakRate*120]
  const [x,y]=point(step)
  const result='step = '+step+' / 80 · lr = '+fmt(schedule(step))
  const exampleId=useDynamicExample('Warmup 5, cosine to 80. '+result)
  return <div data-example={exampleId}>
    <svg className="study-chart" viewBox="0 0 410 172" role="img" aria-label={en?'Learning rate over 80 steps':'80 步学习率曲线'}>
      <path d="M26 142H386M26 82H386M26 22H386" stroke="#374252" strokeDasharray="3 4"/>
      <polyline points={Array.from({length:80},(_,i)=>point(i+1).join(',')).join(' ')} fill="none" stroke="#59d7b0" strokeWidth="3"/>
      <path d={'M'+x+' 142V'+y} stroke="#fdab7b"/>
      <circle cx={x} cy={y} r="5" fill="#ff9965"/>
      <g fontSize={12} fill="#ced8e5"><text x="62" y="17">{peakRate}</text><text x="23" y="160">1</text><text x="41" y="160">5</text><text x="374" y="160">80</text></g>
    </svg>
    <Slider label={en?'Update':'更新步'} min={1} max={80} value={step} set={set}/>
    <output>{result}</output>
  </div>
}

function Chunks({en}:Props) {
  const [micro,set]=useState(3)
  const [a,setA]=useState(1)
  const [b,setB]=useState(1)
  const rows=chunkWeights(micro,a,b)
  const percent=(v:number)=>Number((100*v).toFixed(1))+'%'
  const result='B = '+rows.map(r=>r.size).join(' + ')+' · N = '+(48+a+b)
  const exampleId=useDynamicExample('Right padding. Lengths=[8,8,8,8,8,8,'+a+','+b+']. '+result+'; '+JSON.stringify(rows))
  return <div data-example={exampleId}>
    <Slider label={en?'Microbatch':'微批大小'} value={micro} min={1} max={8} set={set}/>
    <Slider label={en?'Length 7':'样本 7 长度'} value={a} min={0} max={8} set={setA}/>
    <Slider label={en?'Length 8':'样本 8 长度'} value={b} min={0} max={8} set={setB}/>
    <table className="tiny-weights">
      <thead><tr>{(en?['Group','Valid','Equal','Samples','Tokens']:['微批','有效词元','等权','按样本','按词元']).map(t=><th key={t}>{t}</th>)}</tr></thead>
      <tbody>{rows.map((r,i)=><tr key={i}><th scope="row">{i+1}</th><td>{r.tokens}</td>
        <td>{percent(r.equal)}</td><td>{percent(r.bySample)}</td><td>{percent(r.byToken)}</td></tr>)}</tbody>
    </table>
    <output>{result} · {en?'last token share':'末组词元权重'} = {percent(rows.at(-1)!.byToken)}</output>
  </div>
}

function Sampling({en}:Props) {
  const [mode,choose]=useState(3)
  const [temp,setTemp]=useState(1)
  const [k,setK]=useState(3)
  const [p,setP]=useState(0.8)
  const results=strategies.map(s=>sampling(s,temp,k,p))
  const {probs,candidates}=results[mode]
  const exampleId=useDynamicExample('Fixed scores (abcdefgh)='+fixedScores+', seed=231, mode='+strategies[mode]+', T='+temp+', k='+k+', p='+p+
    '; candidates='+candidates+', probabilities='+probs+'; draws='+results.map((r,i)=>strategies[i]+' '+r.draws))
  return <div data-example={exampleId}>
    <h3>{en?'Sampling · fixed logits':'采样对照 · 固定分数'}</h3>
    <p className="guide">{en?'Same eight draws for every filter. Select a strategy to inspect its distribution.':'四种策略共用八个随机数。切换策略查看过滤后的概率。'}</p>
    <Switch choices={[...strategies]} index={mode} set={choose}/>
    {mode!==0 && <Slider label={en?'Temperature':'温度'} value={temp} set={setTemp} min={0.2} max={2} step={0.1}/>}
    {mode===2 && <Slider label="k" value={k} set={setK} min={1} max={8}/>}
    {mode===3 && <Slider label="p" value={p} set={setP} min={0.05} max={1} step={0.05}/>}
    <Bars labels={fixedScores.map((x,i)=>vocab[i]+' · '+x)} values={probs} max={1}/>
    <output>{en?'Candidates':'候选词'} = {candidates} · seed = 231</output>
    <div className="study-cells">{results.map((r,i)=><div key={i}><small>{strategies[i]}</small>{r.draws}</div>)}</div>
  </div>
}

function Cost({en}:Props) {
  const [t,set]=useState(8)
  const [b,setB]=useState(8)
  const stats=budget(b,t)
  const result='B='+b+' · T='+t+' · '+stats.flops.toLocaleString('en-US')+' FLOPs'
  const exampleId=useDynamicExample(result+', '+JSON.stringify(stats))
  return <div data-example={exampleId}>
    <Slider label={en?'Batch':'批大小'} value={b} set={setB} min={1} max={8}/>
    <Slider label={en?'Prefix':'前缀长度'} value={t} set={set} min={1} max={8}/>
    <Bars labels={en?['Linear','QKᵀ + AV']:['线性层','QKᵀ + AV']} values={[stats.linear,stats.attention]}/>
    <output>{result}<br/>P = {stats.params} · {stats.bytes/1024} KiB</output>
  </div>
}

function Pattern({en,generate=false}:Props & {generate?:boolean}) {
  const [cue,choose]=useState(0)
  const [reverse,set]=useState(0)
  const [length,grow]=useState(1)
  const text=vocab[cue]+example(vocab[cue]).y
  const changed=vocab[cue]+[...'hgfe'].map(m=>m+vocab[cue]).join('')
  const result=generate?text.slice(0,length)+' → '+text[length]:reverse?changed:text
  const exampleId=useDynamicExample('Expected pattern, not a trained prediction: '+result)
  return <div data-example={exampleId}>
    <Slider label={en?'Cue ID':'提示编号'} min={0} max={vocab.length-1} value={cue} set={choose}/>
    {generate?<Slider label={en?'Prefix length':'已读长度'} min={1} max={windowSize} value={length} set={grow}/>:
      <Switch choices={en?['Original','Reverse markers']:['原顺序','标记倒序']} index={reverse} set={set}/>}
    <output>{en?'Expected pattern':'按规则核对'} · {result}</output>
  </div>
}

const experiments=[Windows,Mask,Residual,Rates,Chunks,Cost,Pattern,(props:Props)=><Pattern {...props} generate/>]
const prompts=[
  ['Choose a token to expose its prefix and target.','点击字符，查看当前前缀与预测目标。'],
  ['Shorten the valid prefix. Which keys remain visible to a padded query? Does that row count toward the loss? Assume equal scores.','假设分数相等。缩短有效前缀，观察填充行仍能看到哪些键。这一行会计入损失吗？'],
  ['Trace one feature with fixed branch outputs. Set both to zero.','用给定支路输出跟踪一个特征。试着把两条支路都调到零。'],
  ['Find the last warmup update and the cosine midpoint.','找出预热结束位置和余弦衰减的中点。'],
  ['The first six samples have eight targets each. Vary the last two lengths. Skip empty samples and groups. Which column matches the full token mean?','前六个样本各有八个有效目标。调整末两个样本的长度，空样本与空组跳过。哪一列符合整批词元平均？'],
  ['Shorten the prefix with the position table fixed at 8. Compare forward FLOPs.','位置表容量固定为 8。缩短前缀，比较前向计算量。'],
  ['Keep the cue and reverse the markers. Which targets change? Compare losses in the notebook.','保持提示字符，反转标记顺序。哪些目标变了？在 Notebook 里对照损失。'],
  ['Predict the next character. Check the rule here and the trained model in the notebook.','先猜下一字符。这里对照数据规则，模型的实际预测去 Notebook 里核验。'],
]

export function Experiment({index,en}:Props & {index:number}) {
  const [version,reset]=useState(0)
  const Figure=experiments[index]
  return <section className="l4-board study-lab">
    <div className="row"><strong>{prompts[index][en?0:1]}</strong>
      <button className="secondary" onClick={()=>reset(n=>n+1)}><RotateCcw/>{en?'Reset':'重置'}</button>
    </div>
    <Figure key={version} en={en}/>
    {index===5 && <Sampling key={'sample-'+version} en={en}/>}
  </section>
}
