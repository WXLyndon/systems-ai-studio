import { useState } from 'react'
import { useDynamicExample, useMaterial } from '../StudyItem'
import { Bars, Slider, Switch, type Experiment } from '../StudyChapter'
import { attention, budget, crossAttention, headShape, positionPair, scalingComparison } from './model'

const fmt=(x:number)=>Number(x.toFixed(4))
function MaskTest({en}:{en:boolean}) {
  return <><Heatmap en={en}/><Scaling en={en}/></>
}

function Heatmap({en}:{en:boolean}) {
  const [mask,setMask]=useState(1)
  const [scale,setScale]=useState(1)
  const [delta,setDelta]=useState(0)
  const [row,setRow]=useState(1)
  const data=attention(!!mask,!!scale,delta)
  const before=attention(!!mask,!!scale,0)
  const change=Math.max(...data.slice(0,2).flatMap((r,i)=>r.output.map((x,c)=>Math.abs(x-before[i].output[c]))))
  const message='Q = [[1,0],[0,1],[1,1]], K = Q except K₂ = ['+(1+delta)+', '+(1+delta)+'], V = [[2,0],[0,8],['+(4+2*delta)+','+(4+2*delta)+']]'
  const result='O['+row+'] = ['+data[row].output.map(fmt).join(', ')+'] · max |Δ prefix| = '+fmt(change)
  const example=useDynamicExample(message+'\ncausal='+!!mask+', scaled='+!!scale+', Δ='+delta+'\nscores before mask, weights after mask: '+JSON.stringify(data)+'\n'+result)
  return <div data-example={example}>
    <Switch choices={en?['Full','Causal']:['双向','因果']} index={mask} set={setMask}/>
    <Switch choices={['QKᵀ','QKᵀ / √2']} index={scale} set={setScale}/>
    <Slider label="Δ K₂" min={0} max={5} step={.5} value={delta} set={setDelta}/>
    <p className="guide">{message}</p>
    <svg className="study-chart" viewBox="0 0 390 188" role="img" aria-label={en?'Attention weights':'注意力权重'}>
      {[0,1,2].map(i=><g key={i} fontSize="13" fill="#cdd6e8" textAnchor="middle">
        <text x={100+i*107} y="22">K{i}</text>
        <text x="24" y={59+i*49} fill={i===row?'#ffab80':'#cdd6e8'}>Q{i}</text>
        {data[i].weights.map((w,j)=><g key={j}>
          <rect x={49+j*107} y={32+i*49} width="102" height="44" rx="6"
            fill={mask&&j>i?'#1b212b':'rgba(89,215,176,'+(.08+.82*w)+')'} stroke={row===i?'#ffab80':'none'}/>
          <text x={100+j*107} y={59+i*49} fill={w>.48?'#091814':'#f2f7ff'}>{mask&&j>i?'×':w.toFixed(3)}</text>
        </g>)}
      </g>)}
    </svg>
    <Switch choices={['Q0','Q1','Q2']} index={row} set={setRow}/>
    <output>S[{row}] = [{data[row].scores.map((x,j)=>mask&&j>row?'−∞':fmt(x)).join(', ')}]<br/>{result}</output>
  </div>
}

function Scaling({en}:{en:boolean}) {
  const [power,setPower]=useState(6)
  const depth=2**power
  const labels=en?['Raw','Scaled']:['未缩放','已缩放']
  const rows=scalingComparison(depth)
  const summary=rows.map(({weights,entropy},i)=>
    labels[i]+' · p ≈ ['+weights.map(p=>p>.999?'>0.999':p.toPrecision(3)).join(', ')+'] · H ≈ '+entropy.toPrecision(3)+' nat')
  const example=useDynamicExample('Independent unmasked example, dₖ = '+depth+', logits = √dₖ × [−1, 0, 1] vs [−1, 0, 1]\n'+summary.join('\n'))
  return <div className="scaling-demo" data-example={example}>
    <strong>{en?'Dimension and concentration':'维度与权重集中程度'} · dₖ = {depth}</strong>
    <p className="guide">{en
      ? 'Separate unmasked example. Under the assumptions in section 03, take three scores at −1, 0 and +1 standard deviations. Compare √dₖ × [−1, 0, 1] with [−1, 0, 1]. Lower entropy H means more concentrated weights.'
      : '独立的无掩码示例。按第 03 节的假设，取负一个标准差、零和正一个标准差。比较 √dₖ × [−1, 0, 1] 与 [−1, 0, 1]。熵 H 越低，权重越集中。'}</p>
    <Slider label="log₂ dₖ" min={1} max={10} value={power} set={setPower}/>
    {rows.map(({weights},i)=><div key={i}>
      <div className="weight-strip" aria-hidden="true">{weights.map((p,j)=><span key={j} style={{width:p*100+'%'}}/>)}</div>
      <code>{summary[i]}</code>
    </div>)}
  </div>
}

