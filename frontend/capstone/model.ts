// The Python file is the single source for the exercise and solved notebooks.
export function starter(source:string) {
  let indent:string|undefined
  const lines:string[]=[]
  for(const line of source.split('\n')) {
    const task=line.match(/^( *)# Task: (.+)$/)
    if(task) {
      if(indent!==undefined) throw new Error('Nested exercise')
      indent=task[1]
      lines.push(indent+'# TODO: '+task[2],indent+'raise NotImplementedError("TODO")')
    } else if(line.trim()==='# END') {
      if(indent===undefined || line!==indent+'# END') throw new Error('Unmatched exercise boundary')
      indent=undefined
    } else if(indent===undefined) lines.push(line)
    else if(line.startsWith('# %% ')) throw new Error('Exercise crosses cells')
  }
  if(indent!==undefined) throw new Error('Unclosed exercise')
  return lines.join('\n')
}

export const vocab='abcdefgh'
export const windowSize=8
export function example(cue:string) {
  const sequence=cue+Array.from('efgh',c=>c+cue).join('')
  return {x:sequence.slice(0,-1),y:sequence.slice(1)}
}

export function uniformWeights(query:number,causal:boolean) {
  const n=causal?query+1:windowSize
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
