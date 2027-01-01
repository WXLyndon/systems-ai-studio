import { useState } from 'react'
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { useDynamicExample, useStudyItem } from '../StudyItem'
import type { Language } from '../journal'
import { Parallel } from '../lessonUI'
import { navigationColumns } from '../Chapter'
import { normBackward, dropout, convolve, inputGradient, square, costs, field, initial, kernels, normalization, pool, residual } from './model'
import './vision.css'

type Props = {language:Language;focus?:'filter'|'shape'|'pool'|'field'|'batch'|'layer'|'modes'|'skip'|'mask'}
type Matrix = number[][]
const fmt = (n:number)=>String(+n.toFixed(3))

function Choices({options,value,pick}:{options:string[];value:number;pick:(i:number)=>void}) {
  return <div className="l4-switch">{options.map((s,i)=><button key={i} aria-pressed={value===i}
    onClick={()=>pick(i)}>{s}</button>)}</div>
}

function Grid({label,values,mark,select}:{label:string;values:Matrix;mark?:(i:number,j:number)=>boolean;select?:(i:number,j:number)=>void}) {
  const max = Math.max(...values.flat().map(Math.abs)) || 1
  return <div className="cnn-grid">
    <div>{label}</div>
    <div className="cnn-tiles" style={{gridTemplateColumns:`repeat(${values[0].length},1fr)`}}>
      {values.flatMap((row,i)=>row.map((v,j)=>{
        const style = {backgroundColor:`rgba(${v<0?'255,123,90':'72,211,177'},${0.03+Math.abs(v)/max*0.3})`}
        const lit = mark?.(i,j)
        const key = i+'-'+j
        return select ? <button key={key} style={style} aria-pressed={lit} aria-label={`${label} [${i}, ${j}] = ${v}`}
          onClick={()=>select(i,j)}>{fmt(v)}</button>
          : <span key={key} style={style} className={lit?'lit':''}>{fmt(v)}</span>
      }))}
    </div>
  </div>
}

function Range({label,value,min,max,step=1,set}:{label:string;value:number;min:number;max:number;step?:number;set:(n:number)=>void}) {
  return <label className="cnn-range">{label}<input type="range" aria-label={label}
    value={value} min={min} max={max} step={step} onChange={e=>set(e.target.valueAsNumber)}/><b>{value}</b></label>
}

function WindowLab({language,focus}:Props) {
  const en=language==='en'
  const [filter,setFilter]=useState(0)
  const [stride,setStride]=useState(1)
  const [pad,setPad]=useState(0)
  const [position,setPosition]=useState(0)
  const kernel = kernels[filter]
  const {input,output,side,terms} = convolve(kernel,stride,pad)
  const row=Math.floor(position/side), col=position%side
  const dx=col*stride, dy=row*stride
  const pieces = terms(row,col)
  const example=useDynamicExample(`Slide the kernel without flipping it. Hout=floor((5+2P−3)/S)+1. S=${stride}, P=${pad}, kernel=${JSON.stringify(kernel)}, window=(${row},${col}), products=[${pieces}]. Sum them and check the output.`)
  const dot = pieces.map(v=>v<0?'('+v+')':String(v)).join(' + ')
  const prev=en?'Previous window':'上一个窗口',next=en?'Next window':'下一个窗口'
  return <section className="l4-board cnn-demo" data-example={example}>
    <div className="row"><h3>{en?'Sliding window':'滑动窗口'}</h3>
      {focus!=='shape' && <Choices options={en?['Edge','Reverse','Center']:['边缘','反向','中心']} value={filter} pick={setFilter}/>}</div>
    {focus!=='filter' && <div className="cnn-controls">
      <Choices options={['S = 1','S = 2']} value={stride-1} pick={n=>{setStride(n+1);setPosition(0)}}/>
      <Choices options={['P = 0','P = 1']} value={pad} pick={n=>{setPad(n);setPosition(0)}}/>
    </div>}
    <div className="cnn-matrices convolution">
      <Grid label={en?'Input + padding':'含填充的输入'} values={input} mark={(i,j)=>i>=dy&&i<dy+3&&j>=dx&&j<dx+3}/>
      <Grid label={en?'Kernel':'卷积核'} values={kernel}/>
      <Grid label={en?'Output':'输出'} values={output} mark={(i,j)=>i===row&&j===col} select={(i,j)=>setPosition(i*side+j)}/>
    </div>
    <div className="cnn-readout" aria-live="polite"><b>Y[{row}, {col}] = {output[row][col]}</b><span>{dot}</span></div>
    <div className="cnn-nav">
      <button className="icon" aria-label={prev} onClick={()=>setPosition(position-1)} disabled={!position}><ChevronLeft/></button>
      <span>{position+1} / {side*side} · {side} × {side}</span>
      <button className="icon" aria-label={next} onClick={()=>setPosition(position+1)} disabled={position===side*side-1}><ChevronRight/></button>
    </div>
    <Parallel language={language} text={focus==='filter'?['Select an output. Orange marks its input window. Read products row by row.','点选输出，橙框标出对应窗口。乘积按行排列。']:['Select any output or use the arrows. The orange outline tracks the input patch. Products are listed in row order. Try S = 2 and P = 1 together.',
      '点选任意输出，或按两侧箭头。橙框标出对应的输入窗口，乘积按行排列。试试同时设置 S = 2、P = 1。']}/>
  </section>
}

