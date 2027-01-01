import { useState } from 'react'
import { PredictPixel } from './PredictPixel'
import { RotateCcw } from 'lucide-react'
import type { Pair } from '../../content/cs231n/lessons'
import type { LessonView } from '../Reader'
import { useDynamicExample, useStudyItem } from '../StudyItem'
import { compact, Parallel } from '../lessonUI'
import { biasShapes, broadcast, changeChannel, channels, layouts, original } from './model'

const names:Pair[] = [['RGB channels','RGB 通道'],['Flattening order','展平顺序'],['Broadcasting','广播对齐'],['Prediction','预测像素类别']]
const tasks:Pair[] = [
  ['Choose a square. Set R, G and B to 128, then raise just B to 255. Watch the three scaled values. Switch to the second experiment to trace your edited pixel.',
    '任选一格，把 R、G、B 都设成 128，再单独把 B 提到 255。观察三个缩放值，切到第二个实验追踪刚才修改的像素。'],
  ['Select the top right square and R. Find its two positions, then change N. Which numbers change? Select any value in either strip to locate its source pixel.',
    '选右上角和 R，找到这个值的两个下标，再改变 N。哪些数字跟着变？点击任一序列中的数值，可以反查它来自哪个像素。'],
  ['Use the original pixels from cell 3. With two samples, compare the scores for each bias shape. Predict what breaks with three samples.',
    '用第 3 格的原始像素。先用两个样本，比较三种偏置形状下的分数。换成三个样本前，猜猜哪种会报错。'],
  ['Predict the class from the two scores. Reveal the label and look for a mistake.',
    '先比较两个分数，预测像素类别。再揭开真实标签，找出一次误判。'],
]
const coord = (p:number)=>'['+Math.floor(p/2)+','+p%2+']'

export function Broadcast({en}:{en:boolean}) {
  const [n,setN]=useState<2|3>(2)
  const [shape,setShape]=useState<typeof biasShapes[number]>('(2,)')
  const {scores,aligned,offsets,result}=broadcast(n,shape)
  const status=!result
    ? (en?'Sample axis mismatch. 3 and 2 differ and neither is 1.':'样本轴冲突。3 和 2 不相等，也都不是 1，无法相加。')
    : shape==='(2,1)'
      ? (en?'Runs, but each sample gets one offset across both classes.':'能运行，但同一样本的两类都加了相同的偏置。')
      : (en?'One bias per class, reused for every sample.':'每类一个偏置，在所有样本间共用。')
  const alignment='XW ('+n+',2) + b '+shape+' → ('+n+',2) + '+aligned
  const example=useDynamicExample([alignment,'Original XW = '+JSON.stringify(scores),'b = [−10, 10]',status,
    ...(result?['S = '+JSON.stringify(result)]:[])].join('\n'))
  const reset=en?'Reset shapes':'重置形状'
  return <section className="l4-board broadcast" data-example={example}>
    <div className="row">
      <strong>{en?'Original pixels':'原始像素'} · b = [−10, 10]</strong>
      <button className="icon" aria-label={reset} title={reset} onClick={()=>{setN(2);setShape('(2,)')}}><RotateCcw size={16}/></button>
    </div>
    <div className="broadcast-controls">
      <div className="l4-switch" role="group" aria-label={en?'Samples':'样本数'}>
        {([2,3] as const).map(size=><button key={size} aria-pressed={size===n} onClick={()=>setN(size)}>N={size}</button>)}
      </div>
      <div className="l4-switch" role="group" aria-label={en?'Shape of b':'偏置形状'}>
        {biasShapes.map(s=><button key={s} aria-pressed={s===shape} onClick={()=>setShape(s)}>{s}</button>)}
      </div>
    </div>
    <code>{alignment}</code>
    <div role="status">
      {result && offsets && <div className="broadcast-grid">
        <span>XW</span><span>+ b</span><span>= S</span>
        {scores.map((row,i)=><div key={i}>
          <span>{row.join('  ')}</span>
          <span>{offsets[i].map(v=>v>0?'+'+v:'−'+Math.abs(v)).join('  ')}</span>
          <b>{result[i].join('  ')}</b>
        </div>)}
      </div>}
      <p className={shape==='(2,1)'?'warning':''}>{status}</p>
    </div>
  </section>
}

export function usePixelState() {
  const [image,setImage] = useState(original)
  const [pixel,setPixel] = useState<number>()
  const [channel,setChannel] = useState(0)
  return {image,setImage,pixel,setPixel,channel,setChannel}
}

