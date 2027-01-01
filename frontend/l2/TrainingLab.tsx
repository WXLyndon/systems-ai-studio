import { useState, type ReactNode } from 'react'
import { ArrowRight, RotateCcw } from 'lucide-react'
import { useDynamicExample } from '../StudyItem'
import { features } from './model'
import { learningRate, trainingRun } from './training'
import './training.css'

// Three real updates are enough to see the second prediction change.
const run=trainingRun()
const last=(run.length-1)*2
const fmt=(x:number)=>x.toFixed(4)
const percent=(p:number)=>(p*100).toFixed(1)+'%'

export function TrainingLab({en,children}:{en:boolean;children?:ReactNode}) {
  const [stage,setStage]=useState(0)
  const [photo,select]=useState(1)
  const step=Math.floor(stage/2)
  const calculating=stage%2===1
  const {batch,params,grad}=run[step]
  const previous=run[step-1]
  const row=batch.rows[photo]
  const names=en?['Cat','Plane','Dog']:['猫','飞机','狗']
  const t=(zh:string,english:string)=>en?english:zh
  // Track the same coefficient and bias throughout. Changing the photo only
  // changes the inspected prediction, never the batch used for the update.
  const w=params.w[1][1], b=params.b[1]
  const describe=(i:number)=>'photo '+(i+1)+', x=['+features[i]+'], label='+names[batch.rows[i].target]
  const example=useDynamicExample([
    'L2 mean CE, two training photos, updates='+step+', learning rate='+learningRate,
    describe(photo)+', s=['+row.scores.map(fmt)+'], p=['+row.probabilities.map(fmt)+'], predicted='+names[row.prediction],
    'mean loss='+fmt(batch.loss)+', train accuracy='+percent(batch.accuracy)+', W[1,1]='+fmt(w)+', b[1]='+fmt(b),
    calculating?'dW[1,1]='+fmt(grad.w[1][1])+', db[1]='+fmt(grad.b[1]):'Forward pass',
  ].join('\n'))
  return <figure className="train-demo l4-board" data-example={example}>
    <div className="row">
      <strong>{t('动手训练 · 两张照片','Train on two photos')}</strong>
      <button className="study-link" onClick={()=>{setStage(0);select(1)}}><RotateCcw size={14}/>{t('重置训练','Reset training')}</button>
    </div>
    {children??<p>{t('从第 04 节的原始参数开始。每次都用两张图一起训练。先猜猜，更新一次能让飞机胜出吗？',
      'Start with the original parameters from section 04. Both photos train the model together. Will one update make plane win?')}</p>}
    <div className="train-history">
      {run.slice(0,step+1).map(({batch:state},i)=>
        <div key={i} aria-current={step===i?'step':undefined}>
          <small>{i===0?t('初始','Start'):t('更新 ','Step ')+i}</small>
          <strong>{fmt(state.loss)}</strong>
          <span>{state.accuracy*100}%</span>
        </div>)}
    </div>
    <p className="train-key">{t('上排是平均损失，下排是训练准确率。','Mean loss above, training accuracy below.')}</p>
    <div className="row">
      <div className="l4-switch">
        {batch.rows.map(({target},i)=><button key={i} aria-pressed={photo===i} onClick={()=>select(i)}>
          {i+1} · {names[target]}
        </button>)}
      </div>
      <code>x = [{features[photo].join(', ')}]</code>
    </div>
    <div className="train-results">
      <small>{t('类别','Class')}</small><small>{t('分数','Logit')}</small><small>{t('概率','Probability')}</small>
      {row.scores.map((score,i)=><div key={i} className={i===row.target?'train-true':''}>
        <span>{names[i]}</span><code>{fmt(score)}</code>
        <span><i><b style={{width:row.probabilities[i]*100+'%'}}/></i>{percent(row.probabilities[i])}</span>
      </div>)}
    </div>
    <div className="train-feedback" aria-live="polite" aria-atomic="true">
      <strong>{t('真实','Label')} · {names[row.target]}　{t('预测','Prediction')} · {names[row.prediction]}</strong>
      <p>{calculating?t('梯度表示参数稍增时，损失会怎样变。正梯度就往小调，负梯度就往大调。此时还没更新。','A gradient tells how loss responds to a small increase in a parameter. Decrease it for a positive gradient and increase it for a negative one. No update yet.'):
        step===0?t('先用当前参数打分。观察飞机与狗的差距，再计算梯度。','Score with the current parameters. Compare plane and dog before computing gradients.'):
        batch.accuracy===1?t('飞机超过了狗，两张都答对了。要知道能否认出新照片，还需要独立的验证数据。','Plane overtook dog. Both training predictions are correct. We still need validation data to check performance on new photos.'):
        t('第 2 张图里，飞机概率上升，狗还排第一。平均损失下降，答对的仍是 1 张。','Plane gained probability but dog still leads on photo 2. Mean loss fell while only one photo was correct.')}</p>
    </div>
    <div className="train-parameters">
      <strong>{t('跟踪飞机这一列','Track the plane column')}</strong>
      <p>{t('所有权重和偏置一起更新。这里只看第 2 个特征的权重和飞机的偏置。','All weights and biases update together. Follow the second feature weight and the bias here.')}</p>
      {([[t('权重','Weight'),w,grad.w[1][1],previous?.params.w[1][1]],
        [t('偏置','Bias'),b,grad.b[1],previous?.params.b[1]]] as const).map(([label,value,g,old])=>
        <div className="train-eq" key={label}>
          <span>{label}</span>
          <code>{calculating?fmt(value)+' − '+learningRate+' × ('+fmt(g)+')':
            (old!==undefined?fmt(old)+' → ':'')+fmt(value)}</code>
        </div>)}
      {calculating && <p>{t('新值 = 当前值 − 学习率 × 梯度。学习率 0.25 控制步子大小，括号里是两张图共同算出的梯度。','New value = current value − learning rate × gradient. The learning rate of 0.25 sets the step size. The gradients in parentheses use both photos.')}</p>}
      {!calculating && step>0 && <p>{t('第 2 张的第二个特征是 −1。权重变得更负，乘出来的数反而更大，飞机得分就提高了。','Photo 2 has a second feature of −1. A more negative weight gives a larger product, helping the plane score rise.')}</p>}
    </div>
    <div className="row train-actions">
      <button className="secondary" aria-disabled={!stage} onClick={()=>{if(stage)setStage(stage-1)}}>{t('退一步','Back')}</button>
      <button className="primary" aria-disabled={stage===last} onClick={()=>{if(stage<last)setStage(stage+1)}}>
        {stage===last?t('已完成三次更新','Three updates complete'):
          <>{calculating?t('更新并重新预测','Update & predict'):t('计算梯度','Compute gradients')}<ArrowRight/></>}
      </button>
    </div>
  </figure>
}