function InputGradientLab({language}:Props) {
  const en=language==='en'
  const [stride,setStride]=useState(1)
  const [pad,setPad]=useState(0)
  const [mode,setMode]=useState(0)
  const [[r,c],focus]=useState([2,2])
  const kernel=kernels[0]
  const {side}=convolve(kernel,stride,pad)
  const dy=square(side,(i,j)=>mode?j-i:1)
  const {dx,paths}=inputGradient(kernel,stride,pad,dy)
  const terms=paths[r][c]
  const contributions=square(side,()=>0)
  for(const {i,j,value} of terms) contributions[i][j]=value
  const covered=(i:number,j:number)=>terms.some(t=>t.i===i && t.j===j)
  const factor=(n:number)=>n<0?`(${n})`:String(n)
  const products=terms.map(t=>`${factor(dy[t.i][t.j])}×${factor(t.weight)}`).join(' + ')
  const label=`dX[${r}, ${c}] = ${dx[r][c]}`
  const example=useDynamicExample(`K rows=[−1, 0, 1], S=${stride}, P=${pad}, dY=${JSON.stringify(dy)}, dX=${JSON.stringify(dx)}. ${label} from ${terms.length} windows: ${products}`)
  return <section className="l4-board cnn-demo" data-example={example}>
    <div className="row">
      <h3>{en?'Trace one input gradient':'追踪一个输入梯度'}</h3>
      <button className="icon" aria-label={en?'Reset':'重置'} onClick={()=>{setStride(1);setPad(0);setMode(0);focus([2,2])}}><RotateCcw/></button>
    </div>
    <Parallel language={language} text={['Each row of K is [−1, 0, 1]. Pick a pixel in dX. Outlines on dY show all windows that used it. The last grid shows each window’s contribution, including zeros.',
      '卷积核 K 每行都是 [−1, 0, 1]。点选 dX 中的像素，dY 上的橙框标出用过它的窗口。最后一张图列出每个窗口的贡献，包括乘上零权重的项。']}/>
    <div className="cnn-controls">
      <Choices options={['S = 1','S = 2']} value={stride-1} pick={n=>setStride(n+1)}/>
      <Choices options={['P = 0','P = 1']} value={pad} pick={setPad}/>
      <Choices options={['dY = 1','dY = j − i']} value={mode} pick={setMode}/>
    </div>
    <div className="cnn-matrices input-gradient">
      <Grid label="dX" values={dx} mark={(i,j)=>i===r && j===c} select={(i,j)=>focus([i,j])}/>
      <Grid label="dY" values={dy} mark={covered}/>
      <Grid label={en?'Contributions':'各窗口贡献'} values={contributions} mark={covered}/>
    </div>
    <div className="cnn-readout" aria-live="polite">
      <b>{label}</b><span>{terms.length} {en?(terms.length===1?'window':'windows'):'个窗口'}</span><span>{products}</span>
    </div>
    <Parallel language={language} text={['At S = 1 and P = 0, compare a corner with the center. Why can nine paths sum to zero? Set dY to the column index j minus the row index i and check the sign again.',
      '固定 S = 1、P = 0，对比角点和中心。为什么九条路径相加可以为零？把上游梯度换成列号 j 减行号 i，再看中心梯度的符号。']}/>
  </section>
}