function Heads({en}:{en:boolean}) {
  const [power,setPower]=useState(3)
  const [t,setT]=useState(32)
  const h=2**power
  const shape=headShape(h,t)
  const result='(1, '+t+', 512) → (1, '+h+', '+t+', '+shape.depth+') · √d = '+fmt(shape.divisor)
  useMaterial(result+'\n'+JSON.stringify(shape))
  return <>
    <Slider label="log₂ H" min={0} max={5} value={power} set={setPower}/>
    <Slider label="T" min={8} max={128} step={8} value={t} set={setT}/>
    <Bars labels={['1 head','H='+h]} values={[t*t,shape.scores]}/>
    <output>{result}<br/>{en?'Projection weights':'投影权重数'} = {shape.params}</output>
  </>
}

function Patches({en}:{en:boolean}) {
  const [index,setIndex]=useState(1)
  const p=[8,16,32][index]
  const side=224/p,t=side**2+1
  const result='P='+p+' · '+side+' × '+side+' + 1 = '+t+' · T² = '+t*t
  useMaterial('224×224 RGB, CLS, patch width='+3*p*p+'\n'+result)
  return <>
    <Switch choices={['8 × 8','16 × 16','32 × 32']} index={index} set={setIndex}/>
    <svg className="study-chart" viewBox="0 0 420 195" role="img" aria-label={en?'Patch grid':'图像分块'}>
      {Array.from({length:side**2},(_,i)=>{
        const x=i%side,y=Math.floor(i/side),u=168/side
        return <rect key={i} x={14+x*u} y={14+y*u} width={u-1} height={u-1}
          fill={Math.hypot(x-side*.68,y-side*.3)<side*.16?'#ffb26f':y>side*.62?'#4aa78e':'#415f91'}/>
      })}
      <g fill="#dfe9fa" fontSize="15"><text x="204" y="78">P²C = {3*p*p}</text>
        <text x="204" y="111">{side**2} + CLS</text><text x="204" y="144">T = {t}</text></g>
    </svg>
    <output>{result}</output>
  </>
}

function Cache({en}:{en:boolean}) {
  const [power,setPower]=useState(10)
  const [choice,setChoice]=useState(0)
  const heads=([8,4,2,1] as const)[choice]
  const types=['MHA · 8','GQA · 4','GQA · 2','MQA · 1']
  const t=2**power
  const {matrix,cache}=budget(t,heads)
  const result='T = '+t+' · B=1, L=12, Hq=8, D=512 · 2 B/element\n'+
    types[choice]+' KV · '+8/heads+' Q / KV · dₖ = dᵥ = 64'
  const example=useDynamicExample(result+'\nOne full score layer MiB='+matrix+', all KV layers MiB='+cache)
  return <div className="kv-heads" data-example={example}>
    <Slider label="log₂ T" min={7} max={15} value={power} set={setPower}/>
    <p className="guide">{en?'Choose the number of KV heads. All eight query heads still compute scores.':'选择 KV 头数。8 个查询头仍分别计算分数。'}</p>
    <Switch choices={types} index={choice} set={setChoice}/>
    <Bars labels={en?['Scores × 1 layer','KV × 12 layers']:['单层完整分数','12 层 KV']} values={[matrix,cache]} unit=" MiB" format={String}/>
    <output>{result}<br/>KV = 2 × 12 × {t} × {heads} × 64 × 2 B</output>
  </div>
}

