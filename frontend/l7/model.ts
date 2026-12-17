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
