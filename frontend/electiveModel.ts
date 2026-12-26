// One positive and K negatives with a shared cosine score. Divide the
// softmax denominator by the positive term before taking the logarithm.
export function contrast(angle:number,negative:number,count:number,temperature:number) {
  const positive=Math.cos(angle*Math.PI/180)
  const loss=Math.log1p(count*Math.exp((negative-positive)/temperature))
  return {positive,probability:Math.exp(-loss),loss}
}

export function sequenceScore(second:number) {
  const probability=.8*second*.25
  return {probability,nll:-Math.log(probability)}
}
