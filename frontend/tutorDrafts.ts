import type { Choice, HistorySize, Mode, defaults } from './tutorChat'

export type Draft = {question:string; code:string}

type Settings = {
  enabled:Pick<typeof defaults,'lecture'|'concept'|'selection'|'history'>
  historySize:HistorySize; mode:Mode; promptMode?:Mode; reply:string; level:number
}

// Owned by the mounted studio. Never put snippets or opt-ins in the journal.
export class TutorDrafts {
  private choices = new Map<string,Choice>()
  private active?:string
  // A catalog result is only a UI hint for this page, service and exact choice.
  private checked?:{instance:string; choice:Choice; valid:boolean}
  private settings = new Map<string,Settings>()
  private current = new Map<number,string>()
  private byLesson = new Map<number,Map<string,Draft>>()
  private unread = new Map<string,string>()

  remember=false
  needsChoice=false
  mode='explain'
  reply=''
  readonly times=new Map<string,{first:number;total:number}>()
  private key:string

  constructor(environment?:string) {
    this.key='studio.tutor.v1.'+environment
    if (!environment) return
    try {
      const raw=localStorage.getItem(this.key)
      if (raw==null) return
      // A corrupt saved destination must not silently redirect a question.
      this.needsChoice=true
      const data=JSON.parse(raw)
      if (!data || !Array.isArray(data.choices)) return
      const id=(v:unknown)=>typeof v==='string' && /^[a-zA-Z0-9][a-zA-Z0-9._:/+-]{0,127}$/.test(v)
      const seen=new Set<string>()
      const choices=new Map<string,Choice>()
      for (const row of data.choices) {
        const {provider,model,effort}=row??{}
        if (!id(provider)) continue
        if (seen.has(provider)) {choices.delete(provider);continue}
        seen.add(provider)
        if ((model===null || id(model)) && (effort===null || id(effort))) choices.set(provider,{provider,model,effort})
      }
      if (!choices.has(data.active)) return
      this.choices=choices
      this.needsChoice=false
      this.active=data.active
      this.remember=true
      if (typeof data.mode==='string') this.mode=data.mode
      if (['zh','both','en'].includes(data.reply)) this.reply=data.reply
    } catch { this.choices.clear() }
  }

  persist(remember:boolean,mode=this.mode,reply=this.reply) {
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

  rememberChoice(choice:Choice,instance?:string) {
    this.needsChoice=false
    this.checked=instance ? {instance,choice,valid:true} : undefined
    this.active=choice.provider
    this.choices.set(choice.provider,choice)
  }

  recordCheck(instance:string,choice:Choice,valid:boolean) {
    if (choice===this.choice()) this.checked={instance,choice,valid}
  }

  checkedChoice(instance:string,choice:Choice) {
    const check=this.checked
    return check?.instance===instance && check.choice===choice ? check.valid : undefined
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

  rememberSettings(lesson:number,session:string,{enabled,historySize,mode,promptMode,reply,level}:Settings) {
    const {lecture,concept,selection,history}=enabled
    this.settings.set(lesson+'/'+session,{enabled:{lecture,concept,selection,history},historySize,mode,promptMode,reply,level})
  }

  settingsFor(lesson:number,session:string) {
    return this.settings.get(lesson+'/'+session)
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
