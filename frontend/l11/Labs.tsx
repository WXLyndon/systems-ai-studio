import { useState } from 'react'
import { useDynamicExample } from '../StudyItem'
import { Bars, Slider, Switch, type Experiment } from '../StudyChapter'
import { batch, lowPrecision, pipeline, replay, ring, roofline, stateMB, tokenMeans } from './model'

function Batch({en}:{en:boolean}) {
  const [d,setD]=useState(4)
  const [b,setB]=useState(8)
  const [a,setA]=useState(2)
  const size=batch(d,b,a)
  const result='B = D × b × A = '+d+' × '+b+' × '+a+' = '+size.global
  const exampleId=useDynamicExample(result+' examples per update, '+size.local+' per replica')
  return <div data-example={exampleId}>
    <Slider label={en?'Replicas D':'副本 D'} min={1} max={16} value={d} set={setD}/>
    <Slider label={en?'Microbatch b':'微批 b'} min={1} max={32} value={b} set={setB}/>
    <Slider label={en?'Rounds A':'累积 A'} min={1} max={8} value={a} set={setA}/>
    <Bars labels={en?['One round','One replica','All replicas']:['单卡单轮','单卡累积','全部副本']} values={[b,size.local,size.global]}/>
    <output>{result}</output>
  </div>
}

function Reduce({en}:{en:boolean}) {
  const [count,setCount]=useState(1)
  const {rankMean,tokenMean,scaled}=tokenMeans(count)
  const result='rank 0 → [1, 3] · rank 1 → '+count+' × [8]'
  const exampleId=useDynamicExample(result+'\nDDP of means='+(rankMean??'undefined')+', token mean='+tokenMean+', scaled sums='+scaled)
  return <div data-example={exampleId}>
    <Slider label={en?'Tokens on rank 1':'进程 1 词元数'} min={0} max={8} value={count} set={setCount}/>
    <p className="guide">{result}</p>
    {rankMean===null
      ? <p>{en?'Rank 1 has no mean. Use a zero local sum and still synchronize.':'进程 1 的均值无定义。用零作为局部和，仍需参加同步。'}</p>
      : <Bars labels={en?['Rank mean','Token mean']:['平均局部均值','全局词元均值']} values={[rankMean,tokenMean]}/>}
    <output>N = {2+count} · D/N = 2/{2+count}<br/>
      ({scaled[0].toFixed(3)} + {scaled[1].toFixed(3)}) / 2 ≈ {tokenMean.toFixed(3)}</output>
  </div>
}

function Ring({en}:{en:boolean}) {
  const [d,setD]=useState(4)
  const [gbps,setGbps]=useState(25)
  const [windowMs,setWindow]=useState(0)
  const {sent,rounds,comm,computeMs,exposed,step}=ring(d,400,gbps,windowMs)
  const result='D='+d+' · '+rounds+' × 5 μs + '+Number(sent.toFixed(2))+' MB / '+gbps+' GB/s ≈ '+comm.toFixed(3)+' ms'
  const exampleId=useDynamicExample(result+'\nS=400 MB, overlap window='+windowMs+' ms, compute='+computeMs+' ms, step='+step+' ms')
  return <div data-example={exampleId}>
    <Slider label={en?'Ranks D':'进程 D'} min={1} max={16} value={d} set={setD}/>
    <Slider label={en?'Link GB/s':'带宽 GB/s'} min={5} max={100} step={5} value={gbps} set={setGbps}/>
    <Slider label={en?'Overlap ms':'重叠窗口 ms'} min={0} max={computeMs} value={windowMs} set={setWindow}/>
    <Bars labels={en?['Compute','Transfer','Exposed','Step']:['计算','通信','额外等待','单步总计']}
      values={[computeMs,comm,exposed,step]} unit=" ms"/>
    <output>{result}<br/>{computeMs} + {exposed.toFixed(3)} = {step.toFixed(3)} ms</output>
  </div>
}

function Sharding({en}:{en:boolean}) {
  const [power,setPower]=useState(2)
  const [million,setMillion]=useState(1)
  const d=2**power
  const values=stateMB(million,d)
  const result='P = '+million+' M · D = '+d+' · 2 + 2 + 12 B/param'
  const exampleId=useDynamicExample(result+'\nDDP, ZeRO stages 1/2/3 persistent MB per rank = '+values)
  return <div data-example={exampleId}>
    <Slider label={en?'Parameters (M)':'参数量（百万）'} min={1} max={100} value={million} set={setMillion}/>
    <Slider label="log₂ D" min={0} max={5} value={power} set={setPower}/>
    <Bars labels={['DDP','ZeRO 1','ZeRO 2','ZeRO 3']} values={values} unit=" MB"/>
    <output>{result}</output>
  </div>
}

