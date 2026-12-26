// One ASCII pre-token. Each initial character represents one byte.
export function bpeRounds(piece:string) {
  if(!/^[a-z]+$/.test(piece)) throw new RangeError('Use a lowercase ASCII piece')
  let tokens=[...piece]
  const rounds=[]
  while(tokens.length>1) {
    const pairs=new Map<string,number>()
    for(let i=1;i<tokens.length;i++) {
      const pair=tokens[i-1]+' '+tokens[i]
      pairs.set(pair,(pairs.get(pair)??0)+1)
    }
    // Sorting a pair with a space separator preserves byte-tuple order for a–z.
    const [key,count]=[...pairs].sort(([a,x],[b,y])=>y-x || (a>b?-1:1))[0]
    const [left,right]=key.split(' ')
    rounds.push({tokens,next:left+' + '+right,count})
    const merged:string[]=[]
    for(let i=0;i<tokens.length;i++) {
      if(tokens[i]===left && tokens[i+1]===right) {
        merged.push(left+right)
        i++
      } else merged.push(tokens[i])
    }
    tokens=merged
  }
  return [...rounds,{tokens,next:'',count:0}]
}

// One sequence, d = 32, two dense MHA layers, two bytes per key/value element.
export function tokenCost(v:number,t:number,tied:boolean) {
  const d=32,layers=2
  return {params:(tied?1:2)*v*d,head:2*t*d*v,attention:4*layers*t*t*d,cache:2*layers*t*d*2}
}

export function normalizePair(offset:number,scale:number) {
  const x=[-3,-1,1,3].map(v=>scale*v+offset)
  const norm=(a:number[])=>{
    const rms=Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length+1e-5)
    return a.map(v=>v/rms)
  }
  return {x,ln:norm(x.map(v=>v-offset)),rms:norm(x)}
}

export function rotation(m:number,n:number,frequency:number) {
  const q=[Math.cos(m*frequency),Math.sin(m*frequency)]
  const k=[-Math.sin(n*frequency),Math.cos(n*frequency)]
  return {q,k,dot:q[0]*k[0]+q[1]*k[1]}
}

export function gateComparison(gate:number,up:number,width:number) {
  const silu=gate/(1+Math.exp(-gate))
  return {silu,product:silu*up,geluParams:2*32*64,gatedParams:3*32*width}
}
