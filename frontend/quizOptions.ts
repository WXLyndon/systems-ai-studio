import type { Question } from '../content/cs231n/chapter'
import type { ChapterKey } from './progress'

// Mix the FNV-1a result with fmix32 so similar chapter keys affect the whole seed.
function questionSeed(id:string) {
  let hash=0x811c9dc5
  for (const c of id) hash=Math.imul(hash^c.charCodeAt(0),0x01000193)
  hash=Math.imul(hash^(hash>>>16),0x85ebca6b)
  hash=Math.imul(hash^(hash>>>13),0xc2b2ae35)
  return (hash^(hash>>>16))>>>0
}

export function labeledOptions(options:Question['options'],order=[0,1,2]) {
  // Only the display label moves. Stored answers always refer to the original index.
  const choices=order.map((index,position)=>({text:options[index],index,label:'ABC'[position]}))
  return {choices,lines:choices.map(({label,text})=>label+'. '+text)}
}

export function quizOptions(key:ChapterKey,question:number,options:Question['options']) {
  // Three starting points and two directions cover all six permutations.
  const seed=questionSeed(`${key}/${question+1}`)
  const start=seed%3, step=seed%2 ? 1 : 2
  return labeledOptions(options,[start,(start+step)%3,(start+2*step)%3])
}
