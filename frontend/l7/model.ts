export function unroll(w:number,initial:number,inputs:number[]) {
  let h=initial, sensitivity=1
  return inputs.map(x=>{
    h=Math.tanh(w*h+x)
    sensitivity*=w*(1-h*h)
    return {h,sensitivity}
  })
}

export function memory(f:number,i:number,o:number,steps:number) {
  let c=1
  return Array.from({length:steps},()=>{
    c=f*c+i*(-0.5)
    return {c,h:o*Math.tanh(c)}
  })
}

export function embeddingGradient(last:number,contribution:number) {
  const ids=[2,3,last]  // PAD, BOS, dog, EOS
  const upstream=[[1,2],[0,5],[contribution,-1]]
  const gradient=Array.from({length:4},()=>[0,0])
  ids.forEach((id,t)=>upstream[t].forEach((v,j)=>gradient[id][j]+=v))
  return {ids,upstream,gradient}
}

// Two labels change in each caption. The second has one extra, repeated dog.
export function captionMetrics(margin:number,current:boolean) {
  const hit=Math.log1p(3*Math.exp(-margin))
  const penalty=current?margin:0
  const first=hit+penalty, second=hit+2*penalty/3
  const mean=hit+4*penalty/5
  return {mean,ppl:Math.exp(mean),sentenceMean:(Math.exp(first)+Math.exp(second))/2}
}

// h₀ is fixed. Only the last output incurs a squared error.
export function backwardTrace(w:number,initial:number,inputs:number[],target:number) {
  const states=[initial,...unroll(w,initial,inputs).map(s=>s.h)]
  let gradient=states[inputs.length]-target
  const steps=[]
  for(let t=inputs.length;t>0;t--) {
    const slope=1-states[t]**2
    const local=gradient*slope
    const previous=states[t-1]
    steps.unshift({t,previous,state:states[t],gradient,slope,contribution:local*previous})
    gradient=w*local
  }
  return steps
}

export function backwardSteps(w:number,initial:number,inputs:number[],target:number) {
  return backwardTrace(w,initial,inputs,target).map(step=>step.contribution)
}
