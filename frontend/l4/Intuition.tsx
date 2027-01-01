import { useState } from 'react'
import { useDynamicExample } from '../StudyItem'
import { signals } from '../foundations/model'
import { switches, type Rule } from './model'
import './intuition.css'

const corners=[[0,1],[1,1],[0,0],[1,0]]
const rules:Rule[]=['line','linear','relu']

export function Xor({en}:{en:boolean}) {
  const [rule,setRule]=useState<Rule>('line')
  const [selected,pick]=useState(0)
  const names=en?['One line','Two linear layers','With ReLU']:['一条直线','两层线性','加入 ReLU']
  const results=corners.map(([u,v])=>switches(u,v,rule))
  const count=results.filter(r=>r.label===r.prediction).length
  const {label,prediction,hidden,score}=results[selected]
  const [u,v]=corners[selected]
  const example=useDynamicExample('XOR, '+rule+', u='+u+', v='+v+
    (rule==='line'?'':', hidden=['+hidden+']')+', score='+score+', prediction='+prediction+', label='+label+', correct='+count+'/4')
  return <figure className="l4-board xor" data-example={example}>
    <div className="l4-switch">{rules.map((r,i)=><button key={r} aria-pressed={rule===r}
      onClick={()=>setRule(r)}>{names[i]}</button>)}</div>
    <p>{en?'Pick a corner. The numbers show target → prediction. Green regions predict 1 at a score of at least 0.5.':
      '点一个角看计算。数字表示真实值 → 预测值。得分达到 0.5 就预测亮灯（1），对应绿色区域。'}</p>
    <div className="xor-comparison">
      <div className="xor-corners">
        <svg viewBox="0 0 300 300" role="img" aria-label={en?
          ['One line separates the plane','Every corner predicts zero','Two lines isolate the two positive corners'][rules.indexOf(rule)]:
          ['一条直线划分平面','四个角都预测为零','两条直线分出两个亮灯的角'][rules.indexOf(rule)]}>
          <path d="M50 50H250V250H50Z" fill="none" stroke="#526378" strokeDasharray="4 4"/>
          {rule==='line' && <path d="M0 0H300V300H200L0 100Z" fill="#195448" opacity=".7"/>}
          {rule==='relu' && <path d="M0 0H200L0 200Z M300 100V300H100Z" fill="#195448" opacity=".7"/>}
          {rule!=='linear' && <path d={rule==='line'?'M0 100L200 300':'M0 200L200 0M100 300L300 100'}
            stroke="#63debf" strokeWidth="2" fill="none"/>}
        </svg>
        {corners.map(([a,b],i)=><button key={i} aria-pressed={selected===i} onClick={()=>pick(i)}
          className={results[i].label===results[i].prediction?'hit':'miss'}>
          <small>({a}, {b})</small><strong>{results[i].label} → {results[i].prediction}</strong>
        </button>)}
      </div>
      <div aria-live="polite">
        <strong>{en?'Correct':'答对'} {count} / 4</strong>
        <code>u = {u}, v = {v}</code>
        {rule==='line'?<code>u + v = {score}</code>:<>
          <code>[u − v, v − u] = [{u-v}, {v-u}]</code>
          {rule==='relu' && <code>ReLU → [{hidden.join(', ')}]</code>}
          <code>{hidden[0]} + ({hidden[1]}) = {score}</code>
        </>}
        <p>{rule==='line'?(en?'Try (1, 1). Does counting the switches work?':'试试 (1, 1)。只数打开了几个开关，哪里会出错？'):
          rule==='linear'?(en?'The two differences cancel. This network always predicts 0.':'两个方向的差相互抵消，这组权重总预测 0。'):
          (en?'Only positive differences survive. Opposite corners can now light up together.':'只保留正的差值，两组对角顶点就能分开了。')}</p>
      </div>
    </div>
  </figure>
}

const magnitude=(n:number)=>Number(n.toPrecision(3)).toString()
export function SignalFlow({en}:{en:boolean}) {
  const [gain,scale]=useState(1)
  const depth=8
  const {forward,backward}=signals(3,depth,gain)
  const example=useDynamicExample('8 ReLU layers, width 32, initial weights = He × '+gain+
    '\nactivation RMS='+forward.map(magnitude)+'\ngradient RMS='+backward.map(magnitude))
  const names=en?['Input','Layer 4','Layer 8']:['输入','第 4 层','第 8 层']
  return <figure className="l4-board signal-flow" data-example={example}>
    <h3>{en?'What reaches the other end?':'信号传到另一端，还剩多少？'}</h3>
    <p>{en?'Same input, random draws and output gradient. Multiply all starting weights by the selected factor. RMS summarizes the size of 32 values per layer.':
      '固定输入、随机样本和输出端梯度。只把每层初始权重乘以选中的倍数。用均方根（RMS）表示每层 32 个数的整体大小。'}</p>
    <div className="l4-switch">{[.5,1,2].map(g=><button key={g} aria-pressed={gain===g} onClick={()=>scale(g)}>He × {g}</button>)}</div>
    <div aria-live="polite">
      {[forward,backward].map((values,i)=><div key={i} className="signal-row">
        <b>{i?(en?'← Gradient · read from right':'← 反传梯度，从右往左读'):(en?'Activations · read from left →':'前向激活，从左往右读 →')}</b>
        <div>{[0,4,depth].map((layer,j)=><div key={j}><small>{names[j]}</small>
          <code>{magnitude(values[layer])}</code></div>)}</div>
      </div>)}
      <p>{gain===1?(en?'This run keeps both signals on a similar scale. Predict the effect of halving each layer’s weights.':
        '这次两种信号都保持在相近的量级。如果每层权重都减半呢？'):
        (en?'Compared with He × 1, the gradient reaching the input is scaled by ':'和 He × 1 相比，传回输入端的梯度大小变为原来的 ')}
        {gain!==1 && <strong>{gain===2?'2⁸ = 256':'0.5⁸ = 1/256'}{en?'×':' 倍'}</strong>}</p>
    </div>
    <small>{en?'Zero biases and positive scaling keep the same ReLU gates open here. The exact factor is specific to this setup.':
      '这里偏置为零，整体乘正数不会改变 ReLU 的开关状态，所以能算出这个确切倍数。'}</small>
  </figure>
}
