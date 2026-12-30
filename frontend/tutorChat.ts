import type { Lesson } from '../content/cs231n/lessons'
import type { GuidedSection, Question } from '../content/cs231n/chapter'
import type { Entry, Tab } from './journal'
import type { ChapterProgress } from './progress'

export const modes = {
  explain: ['Explain','解释概念','Explain the idea with a tiny example.','举一个能手算的例子，帮我理解这个概念。'],
  derive: ['Derive','数学推导','Derive the key equation step by step.','从定义开始推导关键公式，标出每一步的维度。'],
  hint: ['Hint','分级提示','Give me one hint for the exercise.','这道练习应该从哪里入手？先给我一个提示。'],
  debug: ['Debug','代码诊断','Help me check my code and tensor shapes.','帮我检查这段代码的逻辑和张量形状。'],
  quiz: ['Quiz me','主动提问','Ask one question and wait for my answer.','用一道题检查我的理解，先等我回答。'],
  socratic: ['Socratic','追问引导','Guide me with a question about my assumptions.','通过追问帮我找到理解上的盲点。'],
  interview: ['Interview','英文面试','Start a mock technical interview on this topic.','Start a mock technical interview on this topic.'],
} as const
export type Mode = keyof typeof modes
export type Choice = {provider:string; model:string|null; effort:string|null}
export type TutorModel = {id:string; name:string; efforts:string[]; defaultEffort:string|null}
export const tutorProtocol=1
export type Provider = {id:string; name:string; available:boolean; defaultChoice:Choice|null; models?:TutorModel[]; error?:string; subscription?:string; status?:{version:string; fallback:boolean}}
export const legacyProvider='codex'
export type Turn = {request:string; mode:Mode; question:string; answer:string} & Partial<Choice>

export function chooseModel(provider:string, model:TutorModel):Choice {
  const effort = model.efforts.includes('high') ? 'high' : model.defaultEffort
  return {provider,model:model.id,effort}
}

export function providerName(id=legacyProvider, providers:Provider[]=[]) {
  return providers.find(p=>p.id===id)?.name ?? (id===legacyProvider?'Codex':id)
}

export function badge({provider,model,effort}:Partial<Choice>,providers?:Provider[]) {
  const level=effort && (effort==='xhigh'?'XHigh':effort[0].toUpperCase()+effort.slice(1))
  return [providerName(provider,providers),model,level].filter(Boolean).join(' · ')
}
export type History = {
  session:string|null; sessions:{session:string; title:string; count:number}[]
  turns:Turn[]; available:boolean; protocol:number; providers:Provider[]
}

export function initialChoice(providers:Provider[], saved?:Choice) {
  // Only the server's default or a deliberate user selection may receive a question.
  if (saved) {
    const provider=providers.find(p=>p.id===saved.provider && p.available)
    if (!provider || (saved.model===null && !validChoice(provider,saved))) return null
    return saved
  }
  return providers.find(p=>p.available && p.defaultChoice)?.defaultChoice ?? null
}

export function validChoice(provider:Provider|undefined, choice:Choice|null) {
  if (!choice || !provider?.available || choice.provider!==provider.id ||
      provider.error==='missing' || provider.error==='login') return false
  if (choice.model===null) return provider.defaultChoice?.effort===choice.effort
  const model=provider.models?.find(m=>m.id===choice.model)
  return !!model && (model.efforts.length ? model.efforts.some(e=>e===choice.effort) : choice.effort===null)
}

export const labels = {
  lecture:['Lecture','当前讲次'], concept:['Concept','当前概念'], selection:['Selection','选中文本'],
  notes:['Notes','个人笔记'], code:['Pasted code','作业代码'], quiz:['Quiz history','答题记录'],
  history:['Recent chat','最近对话'],
}
export type Source = keyof typeof labels
export const defaults = {lecture:true,concept:true,selection:true,history:true,notes:false,code:false,quiz:false}
export const conceptOnly = {...defaults,lecture:false,selection:false,history:false}
export const limits = {history:16000,context:32000,question:4000}
export const historySizes = [1,3,6] as const
export type HistorySize = typeof historySizes[number]

export function withoutPrivate(enabled:Record<Source,boolean>) {
  return {...enabled,notes:false,code:false,quiz:false}
}

