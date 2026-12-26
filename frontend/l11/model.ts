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

// C = AB with one read per input and one write per output, two bytes per element.
export function roofline(n:number,bandwidth:number) {
  const peak=128 // TFLOP/s, illustrative decimal units
  const work=2*n**3, bytes=6*n**2
  const compute=work/(peak*1e6), transfer=bytes/(bandwidth*1e3) // μs
  const intensity=work/bytes, ridge=peak*1000/bandwidth
  return {peak,work,bytes,compute,transfer,intensity,ridge,limit:Math.min(peak,intensity*bandwidth/1000)}
}

// Round a finite scalar to nearest, ties to even, retaining subnormals.
export function lowPrecision(x:number,format:'FP16'|'BF16') {
  if(x===0) return x
  const [bits,maxExp]=format==='FP16'?[10,15]:[7,127]
  const exp=Math.max(1-maxExp,Math.floor(Math.log2(Math.abs(x))))
  const unit=2**(exp-bits)
  const q=Math.abs(x)/unit
  const lo=Math.floor(q)
  const rounded=(q-lo===.5 ? lo+lo%2 : Math.round(q))*unit
  return Math.sign(x)*(rounded>=2**(maxExp+1)?Infinity:rounded)
}
