export type Draft = {question:string; code:string}

// Owned by the mounted studio. Never put snippets or opt-ins in the journal.
export class TutorDrafts {
  private current = new Map<number,string>()
  private byLesson = new Map<number,Map<string,Draft>>()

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
    else drafts.delete(session)
    this.byLesson.set(lesson,drafts)
  }

  sessions(lesson:number) {
    return Array.from(this.byLesson.get(lesson)?.keys() ?? [])
  }
}
