export type Inputs = {x: number; y: number; z: number}
export const defaults: Inputs = {x: -2, y: 5, z: -4}

export type Rule='line'|'linear'|'relu'
export function switches(u:number,v:number,rule:Rule) {
  const differences=[u-v,v-u]
  const hidden=rule==='relu'?differences.map(d=>Math.max(0,d)):differences
  const score=rule==='line'?u+v:hidden[0]+hidden[1]
  return {hidden,score,prediction:Number(score>=.5),label:Number(u!==v)}
}

export function scalar({x, y, z}: Inputs, skip: boolean) {
  const q = x + y
  const m = q * z
  return {x, y, z, q, m, f: skip ? m + x : m}
}

export function reverse({x, y, z}: Inputs, skip: boolean) {
  const q = x + y
  const dm = 1
  const dq = z * dm
  return {x: dq + (skip ? 1 : 0), y: dq, z: q * dm, q: dq, m: dm, f: 1}
}

export function check(inputs: Inputs, skip: boolean, key: keyof Inputs, step: number) {
  const evaluate = (delta: number) => scalar({...inputs, [key]: inputs[key] + delta}, skip).f
  const numeric = (evaluate(step) - evaluate(-step)) / (2 * step)
  const analytic = reverse(inputs, skip)[key]
  return {numeric, analytic, error: Math.abs(numeric - analytic)}
}

export const activations = ['ReLU','Sigmoid','Tanh','LeakyReLU','GELU','SiLU'] as const
export type Activation = typeof activations[number]
export function activate(kind: Activation, x: number) {
  if (kind === 'ReLU') return {value: Math.max(0,x), slope: x===0 ? null : Number(x>0)}
  if (kind === 'LeakyReLU') return {value:x<0 ? .01*x : x, slope:x===0 ? null : x<0 ? .01 : 1}
  if (kind === 'GELU') {
    // Differentiate the same tanh approximation that we plot.
    const c=Math.sqrt(2/Math.PI), a=.044715
    const t=Math.tanh(c*(x+a*x**3))
    return {value:x*(1+t)/2, slope:(1+t+x*(1-t*t)*c*(1+3*a*x*x))/2}
  }
  if (kind === 'Sigmoid' || kind === 'SiLU') {
    const s = 1/(1+Math.exp(-x))
    const ds=s*(1-s)
    return kind==='SiLU'?{value:x*s,slope:s+x*ds}:{value:s,slope:ds}
  }
  const value = Math.tanh(x)
  return {value, slope:1-value*value}
}

// Same two rows and row-major weights as the downloadable Python notebook.
const samples = [[1,-2],[-1,1]]
const W1 = [[1,-1,0.5],[0.5,1,-0.5]]
const b1 = [0.25,0,-0.25]
const W2 = [[1,0],[0,0.5],[0.6,0]]
export function network(row: number, adjust = 0) {
  const x = samples[row]
  const a = b1.map((b,j) => b+x[0]*W1[0][j]+x[1]*W1[1][j])
  const h = a.map(v=>Math.max(0,v))
  const scores = [0,1].map(j=>h.reduce((s,v,i)=>s+v*W2[i][j],0))
  scores[0] += h[2] * adjust
  const shifted = scores.map(s=>s-Math.max(...scores))
  const logSum = Math.log(Math.exp(shifted[0])+Math.exp(shifted[1]))
  const probabilities = shifted.map(s=>Math.exp(s-logSum))
  return {x, a, h, scores, probabilities, loss:logSum-shifted[row]}
}

// Vary just W2[2, 0] while keeping all other parameters fixed.
export function weightExperiment(rate: number) {
  const batch = (delta: number) => samples.map((_,i)=>network(i,delta))
  const loss = (delta: number) => batch(delta).reduce((s,r)=>s+r.loss,0)/samples.length
  const grad = batch(0).reduce((sum,r,i)=>
    sum+r.h[2]*(r.probabilities[0]-Number(i===0)),0)/samples.length
  const step = -rate*grad
  return {grad, old: W2[2][0], updated: W2[2][0]+step, before:loss(0), after:loss(step)}
}