function Pipeline({en}:{en:boolean}) {
  const [p,setP]=useState(4)
  const [m,setM]=useState(4)
  const {slots,rows,utilization}=pipeline(p,m)
  const w=420/slots
  const result='p = '+p+' · m = '+m+' · U = '+m+'/'+slots+' ≈ '+(100*utilization).toFixed(1)+'%'
  const exampleId=useDynamicExample('Balanced forward schedule, stages × microbatches. '+result)
  return <div data-example={exampleId}>
    <Slider label={en?'Stages p':'阶段 p'} value={p} set={setP} min={1} max={6}/>
    <Slider label={en?'Microbatches m':'微批 m'} value={m} set={setM} min={1} max={12}/>
    <svg className="study-chart" viewBox={'0 0 470 '+(p*34+38)} role="img"
      aria-label={en?'Forward slots by pipeline stage':'各流水线阶段的前向时间格'}>
      <text x="40" y="18" fill="#b9c4d2" fontSize="13">{en?'Time →':'时间 →'}</text>
      {rows.map((row,i)=><g key={i} transform={'translate(0,'+(26+i*34)+')'} fontSize="13" textAnchor="middle">
        <text x="20" y="19" fill="#b9c4d2">S{i+1}</text>
        {row.map((n,t)=><g key={t} transform={'translate('+(40+w*t)+',0)'}>
          <rect width={w-3} height="30" rx="4" fill={n===0?'#242d3c':n%2?'#57c6ab':'#ffad79'}/>
          {n>0 && <text x={(w-3)/2} y="20" fill="#121b27">{n}</text>}
        </g>)}
      </g>)}
    </svg>
    <output>{result}</output>
  </div>
}

function Replay({en}:{en:boolean}) {
  const [index,setIndex]=useState(2)
  const lengths=[1,2,4,8,16]
  const k=lengths[index]
  const {starts,extra,peak}=replay(16,k)
  const result='L = 16 · k = '+k+' · '+starts+' + '+extra+' = '+peak
  const exampleId=useDynamicExample('Layer inputs at peak = segment starts + extra replay tensors. '+result)
  return <div data-example={exampleId}>
    <Switch choices={lengths.map(n=>'k='+n)} index={index} set={setIndex}/>
    <Bars labels={en?['Save all','Starts','Extra','Replay peak']:['全量保存','段首','重算新增','重算峰值']} values={[16,starts,extra,peak]}/>
    <output>{result}</output>
  </div>
}

function Roofline({en}:{en:boolean}) {
  const [n,setN]=useState(192)
  const [bw,setBW]=useState(1000)
  const {intensity,ridge,peak,limit,compute,transfer}=roofline(n,bw)
  const bound=intensity===ridge?(en?'Balanced':'平衡点'):intensity<ridge?(en?'Bandwidth bound':'访存受限'):(en?'Compute bound':'计算受限')
  const result=bound+' · '+limit+' TFLOP/s\nt ≥ '+Number(Math.max(compute,transfer).toPrecision(4))+' μs'
  const exampleId=useDynamicExample('Roofline, C = AB, 2 B/element, n='+n+', peak='+peak+' TFLOP/s, '+bw+' GB/s, I='+intensity+' FLOP/B. '+result)
  return <div data-example={exampleId}>
    <Slider label={en?'Matrix n':'矩阵边长 n'} min={96} max={1536} step={96} value={n} set={setN}/>
    <Slider label="HBM GB/s" min={250} max={2000} step={250} value={bw} set={setBW}/>
    <p className="guide">{en?'Peak':'峰值'} {peak} TFLOP/s · I = {intensity} FLOP/B · {en?'Ridge':'拐点'} {Number(ridge.toFixed(2))} FLOP/B</p>
    <Bars labels={en?['Compute','HBM']:['计算','HBM 搬运']} values={[compute,transfer]} unit=" μs"/>
    <output style={{whiteSpace:'pre-line'}}>{result}</output>
  </div>
}

