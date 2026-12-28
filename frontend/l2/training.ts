import { distribution, features, labels, product, transpose, weights } from './model.ts'

export type Parameters={w:number[][]; b:number[]}
export const initial:Parameters={w:weights,b:weights[0].map(()=>0)}
export const learningRate=0.25

// Both samples contribute to the same mean cross-entropy. Keep the original
// model intact for the matrix demo, notebook and reset button.
export function forward(params:Parameters) {
  const rows=product(features,params.w).map((row,i)=>{
    const scores=row.map((s,j)=>s+params.b[j])
    const prediction=scores.indexOf(Math.max(...scores))
    const target=labels[i]
    return {scores,prediction,target,...distribution(scores,target)}
  })
  return {rows,loss:rows.reduce((total,r)=>total+r.loss,0)/rows.length,
    accuracy:rows.filter(r=>r.prediction===r.target).length/rows.length}
}

export function backward(batch:ReturnType<typeof forward>):Parameters {
  const g=batch.rows.map(row=>row.gradient.map(v=>v/batch.rows.length))
  return {w:product(transpose(features),g),b:transpose(g).map(col=>col.reduce((a,b)=>a+b,0))}
}

export function update(params:Parameters,grad:Parameters):Parameters {
  const step=(values:number[],slopes:number[])=>values.map((v,i)=>v-learningRate*slopes[i])
  return {w:params.w.map((row,i)=>step(row,grad.w[i])),b:step(params.b,grad.b)}
}

export function trainingRun() {
  const updates=3
  const history=[]
  let params=initial
  for(let i=0;i<=updates;i++){
    const batch=forward(params)
    const grad=backward(batch)
    history.push({params,batch,grad})
    if(i<updates) params=update(params,grad)
  }
  return history
}
