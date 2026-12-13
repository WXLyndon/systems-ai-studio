// Per studio, never persisted. Multiple code cells and figures can coexist.
// The preview and the send handler read the same committed snapshot.
export class LiveMaterial {
  private slots = new Map<symbol,string>()
  private listeners = new Set<()=>void>()

  read = () => Array.from(this.slots.values()).join('\n\n')

  subscribe = (listener:()=>void) => {
    this.listeners.add(listener)
    return ()=>{this.listeners.delete(listener)}
  }

  set(key:symbol,text?:string) {
    if (this.slots.get(key)===text) return
    if (text===undefined) this.slots.delete(key)
    else this.slots.set(key,text)
    for (const listener of this.listeners) listener()
  }
}
