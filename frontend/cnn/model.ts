export const pixels = [
  [0,0,1,1,1], [0,0,1,2,1], [0,0,1,1,1], [0,0,0,1,1], [0,0,0,1,1],
]
export const kernels = [
  [[-1,0,1],[-1,0,1],[-1,0,1]],
  [[1,0,-1],[1,0,-1],[1,0,-1]],
  [[0,0,0],[0,1,0],[0,0,0]],
]

export function square<T>(side:number, value:(row:number,col:number)=>T) {
  return Array.from({length:side},(_,r)=>Array.from({length:side},(_,c)=>value(r,c)))
}

// Rows are true classes. Keep all classes in the macro average, even absent ones.
export function classReport(counts:number[][]) {
  const ratio=(n:number,d:number)=>d?n/d:0
  const sum=(a:number,b:number)=>a+b
  const actual=counts.map(row=>row.reduce(sum,0))
  const predicted=counts.map((_,i)=>counts.reduce((s,row)=>s+row[i],0))
  const metrics=counts.map((row,i)=>{
    const tp=row[i]
    return [ratio(tp,predicted[i]),ratio(tp,actual[i]),ratio(2*tp,predicted[i]+actual[i])]
  })
  return {
    byRow:counts.map((row,i)=>row.map(n=>ratio(n,actual[i]))),
    byColumn:counts.map(row=>row.map((n,j)=>ratio(n,predicted[j]))),
    metrics,
    macroF1:ratio(metrics.map(m=>m[2]).reduce(sum,0),counts.length),
    accuracy:ratio(counts.map((row,i)=>row[i]).reduce(sum,0),actual.reduce(sum,0)),
  }
}

export function convolve(kernel:number[][], stride:number, pad:number) {
  const input = square(pixels.length+2*pad,(i,j)=>pixels[i-pad]?.[j-pad]??0)
  const side = Math.floor((input.length-kernel.length)/stride)+1
  function terms(i:number,j:number) {
    return kernel.flatMap((row,u)=>row.map((weight,v)=>input[i*stride+u][j*stride+v]*weight))
  }
  const output = square(side,(i,j)=>terms(i,j).reduce((a,b)=>a+b,0))
  return {input,output,terms,side}
}

// One channel, same cross-correlation convention as convolve. Each entry
// records the output coordinate and weight on a path to one input pixel.
export function inputGradient(kernel:number[][],stride:number,pad:number,upstream:number[][]) {
  type Contribution = {i:number;j:number;weight:number;value:number}
  const paths=square<Contribution[]>(pixels.length,()=>[])
  upstream.forEach((row,i)=>row.forEach((dy,j)=>{
    kernel.forEach((weights,u)=>weights.forEach((weight,v)=>{
      paths[i*stride+u-pad]?.[j*stride+v-pad]?.push({i,j,weight,value:dy*weight})
    }))
  }))
  const dx=paths.map(row=>row.map(terms=>terms.reduce((sum,t)=>sum+t.value,0)))
  return {dx,paths}
}

export function pool(maximum:boolean, highCenter:boolean) {
  const input = [[1,2,3],[4,highCenter?9:0,6],[7,8,5]]
  const gradient = square(3,()=>0)
  const output = square(2,(r,c)=>{
    const window = [[r,c],[r,c+1],[r+1,c],[r+1,c+1]]
    const values = window.map(([i,j])=>input[i][j])
    if (maximum) {
      const best = Math.max(...values)
      const [i,j] = window[values.indexOf(best)]
      gradient[i][j]++
      return best
    }
    window.forEach(([i,j])=>{gradient[i][j]+=0.25})
    return values.reduce((a,b)=>a+b,0)/4
  })
  return {input,output,gradient}
}

export function field(late:boolean, dilation:number) {
  let side=32, jump=1, span=1
  function layer(name:string,k:number,stride:number,pad:number,d=1) {
    const width = (k-1)*d+1
    side = Math.floor((side+2*pad-width)/stride)+1
    span += (width-1)*jump
    jump *= stride
    return {name,side,span,jump,stride}
  }
  const first = layer('Conv 3×3',3,1,1)
  return late ? [first,layer('Conv 3×3',3,1,dilation,dilation),layer('Pool 2×2',2,2,0)]
    : [first,layer('Pool 2×2',2,2,0),layer('Conv 3×3',3,1,dilation,dilation)]
}

