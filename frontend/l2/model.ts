export type Point = { x: number; y: number }
export type Metric = 'L1' | 'L2'

export const examples = [
  [3, 0, 'A'], [2, 2, 'B'], [-2, -2.25, 'B'], [-4.5, 0.5, 'A'],
  [-6, 3, 'A'], [-8, -2, 'A'], [-4, -4, 'A'], [-1, 4.5, 'A'],
  [5, -3, 'B'], [7, 2, 'B'], [4, 4, 'B'], [8, -1.5, 'B'],
] as const

export function neighbors(point:Point, k:number, metric:Metric) {
  const nearest = examples.map(([x,y,label])=>{
    const dx=x-point.x, dy=y-point.y
    return {x,y,label, distance:metric==='L1' ? Math.abs(dx)+Math.abs(dy) : Math.hypot(dx,dy)}
  }).sort((a,b)=>a.distance-b.distance).slice(0,k)
  const a = nearest.filter(n=>n.label==='A').length
  return {nearest,a,b:k-a,winner:a>k/2?'A':'B'}
}

export function distribution(scores:number[], target:number, temperature=1) {
  const max = Math.max(...scores)
  const shifted = scores.map(s=>(s-max)/temperature)
  const exp = shifted.map(z=>Math.exp(z))
  const total = exp.reduce((sum,v)=>sum+v,0)
  const probabilities = exp.map(v=>v/total)
  const gradient = probabilities.map((v,i)=>(v-Number(i===target))/temperature)
  return {shifted,probabilities,gradient,loss:Math.log(total)-shifted[target]}
}

// Feature coordinates are centered at pixel (220, 110), with y pointing up.
const scale = 95
export const initialWeight = -1.4
export function linear(point:Point, weight:number, bias:number) {
  const x = (point.x-220)/scale, y = (110-point.y)/scale
  const cat = {wx:weight,wy:0.8,b:bias}
  const plane = {wx:1.35,wy:0.65,b:0}
  const dog = {wx:0,wy:-1.5,b:0}
  const scores = [cat,plane,dog].map(c=>c.wx*x+c.wy*y+c.b)
  // Intersect the two pairwise equalities with the dog score, then the plot edges.
  const slope = plane.wx/(plane.wy-dog.wy)
  const offset = scale*bias/((cat.wy-dog.wy)*slope-weight)
  const junction = `${220+offset},${110+slope*offset}`
  const top = `${220+(110*(cat.wy-plane.wy)+scale*bias)/(plane.wx-weight)},0`
  const left = `0,${110+(-220*weight+scale*bias)/(cat.wy-dog.wy)}`
  const right = `440,${110+220*slope}`
  const zones = [
    `0,0 ${top} ${junction} ${left}`,
    `${top} 440,0 ${right} ${junction}`,
    `${left} ${junction} ${right} 440,240 0,240`,
  ]
  const edges = `M${top} L${junction} L${left} M${junction} L${right}`
  return {scores, x, y, zones, edges}
}

// Two row samples, three classes, zero bias. Match classification.py.
export const features = [[1,1],[1,-1]]
export const weights = [[1,1,1],[1,0,-1]]
export const labels = [0,1]
export const transpose = (m:number[][])=>m[0].map((_,i)=>m.map(row=>row[i]))
export function product(left:number[][],right:number[][]) {
  const columns = transpose(right)
  return left.map(row=>columns.map(col=>row.reduce((sum,x,i)=>sum+x*col[i],0)))
}
export const logits = product(features,weights)
export const gradients = logits.map((row,i)=>
  distribution(row,labels[i]).gradient.map(v=>v/features.length))
