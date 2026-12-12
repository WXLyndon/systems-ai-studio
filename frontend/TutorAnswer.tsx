import { memo, useEffect, useRef } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'

function MathText({raw}:{raw:string}) {
  const element = useRef<HTMLSpanElement>(null)
  useEffect(()=>{
    const target = element.current!
    const displayMode = raw.startsWith('$$') || raw.startsWith('\\[')
    const edge = displayMode || raw.startsWith('\\(') ? 2 : 1
    try {
      if (raw.length>2000) throw new Error('Long expression')
      katex.render(raw.slice(edge,-edge),target,{displayMode,trust:false,throwOnError:true,
        maxExpand:300,maxSize:8,strict:'error'})
    } catch {
      target.textContent = raw
    }
  },[raw])
  return <span className="tutor-math" ref={element}/>
}

// Keep model output inert. Only these inline marks, formulas and code fences are rendered.
export const TutorAnswer = memo(function TutorAnswer({text}:{text:string}) {
  const parts = text.split(/(```[^\n]*\n[\s\S]*?```|`[^`\n]+`|\*\*[^*\n]+\*\*|\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\])/)
  return <div className="tutor-answer">{parts.map((part,i)=>{
    if (i%2===0) return part
    if (part.startsWith('```')) return <pre key={i}><code>{part.slice(part.indexOf('\n')+1,-3).trimEnd()}</code></pre>
    if (part.startsWith('`')) return <code key={i}>{part.slice(1,-1)}</code>
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2,-2)}</strong>
    return <MathText key={i} raw={part}/>
  })}</div>
})
