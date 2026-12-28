import { useState } from 'react'
import { useDynamicExample } from '../StudyItem'
import { original, pixelScores } from './model'

const samples=[...original.slice(0,2),[120,110,60]]

export function PredictPixel({en}:{en:boolean}) {
  const [index,select]=useState(0)
  const [show,reveal]=useState(false)
  const rgb=samples[index]
  const [r,g]=rgb
  const [red,green]=pixelScores(rgb)
  const names=en?['Red','Green']:['红类','绿类']
  const winner=red>green?0:1
  const target=r>g?0:1
  const example=useDynamicExample('x=['+rgb+'], scores=['+[red,green]+'], prediction='+names[winner]+
    (show?', label='+names[target]:''))
  return <figure className="l4-board pixel-prediction" data-example={example}>
    <div className="l4-switch">
      {(en?['Top left','Top right','New pixel']:['左上角','右上角','新像素']).map((label,i)=>
        <button key={i} aria-pressed={index===i} onClick={()=>{select(i);reveal(false)}}>{label}</button>)}
    </div>
    <div className="pixel-route">
      <div><small>{en?'Features':'输入特征'}</small>
        <strong><i style={{background:'rgb('+rgb.join(',')+')'}}/>[{rgb.join(', ')}]</strong>
      </div>
      <div><small>{en?'Fixed scoring rule':'固定的打分规则'}</small>
        <code>{names[0]} · {r} − 10 = {red}</code>
        <code>{names[1]} · {g} + 10 = {green}</code>
      </div>
      <div><small>{en?'Prediction':'预测类别'}</small><strong>{names[winner]}</strong></div>
    </div>
    <button className="secondary" aria-expanded={show} onClick={()=>reveal(!show)}>
      {show?(en?'Hide label':'遮住标签'):(en?'Check the label':'核对真实标签')}
    </button>
    {show && <figcaption aria-live="polite">{en?'Label':'真实标签'} · {names[target]}{en?'.':'。'}
      {target===winner?(en?' Correct. Now try the new pixel with the same parameters.':'预测正确。保持参数不变，再试试新像素。'):
        (en?' R exceeds G by 10, but the biases give green a 20-point advantage. Checking alone leaves the rule unchanged.':
          'R 比 G 高 10 分，偏置却让绿类多占了 20 分的优势。核对标签能发现错误，模型的参数还没变。')}
    </figcaption>}
  </figure>
}
