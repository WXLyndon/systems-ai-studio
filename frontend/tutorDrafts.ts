import type { Choice, HistorySize, Mode, Turn, defaults } from './tutorChat'

export type Draft = {
  question:string; code:string; needs?:'code'|'concept'
  submitted?:{request:string; sentCode:boolean}
}

type PreferenceChange = {mode?:string; reply?:string} | {
  choice:Choice; consent?:boolean; initialMode:string; initialReply:string
}

// Undefined indicates a damaged destination. Null means no saved preferences.
function preferences(key:string) {
  const raw=localStorage.getItem(key)
  if (raw==null) return null
  try {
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
    const mode=typeof data.mode==='string'?data.mode:'explain'
    const reply=['zh','both','en'].includes(data.reply)?data.reply:''
    return {choices,active:data.active as string,mode,reply}
  } catch { return undefined }
}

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

  needsChoice=false
  mode='explain'
  reply=''
  readonly times=new Map<string,{first:number;total:number}>()
  readonly key:string

  constructor(environment?:string) {
    this.key='studio.tutor.v1.'+environment
    if (!environment) return
    try {
      const saved=preferences(this.key)
      this.needsChoice=saved===undefined
      if (!saved) return
      this.choices=saved.choices
      this.active=saved.active
      this.mode=saved.mode
      this.reply=saved.reply
    } catch { this.needsChoice=true }
  }

  remembering() {
    try { return !!preferences(this.key) }
    catch { return false }
  }

  async persist(change:PreferenceChange) {
    // Re-read inside the origin-wide lock. Changing language or mode never
    // grants consent or changes where another tab's next question will go.
    const write=()=>{
      if ('choice' in change && change.consent===false) {
        localStorage.removeItem(this.key)
        return
      }
      const saved=preferences(this.key)
      if (!saved && !('choice' in change && change.consent)) return
      const choices=saved?.choices??new Map(this.choices)
      let active=saved?.active, mode=saved?.mode, reply=saved?.reply
      if ('choice' in change) {
        active=change.choice.provider
        choices.set(active,change.choice)
        mode??=change.initialMode
        reply??=change.initialReply
      } else {
        mode=change.mode??mode
        reply=change.reply??reply
      }
      const rows=Array.from(choices.values(),({provider,model,effort})=>({provider,model,effort}))
      localStorage.setItem(this.key,JSON.stringify({choices:rows,active,mode,reply}))
      this.mode=mode??'explain'
      this.reply=reply??''
    }
    try {
      if (globalThis.navigator?.locks) await navigator.locks.request(this.key,write)
      else write()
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

  // Only a completed read from the same service and chat can settle a lost
  // final event. Identical question text in an earlier turn isn't evidence.
  reconcile(lesson:number,session:string,turns:Turn[]) {
    const draft=this.select(lesson,session)
    if (!draft.submitted) return draft
    const {submitted,...original}=draft
    // A disconnected request may still be finishing. Keep its ID in the
    // cache until another read finds it or the learner edits the draft.
    if (!turns.some(turn=>turn.request===submitted.request)) {
      this.rememberError(lesson,session,'unconfirmed')
      return original
    }
    const next={question:'',code:submitted.sentCode?'':draft.code}
    this.takeError(lesson,session)
    this.save(lesson,session,next)
    return next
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
