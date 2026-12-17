export function attention(causal:boolean,scale:boolean,shift:number) {
  const queries=[[1,0],[0,1],[1,1]]
  const keys=[queries[0],queries[1],[1+shift,1+shift]]
  const values=[[2,0],[0,8],[4+2*shift,4+2*shift]]
  return queries.map(([x,y],i)=>{
    const scores=keys.map(([a,b])=> (x*a+y*b)/(scale?Math.SQRT2:1))
    const peak=Math.max(...scores.slice(0,causal?i+1:keys.length))
    const mass=scores.map((s,j)=>causal&&j>i ? 0 : Math.exp(s-peak))
    const total=mass.reduce((a,b)=>a+b)
    const weights=mass.map(v=>v/total)
    const output=[0,1].map(c=>weights.reduce((s,w,j)=>s+w*values[j][c],0))
    return {scores,weights,output}
  })
}

export function headShape(heads:number,tokens:number) {
  const width=512
  return {depth:width/heads,divisor:Math.sqrt(width/heads),scores:heads*tokens*tokens,params:4*width**2}
}

export function budget(tokens:number) {
  // B=1, L=12, H=8, D=512, 2 bytes per stored element.
  return {matrix:8*tokens**2*2/2**20,cache:2*12*tokens*512*2/2**20}
}
