import type { Choice } from './tutorChat'

export type Draft = {question:string; code:string}

// Owned by the mounted studio. Never put snippets or opt-ins in the journal.
export class TutorDrafts {
  private choices = new Map<string,Choice>()
  private active?:string
  private current = new Map<number,string>()
  private byLesson = new Map<number,Map<string,Draft>>()
  private unread = new Map<string,string>()

  remember=false
  restored=false
  mode='explain'
  reply=''
  readonly times=new Map<string,{first:number;total:number}>()
  private key:string

  constructor(environment?:string) {
    this.key='studio.tutor.v1.'+environment
    if (!environment) return
    try {
      const data=JSON.parse(localStorage.getItem(this.key)??'null')
      if (!data || !Array.isArray(data.choices)) return
      const id=(v:unknown)=>typeof v==='string' && /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(v)
      for (const {provider,model,effort} of data.choices) {
        if (!id(provider) || !(model===null || id(model)) || !(effort===null || id(effort))) return
        this.choices.set(provider,{provider,model,effort})
      }
      if (!this.choices.has(data.active)) return
      this.active=data.active
      this.remember=this.restored=true
      if (typeof data.mode==='string') this.mode=data.mode
      if (['zh','both','en'].includes(data.reply)) this.reply=data.reply
    } catch { this.choices.clear() }
  }

  persist(remember:boolean,mode:string,reply:string) {
    this.mode=mode
    this.reply=reply
    this.remember=remember
    try {
      if (!remember) localStorage.removeItem(this.key)
      else {
        const choices=Array.from(this.choices.values(),({provider,model,effort})=>({provider,model,effort}))
        localStorage.setItem(this.key,JSON.stringify({choices,active:this.active,mode,reply}))
      }
      return true
    } catch { return false }
  }

  rememberChoice(choice:Choice) {
    this.restored=false
    this.active=choice.provider
    this.choices.set(choice.provider,choice)
  }

  choice(provider=this.active) {
    return provider ? this.choices.get(provider) : undefined
  }

  rememberError(lesson:number,session:string,reason:string) {
    this.unread.set(lesson+'/'+session,reason)
  }

  takeError(lesson:number,session:string) {
    const key=lesson+'/'+session
    const reason=this.unread.get(key)
    this.unread.delete(key)
    return reason
  }

  selected(lesson:number) {
    return this.current.get(lesson) ?? ''
  }

  select(lesson:number,session:string):Draft {
    this.current.set(lesson,session)
    return this.byLesson.get(lesson)?.get(session) ?? {question:'',code:''}
  }

  save(lesson:number,session:string,draft:Draft) {
    const drafts = this.byLesson.get(lesson) ?? new Map<string,Draft>()
    if (draft.question || draft.code) drafts.set(session,draft)
    else {
      drafts.delete(session)
      this.takeError(lesson,session)
    }
    this.byLesson.set(lesson,drafts)
  }

  sessions(lesson:number) {
    return Array.from(this.byLesson.get(lesson)?.keys() ?? [])
  }
}
