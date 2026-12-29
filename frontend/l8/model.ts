const queries=[[1,0],[0,1],[1,1]]

function softmax(scores:number[],count=scores.length,start=0) {
  // A left-padded causal query may have no valid key. This demo returns zeros.
  if(start>=count) return scores.map(()=>0)
  const peak=Math.max(...scores.slice(start,count))
  const mass=scores.map((s,j)=>j<start || j>=count ? 0 : Math.exp(s-peak))
  const total=mass.reduce((a,b)=>a+b)
  return mass.map(v=>v/total)
}

export function scalingComparison(depth:number) {
  // Three illustrative scores at −1, 0, +1 standard deviations.
  const raw=[-Math.sqrt(depth),0,Math.sqrt(depth)]
  return [raw,raw.map(s=>s/Math.sqrt(depth))].map(scores=>{
    const weights=softmax(scores)
    const entropy=-weights.reduce((sum,p)=>sum+p*Math.log(p),0)
    return {scores,weights,entropy}
  })
}

function attend(q:number[][],keys:number[][],values:number[][],scale:boolean,visible:(i:number)=>number,start=0) {
  return q.map(([x,y],i)=>{
    const scores=keys.map(([a,b])=> (x*a+y*b)/(scale?Math.SQRT2:1))
    const weights=softmax(scores,visible(i),start)
    const output=values[0].map((_,c)=>weights.reduce((s,w,j)=>s+w*values[j][c],0))
    return {scores,weights,output}
  })
}

export function attention(causal:boolean,scale:boolean,shift:number,padFirst=false) {
  const keys=[queries[0],queries[1],[1+shift,1+shift]]
  const values=[[2,0],[0,8],[4+2*shift,4+2*shift]]
  return attend(queries,keys,values,scale,i=>causal?i+1:keys.length,padFirst?1:0)
}

// Two orthogonal queries, two keys and scalar values. Keep the row math visible.
export function attentionRows(secondValue:number) {
  const pair=queries.slice(0,2)
  return attend(pair,pair,[[2],[secondValue]],true,()=>2)
}

export function wordOrder(swap:boolean,positions:boolean) {
  const words=swap?['cat','chases','dog']:['dog','chases','cat']
  const vectors=words.map((word,i)=>{
    const id=word==='chases'?2:word==='dog'?0:1
    const [x,y]=queries[id]
    return [x+(positions?i:0),y]
  })
  const rows=attend(vectors,vectors,vectors,true,()=>3)
  return {words,vectors,dog:rows[words.indexOf('dog')].output}
}

export function crossAttention(hide:boolean,delta:number) {
  return attend(queries.slice(0,2),queries,[[2,0],[0,8],[4+delta,4]],true,()=>hide?2:3)
}

export function positionPair(t:number,offset:number) {
  const encode=(p:number)=>[1,0.01].flatMap(w=>[Math.sin(p*w),Math.cos(p*w)])
  const left=encode(t),right=encode(t+offset)
  return {left,right,dot:left.reduce((sum,x,i)=>sum+x*right[i],0)}
}

export function headShape(heads:number,tokens:number) {
  const width=512
  return {depth:width/heads,divisor:Math.sqrt(width/heads),scores:heads*tokens*tokens,params:4*width**2}
}

export function budget(tokens:number,kvHeads:1|2|4|8=8) {
  // Eight query heads, d_k=d_v=64. Only the stored K/V heads are shared.
  return {matrix:8*tokens**2*2/2**20,cache:2*12*tokens*kvHeads*64*2/2**20}
}
