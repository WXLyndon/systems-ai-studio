import { useState } from 'react'
import { useDynamicExample } from '../StudyItem'
import { Bars, Slider, Switch, type Experiment } from '../StudyChapter'
import { attention, attentionRows, wordOrder, budget, crossAttention, headShape, positionPair, scalingComparison } from './model'

const fmt=(x:number)=>Number(x.toFixed(4))
function Mix({en}:{en:boolean}) {
  const [share,set]=useState(75)
  const p=share/100
  const result=fmt(p)+' × 2 + '+fmt(1-p)+' × 8 = '+fmt(p*2+(1-p)*8)
  const example=useDynamicExample('Two scalar values. O = '+result)
  return <div data-example={example}>
    <Slider label={en?'Share of 2 (%)':'2 的权重 (%)'} value={share} set={set} min={0} max={100} step={5}/>
    <Bars labels={['V₀ = 2','V₁ = 8']} values={[share,100-share]} max={100} unit="%"/>
    <output>{result}</output>
  </div>
}

function Steps({en}:{en:boolean}) {
  const [step,setStep]=useState(0)
  const [v,setV]=useState(6)
  const [index,choose]=useState(0)
  const rows=attentionRows(v)
  const {scores,weights,output}=rows[index]
  const pair=(a:number[])=>'['+a.map(fmt).join(', ')+']'
  const stages=en?['1 · Scores','2 · Weights','3 · Output']:['1 · 打分','2 · 权重','3 · 输出']
  const input='Q = K = [[1,0], [0,1]] · V = [[2], ['+v+']]'
  const lines=[
    'Q'+index+' Kᵀ / √2 = '+(index?'[0, 1]':'[1, 0]')+' / √2 ≈ '+pair(scores),
    'exp(S) ≈ '+pair(scores.map(Math.exp))+' → ÷ '+fmt(scores.map(Math.exp).reduce((a,b)=>a+b))+' → '+pair(weights),
    'O'+index+' ≈ '+fmt(weights[0])+' × 2 + '+fmt(weights[1])+' × '+v+' ≈ '+fmt(output[0]),
  ].slice(0,step+1)
  const values=rows.map(r=>[r.scores,r.weights,r.output][step])
  const example=useDynamicExample([input,...lines,stages[step]+' '+values.map(pair).join(' ')].join('\n'))
  return <div className="attention-steps" data-example={example}>
    <p className="guide">{input}</p>
    <Switch choices={['Q0','Q1']} index={index} set={choose}/>
    <Switch choices={stages} index={step} set={setStep}/>
    <div className="row-matrix">{values.map((row,i)=><div key={i} className={i===index?'active':''}>
      <b>Q{i}</b>{row.map((x,j)=><span key={j}>{fmt(x)}</span>)}
    </div>)}</div>
    <output>{lines.map(line=><div key={line}>{line}</div>)}</output>
    {step===2 && <Slider label="V₁" value={v} set={setV} min={0} max={10}/>}
  </div>
}

function Split({en}:{en:boolean}) {
  const [separate,set]=useState(0)
  const labels=en?['Before split','Two heads']:['拆头前','两个头']
  const rows=['a','red','bike'].map((token,i)=>({token,features:Array.from({length:4},(_,j)=>4*i+j+1)}))
  const example=useDynamicExample('Projected Q, '+labels[separate]+' (1,3,4) → (1,3,2,2) → (1,2,3,2). '+JSON.stringify(rows)+' Head 1 takes features 1–2 per row. Head 2 takes features 3–4.')
  return <div data-example={example}>
    <Switch choices={labels} index={separate} set={set}/>
    <div className="split-heads">{Array.from({length:separate?2:1},(_,i)=><div className="row-matrix" key={i}>
      <strong>{separate?(en?'Head ':'头 ')+(i+1):'Q'}</strong>
      {rows.map(({token,features})=><div key={token}><b>{token}</b>
        {features.map((x,j)=>(!separate || Math.floor(j/2)===i) &&
          <span key={j} className={j<2?'first':'second'}>{x}</span>)}
      </div>)}
    </div>)}</div>
    <output>{separate?'(1, 3, 4) → (1, 3, 2, 2) → (1, 2, 3, 2)':'B = 1 · T = 3 · D = 4'}</output>
  </div>
}

