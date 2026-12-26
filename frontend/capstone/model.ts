export const vocab='abcdefgh'
export const windowSize=8
export function example(cue:string) {
  const sequence=cue+Array.from('efgh',c=>c+cue).join('')
  return {x:sequence.slice(0,-1),y:sequence.slice(1)}
}

export function uniformWeights(query:number,causal:boolean,valid=windowSize) {
  if(!Number.isInteger(valid) || valid<1 || valid>windowSize) throw new RangeError('No visible first key or invalid length')
  const n=causal?Math.min(query+1,valid):valid
  return Array.from({length:windowSize},(_,i)=>i<n?1/n:0)
}

export const peakRate=.01

export function schedule(step:number) {
  return step<=5 ? peakRate*step/5 : peakRate/2*(1+Math.cos(Math.PI*(step-5)/75))
}

export function groups(micro:number) {
  if(!Number.isInteger(micro) || micro<1) throw new RangeError('Invalid microbatch size')
  return Array.from({length:Math.ceil(8/micro)},(_,i)=>Math.min(micro,8-i*micro))
}

export function budget(batch:number,tokens:number) {
  const d=32,f=64,layers=2,v=vocab.length
  const projections=4*d*d+2*d*f
  const params=(2*v+windowSize)*d+layers*(projections+4*d)+2*d
  const linear=2*batch*tokens*(layers*projections+d*v)
  const attention=4*batch*layers*tokens*tokens*d
  return {params,bytes:16*params,linear,attention,flops:linear+attention}
}

export function chunkWeights(micro:number,seventh:number,eighth:number) {
  if(![seventh,eighth].every(n=>Number.isInteger(n) && n>=0 && n<=windowSize))
    throw new RangeError('Invalid target length')
  const lengths=[8,8,8,8,8,8,seventh,eighth]
  let start=0
  const rows=groups(micro).map(size=>{
    const part=lengths.slice(start,start+size)
    start+=size
    return {size,tokens:part.reduce((a,b)=>a+b),samples:part.filter(Boolean).length}
  })
  const active=rows.filter(r=>r.tokens).length
  const samples=lengths.filter(Boolean).length
  const total=lengths.reduce((a,b)=>a+b)
  return rows.map(row=>({...row,equal:row.tokens?1/active:0,bySample:row.samples/samples,byToken:row.tokens/total}))
}

export const fixedScores=[2,1,1.5,0,0.5,-1,-0.5,-1.5]
export const strategies=['Greedy','Temperature','Top-k','Top-p'] as const
export function sampling(mode:typeof strategies[number],temperature:number,k:number,p:number) {
  if(!(temperature>0 && Number.isInteger(k) && k>=1 && k<=vocab.length && p>0 && p<=1))
    throw new RangeError('Invalid sampling settings')
  const order=fixedScores.map((_,i)=>i).sort((a,b)=>fixedScores[b]-fixedScores[a])
  const mass=fixedScores.map(x=>Math.exp((x-fixedScores[order[0]])/temperature))
  const total=mass.reduce((a,b)=>a+b)
  let kept=0
  const candidates:number[]=[]
  for(const id of order) {
    candidates.push(id)
    kept+=mass[id]
    if(mode==='Greedy' || (mode==='Top-k' && candidates.length===k) ||
      (mode==='Top-p' && p<1 && kept>=p*total)) break
  }
  const probs=mass.map((m,i)=>candidates.includes(i)?m/kept:0)
  // Match the CPU notebook's Park–Miller draws, accumulating in vocabulary order.
  let seed=231
  const draws=Array.from({length:windowSize},()=>{
    seed=seed*16807%2147483647
    let u=seed/2147483647
    const id=probs.findIndex(prob=>(u-=prob)<0)
    return vocab[id]
  }).join('')
  return {probs,candidates:candidates.map(i=>vocab[i]).join(''),draws}
}
