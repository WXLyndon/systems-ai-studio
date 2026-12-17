import { memo, useEffect, useRef } from 'react'
import katex from 'katex'
import { answerParts, mathStrict } from './answerParts'
import 'katex/dist/katex.min.css'
import './answer.css'

function MathText({raw}:{raw:string}) {
  const element = useRef<HTMLSpanElement>(null)
  useEffect(()=>{
    const target = element.current!
    const displayMode = raw.startsWith('$$') || raw.startsWith('\\[')
    const edge = displayMode || raw.startsWith('\\(') ? 2 : 1
    try {
      if (raw.length>2000) throw new Error('Long expression')
      katex.render(raw.slice(edge,-edge),target,{displayMode,trust:false,throwOnError:true,
        maxExpand:300,maxSize:8,strict:mathStrict})
    } catch {
      target.textContent = raw
    }
  },[raw])
  return <span className="tutor-math" ref={element}/>
}

// Keep model output inert. Only these inline marks, formulas and code fences are rendered.
export function AnswerContent({text}:{text:string}) {
  function render(part:ReturnType<typeof answerParts>[number],i:number):React.ReactNode {
    switch(part.kind) {
      case 'text': return part.text
      case 'block': return <pre key={i}><code>{part.text}</code></pre>
      case 'code': return <code key={i}>{part.text}</code>
      case 'bold': return <strong key={i}>{part.children.map(render)}</strong>
      case 'math': return <MathText key={i} raw={part.text}/>
    }
  }
  return <>{answerParts(text).map(render)}</>
}

export const TutorAnswer = memo(function TutorAnswer({text}:{text:string}) {
  return <div className="tutor-answer"><AnswerContent text={text}/></div>
})