function PoolLab({language,focus}:Props) {
  const en=language==='en'
  const [mode,setMode]=useState(0)
  const [center,setCenter]=useState(0)
  const [show,reveal]=useState(false)
  const {input,output,gradient}=pool(mode===0,center===0)
  const example=useDynamicExample(focus?`Pooling K=2 S=1, ${mode?'mean':'max'}, X=${JSON.stringify(input)}, Y=${JSON.stringify(output)}`:`Overlapping ${mode?"mean":"max"} pools, K=2, S=1, input=${JSON.stringify(input)}. Compare how gradients accumulate at the center for unit upstream gradients.${show?" dX="+JSON.stringify(gradient):""}`)
  return <section className="l4-board cnn-demo" data-example={example}>
    <h3>{en?'Overlapping pools':'重叠池化'} · K = 2, S = 1</h3>
    <div className="cnn-controls">
      <Choices options={['Max','Mean']} value={mode} pick={setMode}/>
      <Choices options={['x₁₁ = 9','x₁₁ = 0']} value={center} pick={setCenter}/>
    </div>
    <div className="cnn-matrices">
      <Grid label="X" values={input} mark={(i,j)=>i===1&&j===1}/>
      <Grid label="Y" values={output}/>
      {show && <Grid label="∂L / ∂X" values={gradient} mark={(i,j)=>gradient[i][j]>0}/>}
    </div>
    {!focus && <><Parallel language={language} text={['Sum the four outputs. Predict the gradient at the center, then reveal it and switch the pooling rule.',
      '把四个输出加起来作为损失。先预测中心梯度，再揭晓并切换池化规则。']}/>
    <button className="secondary reveal" aria-expanded={show} onClick={()=>reveal(!show)}>
      {show?(en?'Hide gradients':'隐藏梯度'):(en?'Reveal gradients':'查看梯度')}</button>
    {show && <div className="cnn-readout"><b>∂L / ∂x₁₁ = {gradient[1][1]}</b><span>Σ ∂L / ∂X = {gradient.flat().reduce((a,b)=>a+b,0)}</span></div>}</>}
  </section>
}

function FieldLab({language,focus}:Props) {
  const en=language==='en'
  const [late,setLate]=useState(0)
  const [d,setD]=useState(1)
  const layers=field(!!late,d)
  const example=useDynamicExample(`Compare r′=r+(K−1)dj and j′=jS at fixed output size. Pool ${late?"last":"between convolutions"}, second dilation=${d}. ${layers.map(l=>l.name+" r="+l.span+" j="+l.jump).join(", ")}`)
  return <section className="l4-board cnn-demo" data-example={example}>
    <h3>{en?'Receptive field':'感受野'} · 32 × 32</h3>
    <Choices options={en?['Pool between','Pool last']:['中间池化','末尾池化']} value={late} pick={setLate}/>
    {!focus && <Range label={en?'Conv 2 dilation':'第二层膨胀率'} value={d} min={1} max={3} set={setD}/>}
    <div className="cnn-fields">{layers.map(v=><div key={v.name+v.span}>
      <strong>{v.name}</strong><div><i style={{width:v.span/32*100+'%'}}/></div>
      <b>r = {v.span} · j = {v.jump}</b><small>{v.side} × {v.side}</small>
    </div>)}</div>
    <Parallel language={language} text={focus?['Orange marks the span r on the input. Center spacing is j.','橙色表示原图上覆盖的跨度 r，相邻中心的间距是 j。']:['The orange square shows the theoretical span r on the original image. j is the center spacing. Compare the last layer while holding its output size fixed. Dilation leaves holes between taps.',
      '橙色方块表示在原图上的理论跨度 r，j 是相邻中心的间距。比较相同输出尺寸下最后一层的跨度。膨胀卷积的采样点之间留有空隙。']}/>
  </section>
}