function Order({en}:{en:boolean}) {
  const [swap,flip]=useState(0)
  const [position,enable]=useState(0)
  const {words,vectors,dog}=wordOrder(!!swap,!!position)
  const result='dog → ['+dog.map(fmt).join(', ')+']'
  const rule=position?'P = [[0,0], [1,0], [2,0]]':'P = 0'
  const example=useDynamicExample('Unmasked Q = K = V = E + P, dog=[1,0], chases=[1,1], cat=[0,1]. '+rule+' '+words+' '+JSON.stringify(vectors)+' '+result)
  return <div data-example={example}>
    <Switch choices={en?['Dog first','Cat first']:['dog 在前','cat 在前']} index={swap} set={flip}/>
    <Switch choices={en?['No position','Add position']:['不加位置','加上位置']} index={position} set={enable}/>
    <p className="guide">Q = K = V = E + P · {rule}</p>
    <div className="study-cells">{words.map((w,i)=><div key={w}>
      <small>{w}</small>[{vectors[i].join(', ')}]
    </div>)}</div>
    <output>{result}</output>
  </div>
}

function Block({en}:{en:boolean}) {
  const [part,set]=useState(0)
  const stages=en?['Mix tokens','Transform each token']:['跨词交流','逐词加工']
  const notes=en?[
    'Normalize each token. Use causal multi-head attention to read its prefix, then add the original X.',
    'Normalize U. Apply the same nonlinear feed-forward network to each row separately. Add U back.',
  ]:[
    '先对每个词元做层归一化。因果多头注意力读取允许的前文和自身，再加回原输入 X。',
    '对 U 做层归一化。每行单独通过同一个含非线性的前馈网络，再加回 U。',
  ]
  const branches=['LN₁ → '+(en?'Causal MHA':'因果多头注意力'),'LN₂ → FFN']
  const example=useDynamicExample('X = token + position, U = X + MHA(LN₁(X)), Y = U + FFN(LN₂(U)). X,U,Y: (B,T,D). '+notes[part])
  return <div data-example={example}>
    <Switch choices={stages} index={part} set={set}/>
    <div className="block-flow">
      <strong>X · {en?'Embedding + position':'词嵌入 + 位置'}</strong>
      {branches.map((branch,i)=><div className={i===part?'active':''} key={i}>
        <div className="branch"><span>↓ {branch} ↓</span><b>+ {i?'U':'X'}</b></div>
        <strong>{i?'Y':'U'} · (B, T, D)</strong>
      </div>)}
    </div>
    <p className="guide" aria-live="polite">{notes[part]}</p>
  </div>
}

function Regions() {
  return <svg className="study-chart" viewBox="0 0 360 78" aria-label="K0 · K1 · K2" role="img">
    {[0,1,2].map(i=><g key={i} transform={'translate('+(i*120)+' 0)'}>
      <g fill="none" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        {i!==0 && <g stroke="#88d9ce"><circle cx={i===1?60:32} cy={i===1?32:41} r={i===1?24:16}/>
          {i===2 && <circle cx="88" cy="41" r="16"/>}</g>}
        {i!==1 && <path stroke="#ff7964" d="M32 41L47 19L58 41H32 M58 41L78 19H47 M88 41L75 11H84 M47 19L44 12H38H50"/>}
      </g>
      <text x="60" y="72" textAnchor="middle" fontSize="12" fill="#d9e1ef">K{i}</text>
    </g>)}
  </svg>
}

function MaskTest({en,inline}:{en:boolean;inline?:boolean}) {
  if(inline) return <Heatmap en={en}/>
  return <><Heatmap en={en}/><Scaling en={en}/></>
}