export function Pixels({mode,en,state}:{mode:number;en:boolean;state:ReturnType<typeof usePixelState>}) {
  const initialPixel = mode===0 ? 0 : 1
  const {image,setImage,pixel=initialPixel,setPixel,channel,setChannel}=state
  const [n,setN] = useState(16)
  const rgb = image[pixel]
  const scaled = rgb.map(v=>(v/255).toFixed(3))
  const rows = layouts(image)
  const positions = (['HWC','CHW'] as const).map(order=>{
    const values=rows[order]
    const index=values.findIndex(s=>s.pixel===pixel && s.channel===channel)
    return {order,values,index}
  })
  const address = channels[channel]+coord(pixel)
  const shape = '('+n+', 2, 2, 3) → ('+n+', 3, 2, 2) → ('+n+', 12)'
  const example=useDynamicExample(mode>=2?undefined:[
    'HWC image = '+JSON.stringify([image.slice(0,2),image.slice(2)]),
    'RGB'+coord(pixel)+' = ['+rgb.join(', ')+']',
    ...(mode===0 ? ['RGB / 255 = ['+scaled.join(', ')+']'] : [
      'NHWC → NCHW → flat = '+shape,
      ...positions.map(({order,index,values})=>order+'['+index+'] = '+address+' = '+values[index].value+
        ' · ['+values.map(s=>s.value).join(', ')+']'),
    ]),
  ].join('\n'))
  if (mode===3) return <PredictPixel en={en}/>
  if (mode===2) return <Broadcast en={en}/>
  function reset() {
    setImage(original)
    setPixel(initialPixel)
    setChannel(0)
    setN(16)
  }
  const resetLabel = en?'Reset image and controls':'重置图像和参数'
  return <section className="l4-board pixel-lab" data-example={example}>
    <div className="row">
      <strong>{en?'2 × 2 image':'2 × 2 图像'} <code>· {mode===0?'RGB'+coord(pixel):address+' = '+rgb[channel]}</code></strong>
      <button className="icon" onClick={reset} title={resetLabel} aria-label={resetLabel}><RotateCcw size={16}/></button>
    </div>
    <div className="pixel-editor">
      <div className="pixel-grid">
        {image.map((color,i)=><button key={i} aria-pressed={pixel===i}
          aria-label={(en?'Pixel ':'像素 ')+coord(i)+' RGB '+color.join(', ')}
          style={{backgroundColor:'rgb('+color.join(',')+')'}} onClick={()=>setPixel(i)}>
          <span>{coord(i)}</span>
        </button>)}
      </div>
      {mode===0 ? <div className="pixel-controls">
        {channels.map((label,c)=><label key={label} className={'l4-slider channel-'+label}>{label}
          <input type="range" min="0" max="255" value={rgb[c]} aria-label={label}
            onChange={event=>{
              setPixel(pixel)
              setImage(changeChannel(image,pixel,c,event.target.valueAsNumber))
              setChannel(c)
            }}/>
          <b>{rgb[c]}</b>
        </label>)}
      </div> : <div className="pixel-controls">
        <div className="l4-switch" role="group" aria-label={en?'Channel':'通道'}>
          {channels.map((c,i)=><button key={c} aria-pressed={channel===i} onClick={()=>setChannel(i)}>{c}</button>)}
        </div>
        <div className="l4-switch" role="group" aria-label={en?'Batch size':'批次大小'}>
          {[1,4,16].map(batch=><button key={batch} aria-pressed={n===batch} onClick={()=>setN(batch)}>N={batch}</button>)}
        </div>
      </div>}
    </div>
    {mode===0 ? <div className="pixel-summary">
      <span>uint8 <b>[{rgb.join(', ')}]</b></span>
      <span>÷ 255 <b>[{scaled.join(', ')}]</b></span>
    </div> : <>
      {positions.map(({order,values,index})=><div className="pixel-strip" key={order}>
        <div className="row"><strong>{order}</strong><code>{order}[{index}] = {rgb[channel]}</code></div>
        <div>{values.map(({pixel:p,channel:c,value},i)=>
          <button key={i} className={'channel-'+channels[c]} aria-pressed={index===i}
            aria-label={order+'['+i+'] '+channels[c]+coord(p)+' = '+value}
            onClick={()=>{setPixel(p);setChannel(c)}}>
            <small>{i}</small><b>{value}</b><small>{channels[c]}</small>
          </button>)}</div>
      </div>)}
      <div className="pixel-summary">
        <span>{en?'Batch → one row per image':'批次 → 每张图一行'}</span><b>{shape}</b>
        <span>{en?'Scalars in batch':'整批标量数'} = {n*12}</span>
      </div>
    </>}
  </section>
}

export function Lab({language}:LessonView) {
  const [mode,setMode]=useState(0)
  const state=usePixelState()
  useStudyItem('lab',mode,names[mode],tasks[mode])
  return <>
    <div className="lab-modes pixel-labs">
      {names.map((name,i)=><button key={i} aria-pressed={mode===i}
        onClick={()=>setMode(i)}>{compact(name,language)}</button>)}
    </div>
    <Parallel language={language} text={tasks[mode]}/>
    <Pixels state={state} mode={mode} en={language==='en'}/>
  </>
}
