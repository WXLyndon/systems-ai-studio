// Four pixels in row-major order, matching the first NumPy cell.
export const original = [[255,128,32],[48,196,160],[64,112,240],[224,80,144]]
export const channels = ['R','G','B'] as const

export const biasShapes = ['(2,)','(1,2)','(2,1)'] as const
const bias=[-10,10]
export function pixelScores(rgb:number[]) {
  return bias.map((b,i)=>rgb[i]+b)
}
export function broadcast(n:2|3, shape:typeof biasShapes[number]) {
  // X @ W in pixels.py selects the first two channels of each original pixel.
  const scores=original.slice(0,n).map(rgb=>rgb.slice(0,2))
  const column=shape==='(2,1)'
  const aligned=column?'(2,1)':'(1,2)'
  const offsets=column && n!==bias.length ? null :
    scores.map((row,i)=>row.map((_,j)=>bias[column?i:j]))
  const result=offsets && scores.map((row,i)=>row.map((v,j)=>v+offsets[i][j]))
  return {scores,aligned,offsets,result}
}

export function changeChannel(image:number[][], pixel:number, channel:number, value:number) {
  return image.map((rgb,i)=>i===pixel ? rgb.map((v,c)=>c===channel ? value : v) : rgb)
}

export function layouts(image:number[][]) {
  const scalar = (pixel:number, channel:number)=>({pixel,channel,value:image[pixel][channel]})
  const hwc = image.flatMap((rgb,p)=>rgb.map((_,c)=>scalar(p,c)))
  const chw = channels.flatMap((_,c)=>image.map((_,p)=>scalar(p,c)))
  return {HWC:hwc,CHW:chw}
}
