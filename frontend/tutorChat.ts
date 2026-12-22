import type { Lesson } from '../content/cs231n/lessons'
import type { ChapterSection, Question } from '../content/cs231n/chapter'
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
export type Turn = {request:string; mode:Mode; question:string; answer:string}
export type History = {
  session:string|null; sessions:{session:string; title:string; count:number}[]
  turns:Turn[]; available:boolean
}

export const labels = {
  lecture:['Lecture','当前讲次'], concept:['Concept','当前概念'], selection:['Selection','选中文本'],
  history:['Recent chat','最近对话'], notes:['Notes','个人笔记'], code:['Pasted code','作业代码'], quiz:['Quiz history','答题记录'],
}
export type Source = keyof typeof labels
export const defaults = {lecture:true,concept:true,selection:true,history:true,notes:false,code:false,quiz:false}

export function withoutPrivate(enabled:Record<Source,boolean>) {
  return {...enabled,notes:false,code:false,quiz:false}
}

export function references(lesson:Lesson, entry:Entry, section:ChapterSection|undefined, questions:Question[],
                           answers:ChapterProgress['answers'], selection:string, code:string, turns:Turn[], activeText?:string, tab?:Tab) {
  const video = tab==='lecture'
  const quiz = answers ? questions.flatMap((q,i)=>answers[i]===undefined ? [] :
    [q.ask[0]+'\nMy answer: '+q.options[answers[i]]]).join('\n') :
    entry.answer===undefined ? '' : lesson.quiz.ask[0]+'\nMy answer: '+lesson.quiz.choices[entry.answer]
  const recent:string[] = []
  for (const turn of turns.slice(-6).reverse()) {
    const pair = 'Student: '+turn.question+'\nTutor: '+turn.answer
    if (recent.join('\n\n').length+pair.length>16000) break
    recent.unshift(pair)
  }
  return {
    lecture: [`CS231n L${lesson.id} · ${lesson.title.join(' / ')}`, ...lesson.lead, ...(video?[]:lesson.task)].join('\n'),
    concept: video ? [...lesson.topic, 'Watch for / 带着问题看视频', ...lesson.quiz.ask].join('\n')
      : activeText ?? (section ? [...section.heading, ...section.intro,
      ...section.blocks.flatMap(b=>[b.math,...b.text]).filter(Boolean),...section.tip].join('\n')
      : [...lesson.topic, lesson.formula, ...lesson.example].join('\n')),
    selection, history:recent.join('\n\n'), notes:entry.note??'', code, quiz,
  }
}

export function attachments(sources:Record<Source,string>, enabled:Record<Source,boolean>, material='') {
  if (material && enabled.concept) sources={...sources,concept:sources.concept+'\n'+material}
  return (Object.keys(labels) as Source[]).filter(k=>enabled[k] && sources[k].trim())
    .map(k=>`[${labels[k][0]}]\n${sources[k]}`)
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
export async function stream(response:Response, append:(part:string)=>void) {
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
        if (event.type==='done') return
        if (event.type==='error') throw new Error(event.text)
        if (event.type==='delta') append(event.text)
      }
    }
  } finally {
    reader.releaseLock()
  }
}
