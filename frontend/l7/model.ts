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

// Four of five valid labels differ in the caption example.
export function captionMetrics(margin:number,current:boolean) {
  const hit=Math.log1p(3*Math.exp(-margin))
  const mean=hit+(current?4*margin/5:0)
  return {mean,ppl:Math.exp(mean)}
}