function Heatmap({en}:{en:boolean}) {
  const [mask,setMask]=useState(1)
  const [scale,setScale]=useState(1)
  const [delta,setDelta]=useState(0)
  const [row,setRow]=useState(1)
  const [pad,setPad]=useState(0)
  const blocked=(i:number,j:number)=>(!!mask && j>i) || (!!pad && j===0)
  const data=attention(!!mask,!!scale,delta,!!pad)
  const before=attention(!!mask,!!scale,0,!!pad)
  const change=Math.max(...data.slice(0,2).flatMap((r,i)=>r.output.map((x,c)=>Math.abs(x-before[i].output[c]))))
  const message='Q = [[1,0],[0,1],[1,1]], K = Q except K₂ = ['+(1+delta)+', '+(1+delta)+'], V = [[2,0],[0,8],['+(4+2*delta)+','+(4+2*delta)+']]'
  const result='O['+row+'] = ['+data[row].output.map(fmt).join(', ')+'] · max |Δ prefix| = '+fmt(change)
  const example=useDynamicExample(message+'\ncausal='+!!mask+', scaled='+!!scale+', Δ='+delta+', padFirst='+!!pad+'\nscores before mask, weights after mask: '+JSON.stringify(data)+'\n'+result)
  return <div data-example={example}>
    <Switch choices={en?['Full','Causal']:['双向','因果']} index={mask} set={setMask}/>
    <Switch choices={en?['All keys valid','K0 is PAD']:['无填充','K0 是 PAD']} index={pad} set={setPad}/>
    <Switch choices={['QKᵀ','QKᵀ / √2']} index={scale} set={setScale}/>
    <Slider label="Δ K₂" min={0} max={5} step={.5} value={delta} set={setDelta}/>
    <p className="guide">{message}</p>
    <svg className="study-chart" viewBox="0 0 390 188" role="img" aria-label={en?'Attention weights':'注意力权重'}>
      {[0,1,2].map(i=><g key={i} fontSize="13" fill="#cdd6e8" textAnchor="middle">
        <text x={100+i*107} y="22">K{i}</text>
        <text x="24" y={59+i*49} fill={i===row?'#ffab80':'#cdd6e8'}>Q{i}</text>
        {data[i].weights.map((w,j)=><g key={j}>
          <rect x={49+j*107} y={32+i*49} width="102" height="44" rx="6"
            fill={blocked(i,j)?'#1b212b':'rgba(89,215,176,'+(.08+.82*w)+')'} stroke={row===i?'#ffab80':'none'}/>
          <text x={100+j*107} y={59+i*49} fill={w>.48?'#091814':'#f2f7ff'}>{blocked(i,j)?'×':w.toFixed(3)}</text>
        </g>)}
      </g>)}
    </svg>
    <Switch choices={['Q0','Q1','Q2']} index={row} set={setRow}/>
    <output>S[{row}] = [{data[row].scores.map((x,j)=>blocked(row,j)?'−∞':fmt(x)).join(', ')}]<br/>{result}
      {row===0 && !!mask && !!pad && <><br/>{en?'No valid key. This demo explicitly returns zero.':'没有可见的键，本例显式返回零向量。'}</>}
    </output>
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

function Heads({en,inline}:{en:boolean;inline?:boolean}) {
  return inline?<Split en={en}/>:<><Split en={en}/><HeadBudget en={en}/></>
}

function HeadBudget({en}:{en:boolean}) {
  const [power,setPower]=useState(3)
  const [t,setT]=useState(32)
  const h=2**power
  const shape=headShape(h,t)
  const result='(1, '+t+', 512) → (1, '+h+', '+t+', '+shape.depth+') · √d = '+fmt(shape.divisor)
  const example=useDynamicExample(result+'\n'+JSON.stringify(shape))
  return <div data-example={example}>
    <p className="guide">{en?'Optional · Compare the score counts at fixed length and width 512.':'选学 · 换成宽度 512 的例子，固定长度，比较不同头数的分数数量。'}</p>
    <Slider label="log₂ H" min={0} max={5} value={power} set={setPower}/>
    <Slider label="T" min={8} max={128} step={8} value={t} set={setT}/>
    <Bars labels={['1 head','H='+h]} values={[t*t,shape.scores]}/>
    <output>{result}<br/>{en?'Projection weights':'投影权重数'} = {shape.params}</output>
  </div>
}

function Patches({en}:{en:boolean}) {
  const [index,setIndex]=useState(1)
  const p=[8,16,32][index]
  const side=224/p,t=side**2+1
  const result='P='+p+' · '+side+' × '+side+' + 1 = '+t+' · T² = '+t*t
  const example=useDynamicExample('224×224 RGB, CLS, patch width='+3*p*p+'\n'+result)
  return <div data-example={example}>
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
  </div>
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
  const example=useDynamicExample('Cross attention: Q₀ after a predicts red, Q₁ after a red predicts bike. Regions: frame, wheel, whole bike. Q₀=K₀=[1,0], Q₁=K₁=[0,1], K₂=[1,1], V=[[2,0],[0,8],['+(4+delta)+',4]]. Last key hidden='+!!hide+', Δ V[2,0]='+delta+'; '+JSON.stringify(rows))
  return <div data-example={example}>
    <Regions/>
    <Switch choices={en?['All regions','Hide region 2']:['全部区域','遮住区域 2']} index={hide} set={setHide}/>
    <Slider label="Δ V[2,0]" min={-4} max={8} value={delta} set={set}/>
    <p className="guide">a → Q₀ → red · a red → Q₁ → bike<br/>Q₀ = K₀ = [1, 0] · Q₁ = K₁ = [0, 1] · K₂ = [1, 1]<br/>V = [[2, 0], [0, 8], [{4+delta}, 4]]</p>
    {rows.map(({weights},i)=><div className="study-cells" key={i}>{weights.map((w,j)=>
      <div key={j} style={{backgroundColor:'rgba(72,211,177,'+(0.04+0.35*w)+')'}}><small>{['red','bike'][i]} → {(en?['frame','wheel','both']:['车架','车轮','整车'])[j]}</small>{fmt(w)}</div>)}</div>)}
    <output>{result.join(' · ')}<br/>Δ O[:,0] = [{rows.map(r=>fmt(delta*r.weights[2])).join(', ')}]</output>
  </div>
}

function Positions({en}:{en:boolean}) {
  const [t,set]=useState(1)
  const [gap,move]=useState(2)
  const {left,right,dot}=positionPair(t,gap)
  const result='P('+t+') · P('+(t+gap)+') = '+fmt(dot)
  const example=useDynamicExample('Sinusoidal positions D=4, offset='+gap+', '+JSON.stringify({left,right})+'; '+result)
  return <div data-example={example}>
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
  </div>
}

export const labs:Experiment[]=[
  {section:1,Figure:Mix,name:['Value mix','加权取值'],
    prompt:['Two regions supply 2 and 8. Give 2 a larger share. Which way should the result move?',
      '两块区域分别提供 2 和 8。把更多权重给 2，结果会往哪个方向走？']},
  {section:2,Figure:Cross,name:['Cross-attention','交叉注意力'],
    prompt:['Use the state after “a” to predict red and the state after “a red” to predict bike. Each reads the frame, wheel and whole bike (regions 0–2). Change the last value, then hide its key. Section 03 explains the weights.',
      '读完 a 后预测 red，读完 a red 后预测 bike。两次都能查看车架、车轮和整车（区域 0–2）。改整车的值，再遮住它的键。权重怎么算留到第 03 节。']},
  {section:3,Figure:Steps,Detail:Scaling,name:['Row by row','逐行计算'],
    prompt:['Pick a query. Follow the highlighted row from scores through Softmax to output. Change V₁ and check whether the weights change.',
      '选一个查询，沿高亮行从打分走到权重和输出。最后调 V₁，再回看权重变了吗？']},
  {section:4,Figure:MaskTest,name:['Mask test','掩码检验'],
    prompt:['Increase both components of K₂ by Δ and of V₂ by 2Δ. Compare rows 0 and 1 against Δ = 0. Then compare full and causal. Mark K0 as PAD and inspect Q0.',
      '把 K₂ 的两个分量都加 Δ，V₂ 的两个分量都加 2Δ。以 Δ = 0 为基准，对比前两行变化。再切换双向和因果。把 K0 设为 PAD，查看 Q0。']},
  {section:5,Figure:Heads,Detail:HeadBudget,name:['Head shapes','拆分多头'],
    prompt:['Each row is a projected query. Which head gets the 7 and 8 in the red row? Split the features and check.',
      '每行是一个词的查询向量。red 这一行的 7 和 8 分到哪个头？拆开看看。']},
  {section:6,Figure:Order,name:['Word order','交换词序'],
    prompt:['Track the output at dog when you exchange dog and cat. Repeat after adding a fixed vector to each slot. Use full attention throughout.',
      '用双向注意力，交换 dog 和 cat，盯住 dog 的输出。再给每个槽位加上固定向量，重复一次。']},
  {section:7,Figure:Block,name:['Block flow','模块数据流'],
    prompt:['Follow the two branches of the first block. Which input is added back at the end of each branch?',
      '沿第一个模块走过两条分支。每条分支末尾加回的是哪个输入？']},
  {section:8,Figure:Patches,name:['Patch grid','图像块'],
    prompt:['Change patch size for the same 224 × 224 scene. Check patch width and the score count per head.',
      '对同一幅 224 × 224 场景改变块大小，检查每块的向量长度和每头的分数元素数量。']},
  {section:9,Figure:Cache,name:['KV budget','缓存估算'],
    prompt:['Compare one materialized score matrix per head in a layer with the entire KV cache. These are separate estimates, not peak memory.',
      '比较单层所有头的完整分数矩阵与整套 KV 缓存。这两项分别估算，实际峰值还受实现影响。']},
  {section:11,Figure:Positions,name:['Sinusoids','正弦位置编码'],
    prompt:['Hold Δ fixed and move t. Compare the two vectors and their dot product. The plots use cosine horizontally and sine vertically.',
      '固定间隔 Δ 平移 t，比较两个向量及其点积。图中横轴为余弦，纵轴为正弦。']},
]