export function costs(width:number, side:number) {
  const plain = 9*64*64
  const compressed = 2*64*width+9*width*width
  return {plain,compressed,ratio:compressed/plain,macs:compressed*side*side}
}

export function stats(values:number[]) {
  const mean=values.reduce((a,b)=>a+b,0)/values.length
  return {mean,variance:values.reduce((s,x)=>s+(x-mean)**2,0)/values.length}
}

export type Stats = ReturnType<typeof stats>
export const initial:Stats = {mean:0,variance:1}
function normInput(shift:number) {
  // In NCHW order. Row = sample, first two entries = channel 0.
  return [[1,3,4,6],[5,7,8,10].map(x=>x+shift)]
}

export function normalization(shift:number, mode:'BN'|'LN'|'eval', running:Stats) {
  const input = normInput(shift)
  const batch = stats([1,3,5+shift,7+shift])
  const used = mode==='LN'?stats(input[0]):mode==='BN'?batch:running
  const normalized = (input[0][0]-used.mean)/Math.sqrt(used.variance+1e-5)
  const next = {mean:0.9*running.mean+0.1*batch.mean,variance:0.9*running.variance+0.1*batch.variance*4/3}
  return {input,used,normalized,next}
}

export function residual(x:number, slope:number, relu:boolean) {
  const branch = x*slope
  const sum = x+branch
  const gate = relu && sum<=0 ? 0 : 1
  const branchGrad = gate ? slope : 0
  return {branch,sum,output:relu?Math.max(0,sum):sum,skipGrad:gate,branchGrad,grad:gate+branchGrad}
}

// One upstream entry, unit affine scale. Each NCHW row holds two pairs of spatial values.
export function normBackward(mode:'BN'|'LN',source:number,dy:number) {
  const input=normInput(0)
  const group=(i:number)=>mode==='BN'?Math.floor(i%4/2):Math.floor(i/4)
  const active=(i:number)=>group(i)===group(source)
  const x=input.flat()
  const members=x.filter((_,i)=>active(i))
  const {mean,variance}=stats(members)
  const r=1/Math.sqrt(variance+1e-5)
  const z=(i:number)=>(x[i]-mean)*r
  const dx=input.map((row,n)=>row.map((_,j)=>{
    const i=n*4+j
    return active(i)?dy*r*(Number(i===source)-(1+z(i)*z(source))/members.length):0
  }))
  return {input,dx,dgamma:dy*z(source),dbeta:dy}
}

export function dropout(x:number[],dy:number[],draws:number[],p:number,training:boolean) {
  if (!(p>=0 && p<1) || dy.length!==x.length || draws.length!==x.length)
    throw new RangeError('Expected 0 ≤ p < 1 and one upstream gradient and draw per input')
  const mask=x.map((_,i)=>Number(!training || draws[i]>=p))
  const scale=training?1/(1-p):1
  const apply=(value:number,i:number)=>mask[i]?value*scale:0
  return {mask,scale,y:x.map(apply),dx:dy.map(apply)}
}

// A one-dimensional slice of an image with identical rows. Two opposite
// filters detect transitions. A second layer pairs edges two columns apart.
export const patterns=['stripe','edge','wide','texture'] as const
export function stripeFeatures(pattern:typeof patterns[number],shift:boolean) {
  const start=shift?2:1
  const image=Array.from({length:14},(_,i)=>{
    const x=i-start
    return Number(x>=0 && (pattern==='edge' || (pattern==='wide'?x<3:pattern==='texture'?x<10 && x%4<2:x<2)))
  })
  const rise=image.map((v,i)=>Math.max(0,v-(image[i-1]??0)))
  const fall=image.map((v,i)=>Math.max(0,(image[i-1]??0)-v))
  const stripe=rise.map((v,i)=>Math.max(0,v+(fall[i+2]??0)-1))
  return {image,rise,fall,stripe}
}

// Each row of a channel patch is [0,0,value]. The two filters use the
// edge kernel from the window lab, with a different sign or zero per slice.
export function channelResponses(rgb:number[]) {
  const slices=rgb.map(value=>kernels[0].reduce((sum,row)=>sum+row[2]*value,0))
  const [red,green,blue]=slices
  return {slices,all:red+green+blue,contrast:red-green}
}
