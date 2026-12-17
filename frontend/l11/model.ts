export function batch(replicas:number, micro:number, rounds:number) {
  const local=micro*rounds
  return {local,global:replicas*local}
}

// Rank 0 sees gradients [1, 3]. Each valid token on rank 1 contributes 8.
export function tokenMeans(count:number) {
  const total=2+count
  return {rankMean:count ? 5 : null, tokenMean:(4+8*count)/total,
    scaled:[2*4/total,2*8*count/total]}
}

// Decimal MB / (GB/s) gives milliseconds. Overlap cannot exceed the compute window.
export function ring(ranks:number, mb:number, gbps:number, overlapMs:number) {
  const rounds=2*(ranks-1)
  const sent=rounds*mb/ranks
  const launchUs=5, computeMs=40
  const comm=rounds*launchUs/1000+sent/gbps
  const exposed=Math.max(0,comm-Math.min(computeMs,overlapMs))
  return {rounds,sent,comm,exposed,computeMs,step:computeMs+exposed}
}

// MB per rank for a parameter count in millions. Master weights live with Adam.
export function stateMB(millions:number,ranks:number) {
  const weights=2*millions, gradients=2*millions, optimizer=12*millions
  return [weights+gradients+optimizer,weights+gradients+optimizer/ranks,
    weights+(gradients+optimizer)/ranks,(weights+gradients+optimizer)/ranks]
}

export function pipeline(stages:number,microbatches:number) {
  const slots=microbatches+stages-1
  const rows=Array.from({length:stages},(_,i)=>Array.from({length:slots},(_,t)=>
    t>=i && t<i+microbatches ? t-i+1 : 0))
  return {rows,slots,utilization:microbatches/slots}
}

export function replay(layers:number,segment:number) {
  if (!Number.isInteger(segment) || segment<1 || layers%segment!==0) {
    throw new RangeError('Expected equal segments')
  }
  const starts=layers/segment,extra=segment-1
  return {starts,extra,peak:starts+extra}
}
