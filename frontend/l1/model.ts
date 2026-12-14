// Four pixels in row-major order, matching the first NumPy cell.
export const original = [[255,128,32],[48,196,160],[64,112,240],[224,80,144]]
export const channels = ['R','G','B'] as const

export function changeChannel(image:number[][], pixel:number, channel:number, value:number) {
  return image.map((rgb,i)=>i===pixel ? rgb.map((v,c)=>c===channel ? value : v) : rgb)
}

export function layouts(image:number[][]) {
  const scalar = (pixel:number, channel:number)=>({pixel,channel,value:image[pixel][channel]})
  const hwc = image.flatMap((rgb,p)=>rgb.map((_,c)=>scalar(p,c)))
  const chw = channels.flatMap((_,c)=>image.map((_,p)=>scalar(p,c)))
  return {HWC:hwc,CHW:chw}
}
