import { useState } from 'react'
import { ChevronRight, RotateCcw } from 'lucide-react'
import type { Pair } from '../../content/cs231n/lessons'
import type { Language } from '../journal'
import { useDynamicExample } from '../StudyItem'
import { Parallel, compact } from '../lessonUI'
import { channelResponses, patterns, stripeFeatures } from './model'

type Props={language:Language}

export function Features({language}:Props) {
  const en=language==='en'
  const [pattern,pick]=useState<typeof patterns[number]>('stripe')
  const [shift,move]=useState(false)
  const maps=stripeFeatures(pattern,shift)
  const labels=en?['Image','Dark → light','Light → dark','Stripe starts']:['输入图像','暗 → 亮','亮 → 暗','亮纹起点']
  const count=maps.stripe.reduce((sum,v)=>sum+v,0)
  const example=useDynamicExample(`Binary image, identical rows. ${pattern}, shift=${Number(shift)}. Stripe[i]=ReLU(rise[i]+fall[i+2]-1). ${JSON.stringify(maps)}`)
  return <section className="l4-board cnn-demo" data-example={example}>
    <div className="l4-switch">{patterns.map((p,i)=><button key={p} aria-pressed={p===pattern} onClick={()=>pick(p)}>
      {(en?['Stripe','One edge','Wider','Texture']:['亮纹','单边','加宽','条纹纹理'])[i]}</button>)}</div>
    <div className="feature-maps">{Object.values(maps).map((row,i)=><div key={i}>
      <svg viewBox="0 0 140 80" role="img" aria-label={labels[i]+' · '+row.join(' ')}>
        {row.map((v,x)=><rect key={x} x={10*x} width="10" height="80" fill={!v?'#111820':['#e5ebff','#52d3ad','#ffa773','#c2a8ff'][i]}/>)}
        {row.map((_,x)=><path key={x} d={`M${x*10} 0v80`} stroke="#323b50" opacity=".36"/>)}
      </svg>
      {labels[i]}
    </div>)}</div>
    <div className="row">
      <button className="secondary" aria-pressed={shift} onClick={()=>move(!shift)}>{shift?(en?'Move back':'移回原位'):(en?'Shift right':'右移一格')}</button>
      <strong aria-live="polite">{en?'Two-pixel stripes':'宽两格的亮纹'} · {count}</strong>
    </div>
    <Parallel language={language} text={['All rows are identical. Mark a rise where a pixel is brighter than its left neighbor and a fall where it is darker. The last map lights up only for a rise followed two columns later by a fall.',
      '每行都一样。比左边亮就标出上升边，比左边暗就标出下降边。只有上升边右侧两格恰好出现下降边，最后一张图才会在起点亮起来。']}/>
  </section>
}

export function Channels({language}:Props) {
  const en=language==='en'
  const [color,pick]=useState(0)
  const rgb=[[1,0,0],[1,1,0],[1,1,1]][color]
  const {slices,all,contrast}=channelResponses(rgb)
  const example=useDynamicExample(`RGB patch, rows [black, black, (${rgb})]. Edge responses per channel: [${slices}]. Two filters: R+G+B=${all}, R-G=${contrast}. Bias=0.`)
  return <section className="l4-board cnn-demo" data-example={example}>
    <div className="l4-switch">{(en?['Red','Yellow','White']:['红色','黄色','白色']).map((name,i)=>
      <button key={name} aria-pressed={i===color} onClick={()=>pick(i)}>{name}</button>)}</div>
    <div className="feature-maps">{['RGB','R','G','B'].map((label,i)=><div key={label}>
      <svg viewBox="0 0 60 60" role="img" aria-label={label+' · '+(i?rgb[i-1]:rgb.join(' '))}>
        {Array.from({length:9},(_,k)=><rect key={k} x={k%3*20} y={Math.floor(k/3)*20} width="19" height="19" rx="2"
          fill={k%3!==2 || (i && !rgb[i-1])?'#10141b':i?['','#fc7873','#50d6a1','#73acff'][i]:['#fc7873','#ffdf72','#fff'][color]}/>)}
      </svg>
      {label}{i>0 && ' = '+slices[i-1]}
    </div>)}</div>
    <Parallel language={language} text={['Use the previous edge filter on each color channel. A lit right column contributes 1 per row, three in total. Here are two ways to combine the responses with zero bias.',
      '每个颜色通道都用上一节的边缘核。右列亮起时，每行贡献 1，三行共 3。下面两个核按不同方式组合三份响应，偏置都取 0。']}/>
    <div className="cnn-readout" aria-live="polite">
      <b>R + G + B = {slices.join(' + ')} = {all}</b>
      <b>R − G = {slices[0]} − {slices[1]} = {contrast}</b>
    </div>
  </section>
}

