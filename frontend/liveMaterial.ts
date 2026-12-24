// Per studio, never persisted. Multiple code cells and figures can coexist.
// The preview and the send handler read the same committed snapshot.
const order = {example:0,code:1,exercise:1,check:2,card:2,revealed:2}
export type MaterialKind = keyof typeof order

export class LiveMaterial {
  private slots = new Map<symbol,{text:string;kind:MaterialKind}>()
  private listeners = new Set<()=>void>()

  // Resetting a figure or switching code versions remounts its slot.
  read = () => Array.from(this.slots.values())
    .sort((a,b)=>order[a.kind]-order[b.kind]).map(slot=>slot.text).join('\n\n')

  has = (kind:MaterialKind) => Array.from(this.slots.values()).some(slot=>slot.kind===kind)
  hasCode = () => this.has('code') || this.has('exercise')
  cardState = () => this.has('revealed') ? true : this.has('card') ? false : undefined

  subscribe = (listener:()=>void) => {
    this.listeners.add(listener)
    return ()=>{this.listeners.delete(listener)}
  }

  set(key:symbol,text?:string,kind:MaterialKind='example') {
    const previous=this.slots.get(key)
    if (previous?.text===text && (!previous || previous.kind===kind)) return
    if (text===undefined) this.slots.delete(key)
    else this.slots.set(key,{text,kind})
    for (const listener of this.listeners) listener()
  }
}
