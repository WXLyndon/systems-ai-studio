// The rows of the L2 example have logits [a+1, a, a-1] and its reverse.
export function regularized(a:number, lambda:number) {
  const data = Math.log(1+Math.exp(-1)+Math.exp(-2)) + 0.5
  const penalty = lambda*(3*a*a+2)/2
  return {data,penalty,total:data+penalty}
}

export function descent(rate:number, single:boolean, start=3, steps=12) {
  const path=[start]
  for(let i=0;i<steps;i++) {
    const target=single ? (i%2===0 ? 1 : -1) : 0
    path.push(path[i]-2*rate*(path[i]-target))
  }
  return path
}

export const optimizers=['SGD','Momentum','RMSprop','Adam','AdamW'] as const
export type Method=typeof optimizers[number]
export type State={u:number; v:number; loss:number}

// State is independent per coordinate. The decay factor is applied only to AdamW.
function coordinate(method:Method, start:number, curvature:number, rate:number) {
  let x=start, m=0, r=0
  const eps=1e-8
  return (step:number)=>{
    const g=curvature*x
    let direction=g
    if(method==='Momentum') {
      m=0.9*m+g
      direction=m
    } else if(method==='RMSprop') {
      r=0.99*r+0.01*g*g
      direction=g/(Math.sqrt(r)+eps)
    } else if(method==='Adam' || method==='AdamW') {
      m=0.9*m+0.1*g
      r=0.999*r+0.001*g*g
      const corrected=m/(1-0.9**step)
      direction=corrected/(Math.sqrt(r/(1-0.999**step))+eps)
      if(method==='AdamW') direction+=0.1*x
    }
    x-=rate*direction
    return x
  }
}

export function trajectory(method:Method, rate:number, steps=20):State[] {
  const nextU=coordinate(method,3,1,rate)
  const nextV=coordinate(method,2,10,rate)
  const points:State[]=[]
  for(let step=0;step<=steps;step++) {
    const u=step?nextU(step):3
    const v=step?nextV(step):2
    points.push({u,v,loss:(u*u+10*v*v)/2})
  }
  return points
}

export const totalSteps=20
export function schedule(step:number, warmup:number, peak:number, floor:number) {
  if(step<=warmup) return peak*step/warmup
  const phase=Math.PI*(step-warmup)/(totalSteps-warmup)
  return floor+(peak-floor)*(1+Math.cos(phase))/2
}