function CostLab({language}:Props) {
  const en=language==='en'
  const [width,setWidth]=useState(16)
  const [side,setSide]=useState(32)
  const {plain,compressed,ratio,macs}=costs(width,side)
  const example=useDynamicExample(`Compare 3×3 with 1×1 → 3×3 → 1×1, no bias. Weights=128w+9w², w=${width}, side=${side}, MACs=${macs}. Double the side at fixed width.`)
  return <section className="l4-board cnn-demo" data-example={example}>
    <h3>{en?'Channel bottleneck':'通道瓶颈'} · 64 → {width} → 64</h3>
    <Range label={en?'Width':'瓶颈宽度'} value={width} min={8} max={64} step={8} set={setWidth}/>
    <Range label={en?'Map side':'特征图边长'} value={side} min={8} max={64} step={8} set={setSide}/>
    {[plain,compressed].map((n,i)=><div className="cnn-bar" key={i}>
      <span>{i?'1×1 → 3×3 → 1×1':'3×3'}</span>
      <div><i style={{width:(n/Math.max(plain,compressed)*100)+'%'}}/></div>
      <b>{n.toLocaleString('en-US')}</b></div>)}
    <div className="cnn-readout"><b>{fmt(100*ratio)}% {en?'of baseline weights':'基准权重比例'}</b>
      <span>{macs.toLocaleString('en-US')} MACs</span></div>
    <Parallel language={language} text={['Count convolution weights without bias. Double the map side at fixed width and compare the weight bars with the MAC count for one example.',
      '这里只统计卷积权重，忽略偏置。固定通道宽度，把特征图边长翻倍，比较权重条和单样本的乘加次数。']}/>
  </section>
}

function NormLab({language,focus}:Props) {
  const en=language==='en'
  const [mode,setMode]=useState(focus==='layer'?1:0)
  const [shift,setShift]=useState(0)
  const [running,setRunning]=useState(initial)
  const [count,setCount]=useState(0)
  const {input,used,normalized,next}=normalization(shift,(['BN','LN','eval'] as const)[mode],running)
  const example=useDynamicExample(`${["BN train","LN","BN eval"][mode]} NCHW (2,2,1,2), shift B=${shift}, X=${JSON.stringify(input)}, running updates=${count}, running=${JSON.stringify(running)}. Which values affect y(A₀)=(A₀−μ)/√(v+1e−5)? μ=${fmt(used.mean)}, v=${fmt(used.variance)}.`)
  return <section className="l4-board cnn-demo" data-example={example}>
    <h3>{en?'Which values affect A₀?':'哪些数会影响 A₀？'} · NCHW (2,2,1,2)</h3>
    {focus==='modes'?<Choices options={['BN train','BN eval']} value={mode/2} pick={i=>setMode(i*2)}/>:
      (!focus || focus==='layer') && <Choices options={['BN train','LN','BN eval']} value={mode} pick={setMode}/>}
    <Range label={en?'Shift B':'样本 B 偏移'} value={shift} min={-4} max={8} set={setShift}/>
    <Grid label="A / B · C₀ | C₁" values={input} mark={(i,j)=>mode===0?j<2:mode===1?i===0:false}/>
    <div className="cnn-readout" aria-live="polite">
      <b>y(A₀) = {fmt(normalized)}</b><span>μ = {fmt(used.mean)} · v = {fmt(used.variance)}</span>
    </div>
    {focus!=='batch' && <div className="cnn-controls">
      <button className="secondary" disabled={mode!==0} onClick={()=>{setRunning(next);setCount(count+1)}}>{en?'Update BN once':'更新一次 BN'}</button>
      <button className="icon" aria-label={en?'Reset statistics':'重置统计量'} onClick={()=>{setCount(0);setRunning(initial)}}><RotateCcw/></button>
      <span>#{count} · μᵣ {fmt(running.mean)} · vᵣ {fmt(running.variance)}</span>
    </div>}
    <Parallel language={language} text={focus==='batch'?['Each row represents an image. Orange marks the first channel.','每行一张图片。橙框标出了第一个通道。']:
      focus==='layer'?['Move sample B. Compare LN with BN train. Which one changes A₀? In LN the orange cells all belong to sample A.',
        '移动样本 B 的滑块，比较 LN 和 BN train。哪一种会改变 A₀？LN 的橙框全部落在样本 A 内。']:
      focus==='modes'?['Each update simulates one training batch. In eval the saved statistics stay fixed.','每点一次更新就模拟一次训练统计。切到 eval 后使用固定的统计量。']:['Rows are samples. Each channel occupies two columns. Orange cells supply the current statistics. Only the update button writes BN buffers (momentum 0.1). Try updating once, then switch to eval. γ = 1, β = 0, ε = 10⁻⁵.',
      '每行一个样本，每两列一个通道。橙框表示参与本次统计的值。点击更新才写入 BN 缓冲区（momentum 为 0.1）。先更新一次再切到 eval。γ = 1、β = 0、ε = 10⁻⁵。']}/>
  </section>
}

