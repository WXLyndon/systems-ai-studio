import { useState } from 'react'
import { useMaterial } from '../StudyItem'
import { Bars, Slider, Switch, type Experiment } from '../StudyChapter'
import { attention, budget, headShape } from './model'

const fmt=(x:number)=>Number(x.toFixed(4))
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
  useMaterial(message+'\ncausal='+!!mask+', scaled='+!!scale+', Δ='+delta+'\nscores before mask, weights after mask: '+JSON.stringify(data)+'\n'+result)
  return <>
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
  </>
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
  const t=2**power
  const {matrix,cache}=budget(t)
  const result='T = '+t+' · B=1, L=12, H=8, D=512 · 2 B/element'
  useMaterial(result+'\nOne full score layer MiB='+matrix+', all KV layers MiB='+cache)
  return <>
    <Slider label="log₂ T" min={7} max={15} value={power} set={setPower}/>
    <Bars labels={en?['Scores × 1 layer','KV × 12 layers']:['单层完整分数','12 层 KV']} values={[matrix,cache]} unit=" MiB"/>
    <output>{result}</output>
  </>
}

export const labs:Experiment[]=[
  {section:4,Figure:Heatmap,name:['Mask test','掩码检验'],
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
]