const stages:{name:Pair;shape:string}[]=[
  {name:['Input','输入'],shape:'4 × 3 × 32 × 32'},
  {name:['8 filters + ReLU','8 个核 + ReLU'],shape:'4 × 8 × 32 × 32'},
  {name:['2 × 2 pool, stride 2','2 × 2 池化，步幅 2'],shape:'4 × 8 × 16 × 16'},
  {name:['16 filters + ReLU','16 个核 + ReLU'],shape:'4 × 16 × 16 × 16'},
  {name:['Global average','全局平均池化'],shape:'4 × 16 × 1 × 1'},
  {name:['Flatten per image','每张图展平'],shape:'4 × 16'},
  {name:['Ten scores','十分类分数'],shape:'4 × 10'},
]

export function Shapes({language}:Props) {
  const [step,set]=useState(0)
  const en=language==='en', next=stages[step+1]
  const visible=stages.slice(0,step+1)
  const example=useDynamicExample('CNN: both convs K=3 S=1 P=1. '+visible.map(s=>s.name[0]+' '+s.shape).join(' → ')+(next?' Predict '+next.name[0]:''))
  return <section className="l4-board cnn-demo" data-example={example}>
    <Parallel language={language} text={['Both convolutions use 3 × 3 filters, stride 1 and padding 1.','两次卷积都用 3 × 3 的核，步幅 1，填充 1。']}/>
    <div className="cnn-stages" aria-live="polite">{visible.map(s=><div key={s.name[0]}>
      <span>{compact(s.name,language)}</span><b>{s.shape}</b>
    </div>)}</div>
    <button className="secondary" onClick={()=>set(next?step+1:0)}>
      {next?<>{en?'Check':'核对'} · {compact(next.name,language)}<ChevronRight/></>:<><RotateCcw/>{en?'Try again':'重来'}</>}
    </button>
  </section>
}

export function Transfer({language}:Props) {
  const [tune,set]=useState(false)
  const en=language==='en'
  const example=useDynamicExample(`Leaf classifier, 200 images. Frozen early features, last block ${tune?'fine-tuned at 0.0001':'frozen'}, two-class head at 0.001. Backbone BN statistics fixed.`)
  return <section className="l4-board cnn-demo" data-example={example}>
    <div className="l4-switch">{(en?['Head only','Fine-tune last block']:['只训练分类头','微调最后一块']).map((label,i)=>
      <button key={label} aria-pressed={tune===!!i} onClick={()=>set(!!i)}>{label}</button>)}</div>
    <div className="cnn-stages" aria-live="polite">{(en?['Early features','Last block','New head · 2 scores']:['浅层特征','最后一块','新分类头 · 2 个分数']).map((label,i)=>{
      const rate=[0,tune?0.0001:0,0.001][i]
      return <div key={i}><span>{label}</span><b className={rate?'':'frozen'}>{rate?(en?'Train · η = ':'训练 · η = ')+rate:(en?'Frozen':'冻结')}</b></div>
    })}</div>
    <Parallel language={language} text={['Compare which weights can change. Both examples keep backbone BN statistics fixed. The two learning rates are examples, to be checked on validation data.',
      '比较两种方案允许哪些权重改变。这里都固定骨干的 BN 统计量。学习率只是示例，实际要在验证集上比较。']}/>
  </section>
}

const designs:[string,string,Pair][]=[
  ['AlexNet','▣ → ▤ → ▦',['Learn visual features at scale','大规模学习图像特征']],
  ['VGG','3×3 → 3×3 → 3×3',['Stack small filters','重复堆叠小卷积核']],
  ['Inception','[ 1×1 | 3×3 | 5×5 ]',['Concatenate parallel views','多尺度并行，沿通道拼接']],
  ['ResNet','x + F(x)',['Add a correction','保留捷径，加上修正量']],
]

export function Architectures({language}:Props) {
  const id=useDynamicExample(designs.flat(2).join(' '))
  return <div className="cnn-stages" data-example={id}>
    {designs.map(([name,diagram,idea])=><div key={name}>
      <strong>{name}</strong><b>{diagram}</b><span>{compact(idea,language)}</span>
    </div>)}
  </div>
}

export function LayerOrder({language}:Props) {
  const order=['Conv → BN → ReLU','Pool','Conv → BN → ReLU','Global Avg → Flatten','(Dropout) → Linear → Logits']
  const note:Pair=['One possible design. Dropout before the head is optional. Compare validation results with and without it. Which layers change behavior in eval?',
    '一种常见搭法。分类头前的 Dropout 可选，保留与否要做验证对照。切到 eval 时，哪些层的行为会改变？']
  const id=useDynamicExample([...order,...note].join('\n'))
  return <div className="l4-board cnn-demo" data-example={id}>
    <h3>{language==='en'?'Where do BN and Dropout go?':'BN 和 Dropout 放在哪里？'}</h3>
    <div className="cnn-stages">{order.map((s,i)=><div key={i}><b>{i? '↓ ':''}{s}</b></div>)}</div>
    <Parallel text={note} language={language}/>
  </div>
}
