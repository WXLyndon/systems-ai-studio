import { useState } from 'react'
import { useDynamicExample } from '../StudyItem'
import { features, gradients, product, transpose, weights } from './model'

function show(value:number) {
  return Number.isInteger(value)?String(value):value.toFixed(4)
}

export function MatrixProduct({en,backward=false}:{en:boolean; backward?:boolean}) {
  const [row,setRow]=useState(backward?1:0)
  const [col,setCol]=useState(0)
  const left=backward?transpose(features):features
  const right=backward?gradients:weights
  const out=product(left,right)
  const names=backward?['Xᵀ','G','dW']:['X','W','S']
  const value=out[row][col]
  const example=useDynamicExample(`${names[0]} × ${names[1]}: ${names[2]}[${row}, ${col}] = ${show(value)}`)
  return <figure className="l4-board multiply" data-example={example}>
    <div className="matrix-row">
      {[left,right,out].map((matrix,n)=><div className="matrix-set" key={n}>
        {n!==0 && <span>{n===1?'×':'='}</span>}
        <div>
          <strong>{names[n]} · {matrix.length}×{matrix[0].length}</strong>
          <div className="matrix" style={{gridTemplateColumns:`repeat(${matrix[0].length},1fr)`}}>
            {matrix.map((r,i)=>r.map((v,j)=>n===2?
              <button key={i+'-'+j} aria-pressed={i===row && j===col} aria-label={`${names[n]}[${i}, ${j}]`}
                onClick={()=>{setRow(i);setCol(j)}}>{show(v)}</button>:
              <span key={i+'-'+j} className={(n===0?row===i:col===j)?'factor':''}>{show(v)}</span>))}
          </div>
        </div>
      </div>)}
    </div>
    <figcaption>
      <div>{names[2]}[{row}, {col}] = {left[row].map((x,k)=>`(${x}) × (${show(right[k][col])})`).join(' + ')} {backward?'≈':'='} {backward?value.toFixed(6):show(value)}</div>
      {en?'Pick any result to trace its row and column.':'点击结果矩阵中的任意数，查看对应的行与列。'}
      {backward && (en?' The display rounds G.':'显示的 G 已四舍五入。')}
    </figcaption>
  </figure>
}
