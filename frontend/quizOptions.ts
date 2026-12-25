import type { Question } from '../content/cs231n/chapter'
import type { ChapterKey } from './progress'

// FNV-1a gives each choice a stable rank across languages, retries and reloads.
function rank(id:string) {
  let hash=0x811c9dc5
  for (const c of id) hash=Math.imul(hash^c.charCodeAt(0),0x01000193)
  return hash>>>0
}

export function quizOptions(key:ChapterKey,question:number,options:Question['options']) {
  // Only the display label moves. Stored answers always refer to the original index.
  const choices=options.map((text,index)=>({text,index,rank:rank(`${question+1}.${index}.${key}`)}))
    .sort((a,b)=>a.rank-b.rank)
    .map(({text,index},position)=>({text,index,label:'ABC'[position]}))
  return {choices,lines:choices.map(({label,text})=>label+'. '+text)}
}
