export function coin(p:number) {
  return {mean:p,variance:p*(1-p),likelihood:p**3*(1-p)}
}

export function losses(error:number,delta=1) {
  const a=Math.abs(error)
  return {
    value:[error**2,a,a<=delta ? .5*error**2 : delta*(a-.5*delta)],
    gradient:[2*error,Math.sign(error),Math.max(-delta,Math.min(delta,error))],
  }
}

// Same two logits. One task has two positives, the other has one exclusive class.
export function labels(a:number,b:number) {
  const positive=(x:number)=>Math.max(-x,0)+Math.log1p(Math.exp(-Math.abs(x)))
  const sigmoid=(x:number)=>1/(1+Math.exp(-x))
  return {
    independent:[sigmoid(a),sigmoid(b)],bce:positive(a)+positive(b),
    exclusive:[sigmoid(a-b),sigmoid(b-a)],ce:positive(a-b),
  }
}

// A zero mass contributes zero, including when both distributions give zero.
export function information(p:number,q:number) {
  const term=(x:number,y:number)=>x===0 ? 0 : -x*Math.log(y)
  const cross=(x:number,y:number)=>term(x,y)+term(1-x,1-y)
  const entropy=cross(p,p)
  return {entropy,ce:cross(p,q),kl:cross(p,q)-entropy,reverse:cross(q,p)-cross(q,q)}
}

export const validation=[
  [.92,1],[.82,0],[.70,1],[.60,0],[.48,0],[.40,0],[.32,0],[.21,0],[.12,0],[.04,0],
] as const

export function metrics(threshold:number) {
  let tp=0,fp=0,fn=0,tn=0
  for (const [score,target] of validation) {
    if (score>=threshold) target ? tp++ : fp++
    else target ? fn++ : tn++
  }
  return {tp,fp,fn,tn,accuracy:(tp+tn)/validation.length,
    precision:tp+fp ? tp/(tp+fp) : null,recall:tp/(tp+fn),f1:2*tp/(2*tp+fp+fn)}
}

export const methods=['Zero','σ = 0.01','Xavier','He']
export function weightVariance(method:number,inputs:number,outputs:number) {
  return [0,.01**2,2/(inputs+outputs),2/inputs][method]
}

// Same training draws as the notebook. Keep integer products below 2^53.
function uniform(seed:number) {
  return ()=>{
    seed=seed*16807%2147483647
    return (2*seed/2147483647-1)*Math.sqrt(3)
  }
}
function matrix(rows:number,cols:number,sample:()=>number,scale:number) {
  return Array.from({length:rows},()=>Array.from({length:cols},()=>sample()*scale))
}
const meanSquare=(xs:number[])=>xs.reduce((sum,x)=>sum+x*x,0)/xs.length

export function initialization(method:number,inputs:number,outputs:number) {
  const variance=weightVariance(method,inputs,outputs)
  const w=matrix(outputs,inputs,uniform(231),Math.sqrt(variance))
  const flat=w.flat()
  const mean=flat.reduce((s,x)=>s+x,0)/flat.length
  return {variance,observed:meanSquare(flat.map(x=>x-mean)),sample:w[0].slice(0,4)}
}

// Trace a single input and a fixed upstream gradient through actual ReLU gates.
export function signals(method:number,depth:number,gain=1) {
  const width=32,scale=gain*Math.sqrt(weightVariance(method,width,width))
  const sample=uniform(231)
  const x=[Array.from({length:width},sample)]
  const weights:number[][][]=[]
  for (let l=0;l<depth;l++) {
    const w=matrix(width,width,sample,scale)
    weights.push(w)
    x.push(w.map(row=>Math.max(0,row.reduce((s,v,j)=>s+v*x[l][j],0))))
  }
  const g:number[][]=[]
  g[depth]=Array.from({length:width},uniform(42))
  for (let l=depth-1;l>=0;l--) {
    const gated=g[l+1].map((v,i)=>x[l+1][i]>0?v:0)
    g[l]=x[l].map((_,j)=>weights[l].reduce((s,row,i)=>s+row[j]*gated[i],0))
  }
  const rms=(row:number[])=>Math.sqrt(meanSquare(row))
  return {forward:x.map(rms),backward:g.map(rms)}
}

export const pixels=[0,2,4,6]
export function preprocess(flip:boolean) {
  const mean=pixels.reduce((s,x)=>s+x,0)/pixels.length
  const sd=Math.sqrt(meanSquare(pixels.map(x=>x-mean)))
  const transform=(x:number)=>(x-mean)/sd
  const image=flip?[pixels[1],pixels[0],pixels[3],pixels[2]]:pixels
  return {mean,sd,image:image.map(transform),heldOut:transform(9)}
}

// Illustrative losses, strict improvement, epochs numbered from 1.
export const curve=[.92,.64,.46,.49,.47,.39,.41,.44,.50]
export function stopping(patience:number) {
  let best=0
  for (let i=1;i<curve.length;i++) {
    if(curve[i]<curve[best])best=i
    if(i-best>=patience)return {best:best+1,stop:i+1}
  }
  return {best:best+1,stop:null}
}