function SkipLab({language,focus}:Props) {
  const en=language==='en'
  const [x,setX]=useState(2)
  const [slope,setSlope]=useState(focus?0:-0.3)
  const [gate,setGate]=useState(0)
  const v=residual(x,slope,!!gate)
  const example=useDynamicExample(focus?`Identity x=${x}, F(x)=ax, a=${slope}, sum=${fmt(v.sum)}`:`Trace both gradient paths through ${gate?"ReLU(x+ax)":"x+ax"}. Compare cancellation at a=−1. x=${x}, a=${slope}`)
  return <section className="l4-board cnn-demo" data-example={example}>
    <h3>{en?'Two paths, one sum':'两条路径，一个和'}</h3>
    {!focus && <Choices options={['x + ax','ReLU(x + ax)']} value={gate} pick={setGate}/>}
    <Range label="x" value={x} min={-3} max={3} step={0.5} set={setX}/>
    <Range label="a" value={slope} min={-2} max={2} step={0.1} set={setSlope}/>
    <svg viewBox="0 0 400 139" role="img" aria-label={en?'Identity and residual branches':'恒等与残差分支'} className="skip-svg">
      <path d="M32 68 H69 V28 H287 V68 H366 M69 68 V108 H287 V68" stroke="#758298" strokeWidth="2" fill="none"/>
      <path d="M279 59l8 9 8-9 M279 77l8-9 8 9 M357 60l9 8-9 8" fill="none" stroke="#9aa5bd" strokeWidth="2"/>
      {[[28,`x = ${x}`,v.skipGrad],[108,`ax = ${fmt(v.branch)}`,v.branchGrad]].map(([y,title,grad])=>
        <g key={y} transform={`translate(174 ${y})`}>
          <rect x="-76" y="-25" width="152" height="50" rx="8" fill="#11151d" stroke="#49505c"/>
          <text y={focus?5:-4}>{title}</text>{!focus && <text y="16" fill="#59d7b0">grad {fmt(+grad)}</text>}
        </g>)}
      <circle cx="287" cy="68" r="15" fill="#3b2820" stroke="#ff8b57"/>
      <text x="287" y="73">+</text><text x="30" y="58">x</text><text x="367" y="53">y</text>
    </svg>
    {focus?<div className="cnn-readout" aria-live="polite"><b>y = {x} + ({fmt(v.branch)}) = {fmt(v.sum)}</b></div>:<>
    <div className="cnn-readout"><b>dy/dx = {fmt(v.grad)}</b><span>sum = {fmt(v.sum)} · y = {fmt(v.output)}</span></div>
    <Parallel language={language} text={['The mint numbers are contributions to the input gradient. Set a to −1 to cancel both paths. For ReLU at zero the display follows PyTorch and uses gradient zero.',
      '绿色数值是两条路径对输入梯度的贡献。把 a 调到 −1，观察两者抵消。ReLU 在零点按 PyTorch 的约定取梯度零。']}/></>}
  </section>
}

function BackwardLab({language}:Props) {
  const en=language==='en'
  const [mode,pick]=useState(0)
  const [source,select]=useState(0)
  const [dy,set]=useState(1)
  const kind=mode===0?'BN':'LN'
  const {input,dx,dgamma,dbeta}=normBackward(kind,source,dy)
  const affine=`Σ dγ = ${fmt(dgamma)} · Σ dβ = ${fmt(dbeta)}`
  const example=useDynamicExample(`${kind} backward NCHW (2,2,1,2), γ=1, X=${JSON.stringify(input)}, dy[${source}]=${dy}, other entries zero. dx=${JSON.stringify(dx)}, ${affine}`)
  return <section className="l4-board cnn-demo" data-example={example}>
    <h3>{en?'Where does one gradient go?':'一个梯度会传到哪里？'} · NCHW (2,2,1,2)</h3>
    <Choices options={['BN','LN']} value={mode} pick={pick}/>
    <Parallel language={language} text={['Click an input to send dy to its output alone. Each row is a sample, each pair of columns a channel. BN groups a channel across both rows. LN groups one whole row. Here γ = 1 and ε = 10⁻⁵.',
      '点击输入位置，给对应输出单独传入 dy。每行一个样本，每两列一个通道。BN 跨行统计同一通道，LN 统计整行。这里 γ = 1，ε = 10⁻⁵。']}/>
    <Range label="dy" value={dy} min={-2} max={2} step={0.5} set={set}/>
    <div className="norm-gradients">
      <Grid label="X" values={input} mark={(i,j)=>4*i+j===source} select={(i,j)=>select(4*i+j)}/>
      <Grid label="dX" values={dx}/>
    </div>
    <div className="cnn-readout" aria-live="polite"><b>Σ dX = {fmt(dx.flat().reduce((a,b)=>a+b,0))}</b>
      <span>{affine}</span></div>
    <Parallel language={language} text={['Which other entries move through the shared mean and variance? Switch from BN across samples to LN within one sample.',
      '还有哪些位置通过共享均值和方差收到梯度？从跨样本的 BN 切换到样本内的 LN，观察非零区域。']}/>
  </section>
}