function Precision({en}:{en:boolean}) {
  const [power,setPower]=useState(-8)
  const [factor,setFactor]=useState(0)
  const [scale,setScale]=useState(16)
  const x=Math.fround([1,1.001][factor]*10**power)
  const shown=(n:number)=>Number(n.toPrecision(7))
  const half=lowPrecision(x,'FP16'), bf=lowPrecision(x,'BF16')
  const scaled=lowPrecision(x*2**scale,'FP16')
  const result='FP16(g × 2^'+scale+') = '+shown(scaled)+' → '+shown(scaled/2**scale)
  const exampleId=useDynamicExample('Gradient g='+x+' in FP32, FP16='+half+', BF16='+bf+'. '+result)
  return <div data-example={exampleId}>
    <Switch choices={['1 × 10ⁿ','1.001 × 10ⁿ']} index={factor} set={setFactor}/>
    <Slider label={en?'Exponent n':'指数 n'} min={-10} max={6} value={power} set={setPower}/>
    <div className="study-cells precision-values">{[x,half,bf].map((v,i)=><div key={i}><small>{['FP32','FP16','BF16'][i]}</small>{shown(v)}</div>)}</div>
    <Slider label="log₂ S" min={0} max={20} value={scale} set={setScale}/>
    <output>{result}<br/>{!Number.isFinite(scaled)?(en?'Overflow · skip update':'溢出 · 跳过更新'):
      scaled===0?(en?'Underflow · try a larger S':'下溢为零 · 尝试增大 S'):(en?'Unscaled in FP32':'在 FP32 中还原')}</output>
  </div>
}

export const labs:Experiment[]=[
  {section:1,Figure:Batch,name:['Batch','全局批次'],
    prompt:['Halve the microbatch and keep the global batch fixed by adjusting accumulation. What changes per forward pass?',
      '将微批减半，调整累积轮数以保持全局批次不变。单次前向处理多少样本？']},
  {section:2,Figure:Reduce,inDetail:true,name:['DDP mean','归约权重'],
    prompt:['Rank 0 contributes [1, 3]. Rank 1 contributes 8 per token. Try one, two and zero tokens. Compare averaging local means with averaging local sums scaled by D/N.',
      '进程 0 贡献 [1, 3]，进程 1 每词元贡献 8。依次试 1、2、0 个词元。对比局部均值的平均值与按 D/N 缩放的局部和的平均值。']},
  {section:4,Figure:Ring,name:['Ring cost','通信开销'],
    prompt:['For a separate 400 MB buffer and 40 ms of compute, find the overlap window that hides the transfer. Reduce bandwidth and try again.',
      '单独考虑 400 MB 缓冲区与 40 ms 计算，找出能完全覆盖通信的重叠窗口。再降低带宽试试。']},
  {section:6,Figure:Sharding,inDetail:true,name:['State','状态分片'],
    prompt:['Compare persistent MB per rank. Shard optimizer state first, then gradients and finally weights. Which parts remain replicated at stage 2?',
      '对比每个进程的常驻显存。依次切分优化器状态、梯度和权重。第二阶段还完整保留哪些张量？']},
  {section:7,Figure:Pipeline,name:['Pipeline','流水线'],
    prompt:['Read each row as one stage. Follow a numbered microbatch diagonally, then change m and count idle cells in the balanced forward pass.',
      '每行是一个阶段。沿对角线追踪同一个编号的微批，改变 m，数一数均衡前向中的空闲格。']},
  {section:8,Figure:Replay,name:['Replay','激活重算'],
    prompt:['With 16 equal-size inputs, sweep segment length k. Which choice minimizes the number of live inputs at peak?',
      '16 份输入等大。依次改变每段层数 k，哪种选择能让峰值时同时存活的输入最少？']},
  {section:11,Figure:Roofline,name:['Roofline','算术强度'],
    prompt:['For square matrices with two-byte elements, try n = 192, 384 and 768. Compare the two time floors. Then double the bandwidth.',
      '每个元素占两字节。把方阵边长依次设为 192、384、768，比较计算和搬运各需多长时间，再把带宽翻倍。']},
  {section:12,Figure:Precision,name:['Precision','混合精度'],
    prompt:['Compare a gradient of 10⁻⁸ before and after scaling. BF16 covers a wider range but rounds more coarsely near 1. Try 1.001 at n = 0, then 10⁵. Can increasing S hurt?',
      '对照缩放前后的 10⁻⁸ 梯度。BF16 范围更广，但在 1 附近分得更粗。再试 n = 0 时的 1.001 和 n = 5 时的十万。增大 S 什么时候会适得其反？']},
]
