// Per studio, never persisted. Multiple code cells and figures can coexist.
// The preview and the send handler read the same committed snapshot.
const order = {example:0,formula:0,code:1,exercise:1,trace:1,check:2,card:2,revealed:2}
export type MaterialKind = keyof typeof order

export class LiveMaterial {
  private slots = new Map<symbol,{text:string;kind:MaterialKind;bridgeTopic?:number}>()
  private listeners = new Set<()=>void>()

  // Resetting a figure or switching code versions remounts its slot.
  read = () => Array.from(this.slots.values())
    // Formula text already comes from the section or its open disclosure.
    .filter(slot=>slot.kind!=='formula')
    .sort((a,b)=>order[a.kind]-order[b.kind]).map(slot=>slot.text).join('\n\n')

  has = (kind:MaterialKind) => Array.from(this.slots.values()).some(slot=>slot.kind===kind)
  hasCode = () => this.has('code') || this.has('exercise') || this.has('trace')
  hasFormula = () => this.has('formula')
  cardState = () => this.has('revealed') ? true : this.has('card') ? false : undefined
  bridgeTopic = () => Array.from(this.slots.values()).find(slot=>slot.bridgeTopic!==undefined)?.bridgeTopic

  subscribe = (listener:()=>void) => {
    this.listeners.add(listener)
    return ()=>{this.listeners.delete(listener)}
  }

  set(key:symbol,text?:string,kind:MaterialKind='example',bridgeTopic?:number) {
    const previous=this.slots.get(key)
    if (text===undefined) {
      if(!this.slots.delete(key)) return
    } else {
      if(previous?.text===text && previous.kind===kind && previous.bridgeTopic===bridgeTopic) return
      this.slots.set(key,{text,kind,bridgeTopic})
    }
    for (const listener of this.listeners) listener()
  }
}