function DropoutLab({language,focus}:Props) {
  const en=language==='en'
  const [mode,pick]=useState(0)
  const [p,set]=useState(0.5)
  const [draws,resample]=useState([0.8,0.1,0.6,0.2])
  const x=[1,2,3,4], dy=[1,-1,2,-2]
  const {mask,scale,dx,y}=dropout(x,dy,draws,p,mode===0)
  const rows:Record<string,number[]>={X:x,M:mask,Y:y,...!focus && {dY:dy,dX:dx}}
  const example=useDynamicExample(`Inverted dropout ${mode?'eval':'train'}, p=${p}, scale=${fmt(scale)}, ${JSON.stringify(rows)}`)
  return <section className="l4-board cnn-demo" data-example={example}>
    <h3>{focus?(en?'Which activations survive?':'哪些激活会保留？'):en?'Trace one mask through both passes':'追踪同一掩码的前向与反传'}</h3>
    <Choices options={['train','eval']} value={mode} pick={pick}/>
    {mode===0 && <Range label={en?'Drop rate p':'丢弃率 p'} value={p} min={0} max={0.9} step={0.1} set={set}/>}
    <div className="cnn-readout">
      <b>{en?'Kept values':'保留项'} × {fmt(scale)}</b>
      <button className="secondary" disabled={mode===1} onClick={()=>resample(draws.map(()=>Math.random()))}>
        <RotateCcw/>{en?'Resample':'重新采样'}</button>
    </div>
    <table className="dropout-values" aria-label={focus?(en?'Dropout output':'随机失活输出'):en?'Dropout values and gradients':'随机失活输出与梯度'}>
      <tbody>{Object.entries(rows).map(([name,values])=><tr key={name}>
        <th scope="row">{name}</th>
        {values.map((v,i)=><td key={i} className={mask[i]?'kept':''}>{fmt(v)}</td>)}
      </tr>)}</tbody>
    </table>
    <Parallel language={language} text={focus?['Read down from X through mask M to Y. Changing p reuses the same draws until you resample.','从上到下读一列，输入 X 经过掩码 M 得到输出 Y。调节 p 时固定随机数，重新采样才换一组。']:['Read down one column. In train mode the same mask M gates Y and dX. The slider reuses the same random draws until you resample. In eval mode both paths pass through unchanged.',
      '竖着读一列。训练时 Y 和 dX 共用掩码 M。拖动滑块时固定随机数，点击重新采样才换一组。切到 eval，两条路径都原样通过。']}/>
  </section>
}

export const labs = {
  5:[WindowLab,PoolLab,FieldLab,InputGradientLab],
  6:[CostLab,NormLab,SkipLab,BackwardLab,DropoutLab],
}

export function Lab({id,language}:{id:5|6;language:Language}) {
  const [i,pick]=useState(id===6?1:0)
  const en=language==='en'
  const order=id===6?[1,2,4,0,3]:[0,1,2,3]
  const names=id===5
    ? [['Convolution','卷积'],['Pooling','池化'],['Field','感受野'],['Input gradient','输入梯度']] as const
    : [['Cost','架构成本'],['BN / LN','BN / LN'],['Residual','残差路径'],['Backward','归一化反传'],['Dropout','随机失活']] as const
  useStudyItem('lab',i,names[i])
  const Experiment=labs[id][i]
  return <>
    <div className="lab-modes" style={navigationColumns(names.length,5,3)}>{order.map(j=><button key={j} aria-pressed={i===j} onClick={()=>pick(j)}>{(j===3 || (id===6 && j===0)) && (en?'Optional · ':'选学 · ')}{names[j][en?0:1]}</button>)}</div>
    <Experiment language={language}/>
  </>
}
