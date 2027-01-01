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

// Synthetic regression: train at integer x, validate at the intervening half steps.
export const trainingY=[1,1.5,7,9.5,8,3.5,4]
export const validationY=[2.25,4.25,5.75,6.25,5.75,4.75]

export function fitCurve(flexible:boolean,lambda:number) {
  const sum=(v:number[])=>v.reduce((a,b)=>a+b,0)
  const mean=sum(trainingY)/trainingY.length
  const center=(trainingY.length-1)/2
  const x=trainingY.map((_,i)=>i-center)
  const slope=sum(trainingY.map((y,i)=>x[i]*(y-mean)))/sum(x.map(v=>v*v))
  const line=x.map(v=>mean+v*slope)
  // Minimize (line_i + offset_i - y_i)² + λ offset_i² for each knot.
  const fitted=line.map((y,i)=>flexible?y+(trainingY[i]-y)/(1+lambda):y)
  const mse=(truth:number[],predict:(i:number)=>number)=>
    sum(truth.map((y,i)=>(predict(i)-y)**2))/truth.length
  return {line,fitted,train:mse(trainingY,i=>fitted[i]),
    validation:mse(validationY,i=>(fitted[i]+fitted[i+1])/2)}
}

export const optimizers=['SGD','Momentum','AdaGrad','RMSprop','Adam','AdamW'] as const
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
    } else if(method==='AdaGrad' || method==='RMSprop') {
      r=method==='AdaGrad'?r+g*g:0.99*r+0.01*g*g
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