function Cross({en}:{en:boolean}) {
  const [hide,setHide]=useState(0)
  const [delta,set]=useState(6)
  const rows=crossAttention(!!hide,delta)
  const result=rows.map(({output},i)=>'O'+i+' = ['+output.map(fmt).join(', ')+']')
  useMaterial('Cross attention: 2 queries, 3 regions. Last key hidden='+!!hide+', Δ V[2,0]='+delta+'; '+JSON.stringify(rows))
  return <>
    <Switch choices={en?['All regions','Hide region 2']:['全部区域','遮住区域 2']} index={hide} set={setHide}/>
    <Slider label="Δ V[2,0]" min={-4} max={8} value={delta} set={set}/>
    <p className="guide">Q₀ = K₀ = [1, 0] · Q₁ = K₁ = [0, 1] · K₂ = [1, 1]<br/>V = [[2, 0], [0, 8], [{4+delta}, 4]]</p>
    {rows.map(({weights},i)=><div className="study-cells" key={i}>{weights.map((w,j)=>
      <div key={j} style={{backgroundColor:'rgba(72,211,177,'+(0.04+0.35*w)+')'}}><small>Q{i} → K{j}</small>{fmt(w)}</div>)}</div>)}
    <output>{result.join(' · ')}<br/>Δ O[:,0] = [{rows.map(r=>fmt(delta*r.weights[2])).join(', ')}]</output>
  </>
}

function Positions({en}:{en:boolean}) {
  const [t,set]=useState(1)
  const [gap,move]=useState(2)
  const {left,right,dot}=positionPair(t,gap)
  const result='P('+t+') · P('+(t+gap)+') = '+fmt(dot)
  useMaterial('Sinusoidal positions D=4, offset='+gap+', '+JSON.stringify({left,right})+'; '+result)
  return <>
    <Slider label="t" min={0} max={100} value={t} set={set}/>
    <Slider label="Δ" min={0} max={20} value={gap} set={move}/>
    <svg className="study-chart" viewBox="0 0 380 185" role="img" aria-label={en?'Two positional frequency pairs':'两个频率的位置向量'}>
      {[0,2].map((j,i)=><g key={i} transform={'translate('+(95+190*i)+' 95)'}>
        <text y="-70" textAnchor="middle" fill="#bac7db" fontSize="13">ω = {i?0.01:1}</text>
        <circle r="60" fill="none" stroke="#475068"/>
        <path d="M-65 0H65 M0 -65V65" stroke="#303642"/>
        {[left,right].map((p,k)=><line key={k} x1="0" y1="0" x2={60*p[j+1]} y2={-60*p[j]}
          stroke={k?'#ffab80':'#59d7b0'} strokeWidth={k?2:4} strokeLinecap="round"/>)}
      </g>)}
    </svg>
    <output><span style={{color:'var(--mint)'}}>P({t}) = [{left.map(fmt).join(', ')}]</span><br/>
      <span style={{color:'#ffab80'}}>P({t+gap}) = [{right.map(fmt).join(', ')}]</span><br/>{result}</output>
  </>
}

export const labs:Experiment[]=[
  {section:4,Figure:MaskTest,name:['Mask test','掩码检验'],
    prompt:['Increase both components of K₂ by Δ and of V₂ by 2Δ. Compare rows 0 and 1 against Δ = 0. Toggle causal masking and inspect each row.',
      '把 K₂ 的两个分量都加 Δ，V₂ 的两个分量都加 2Δ。以 Δ = 0 为基准，对比前两行变化。切换因果掩码，逐行查看。']},
  {section:5,Figure:Heads,name:['Head shapes','拆分多头'],
    prompt:['Compare score counts to one head at the same T. Track the divisor and total projection weights.',
      '固定长度，与单头比较分数元素数量，观察缩放除数和投影总权重数。']},
  {section:8,Figure:Patches,name:['Patch grid','图像块'],
    prompt:['Change patch size for the same 224 × 224 scene. Check patch width and the score count per head.',
      '对同一幅 224 × 224 场景改变块大小，检查每块的向量长度和每头的分数元素数量。']},
  {section:9,Figure:Cache,name:['KV budget','缓存估算'],
    prompt:['Compare one materialized score matrix per head in a layer with the entire KV cache. These are separate estimates, not peak memory.',
      '比较单层所有头的完整分数矩阵与整套 KV 缓存。这两项分别估算，实际峰值还受实现影响。']},
  {section:2,Figure:Cross,name:['Cross-attention','交叉注意力'],
    prompt:['Two words query three image regions. Divide dot products by √2. Change one value and check which weights and outputs move. Then hide its key before Softmax.',
      '两个词查询三个图像区域，点积除以 √2。改变一个值，观察权重和输出各自如何变化，再在 Softmax 前遮住对应的键。']},
  {section:11,Figure:Positions,name:['Sinusoids','正弦位置编码'],
    prompt:['Hold Δ fixed and move t. Compare the two vectors and their dot product. The plots use cosine horizontally and sine vertically.',
      '固定间隔 Δ 平移 t，比较两个向量及其点积。图中横轴为余弦，纵轴为正弦。']},
]