export function references(lesson:Lesson, entry:Entry, section:GuidedSection|undefined, questions:Question[],
                           answers:ChapterProgress['answers'], selection:string, code:string, turns:Turn[], activeText?:string, tab?:Tab,
                           provider:string|null=legacyProvider, shareHistory=false, historySize:HistorySize=6) {
  const video = tab==='lecture'
  const quiz = answers ? questions.flatMap((q,i)=>answers[i]===undefined ? [] :
    [q.ask[0]+'\nMy answer: '+q.options[answers[i]]]).join('\n') :
    entry.answer===undefined ? '' : lesson.quiz.ask[0]+'\nMy answer: '+lesson.quiz.choices[entry.answer]
  const recent:string[] = []
  const historyIds:string[] = []
  const eligible = shareHistory ? turns : turns.filter(turn=>(turn.provider??legacyProvider)===provider)
  // The server accepts only a contiguous suffix of eligible complete turns.
  // Count UTF-16 units, including separators, just like recent_chat on the server.
  const candidates = eligible.slice(-historySize)
  let length=0
  for (const turn of candidates.reverse()) {
    const pair = 'Student: '+turn.question+'\nTutor: '+turn.answer
    length+=pair.length+(recent.length?2:0)
    if (length>limits.history) break
    historyIds.unshift(turn.request)
    recent.unshift(pair)
  }
  return {
    lecture: [`CS231n L${lesson.id} · ${lesson.title.join(' / ')}`, ...lesson.lead, ...(video?[]:lesson.task)].join('\n'),
    concept: video ? [...lesson.topic, 'Watch for / 带着问题看视频', ...lesson.quiz.ask].join('\n')
      : activeText ?? (section ? [...section.heading, ...section.intro,
      ...(section.comparison??[]).flatMap(row=>[...row.label,...row.text]),
      ...section.blocks.flatMap(b=>[b.math,...b.text]).filter(Boolean),...section.tip,
      ...(section.reflection?.question??[])].join('\n')
      : [...lesson.topic, lesson.formula, ...lesson.example].join('\n')),
    selection, historyIds, history:recent.join('\n\n'), historyClipped:recent.length<candidates.length,
    notes:entry.note??'', code, quiz,
  }
}

export function composeContext(sources:Record<Source,string>, enabled:Record<Source,boolean>, material='') {
  const selected:string[]=[]
  function add(key:Source) {
    const value=key==='concept' && material ? sources.concept+'\n'+material : sources[key]
    const text=value.trim() ? `[${labels[key][0]}]\n${value}` : ''
    const included=!!text && enabled[key]
    // Charge the separator to the following item so checked counts sum to the preview.
    const size=text.length+(included && selected.length?2:0)
    if (included) selected.push(text)
    return {key,size,included}
  }
  // Build the wire payload before appending the preview-only, server-rebuilt suffix.
  const parts=(Object.keys(labels) as Source[]).filter(key=>key!=='history').map(add)
  const base=selected.join('\n\n')
  const history=add('history')
  return {parts:[...parts,history],selected,context:history.included?selected.join('\n\n'):base,base}
}

export function attachments(sources:Record<Source,string>, enabled:Record<Source,boolean>, material='') {
  return composeContext(sources,enabled,material).selected
}

export function uuid() {
  return crypto.randomUUID().replaceAll('-','')
}

export async function check(response:Response) {
  if (!response.ok) {
    if (response.status===404 || response.status===501) throw new Error('restart')
    throw new Error(await response.json())
  }
  return response
}

export function post(action:'ask'|'cancel', data:object, headers:Record<string,string>, signal?:AbortSignal) {
  return fetch('/api/tutor/'+action,{method:'POST',headers:{'Content-Type':'application/json',...headers},
    body:JSON.stringify(data),signal,keepalive:action==='cancel'}).then(check)
}

// The transport can split a UTF-8 character or deliver several events in one read.
export async function stream(response:Response, append:(part:string)=>void, ready?:()=>void) {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) throw new Error('network')
      const lines = (buffer+chunk.value).split('\n')
      buffer = lines.pop()!
      for (const line of lines) {
        const event = JSON.parse(line)
        if (event.type==='done') {
          if (typeof event.provider==='string') {
            return {provider:event.provider,model:event.model,effort:event.effort} as Choice
          }
          return
        }
        if (event.type==='error') throw new Error(event.text)
        if (event.type==='ready') ready?.()
        if (event.type==='delta') append(event.text)
      }
    }
  } finally {
    reader.releaseLock()
  }
}
