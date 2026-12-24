// Keep the label and warning color on the same side of a threshold.
export function quotaPercent(value:number) {
  const rounded=+value.toFixed(1)
  if (value>0 && rounded===0) return '<0.1%'
  for (const limit of [5,20,100]) if (value<limit && rounded===limit) return '<'+limit+'%'
  return rounded+'%'
}

export function quotaAge(seconds:number, en:boolean) {
  const minutes=Math.floor(seconds/60)
  return minutes<1 ? (en?'Just now':'刚刚更新') : en?minutes+' min ago':minutes+' 分钟前更新'
}

export function untilReset(seconds:number,en:boolean) {
  if (seconds<=0) return en?'Reset due, refresh':'已到重置时间，请刷新'
  const mins=Math.ceil(seconds/60)
  const hours=Math.floor(mins/60)
  const parts=[Math.floor(hours/24),hours%24,mins%60]
  const units=en?['d','h','m']:[' 天',' 小时',' 分钟']
  const duration=parts.map((n,i)=>n?n+units[i]:'').filter(Boolean).join(' ')
  return en?'in '+duration:duration+'后'
}
