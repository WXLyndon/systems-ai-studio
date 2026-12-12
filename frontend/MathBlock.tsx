import katex from 'katex'
import 'katex/dist/katex.min.css'

// Only versioned course expressions reach this component. Notes remain plain text.
export default function MathBlock({expression}: {expression: string}) {
  const html = katex.renderToString(expression, {displayMode:true, trust:false, throwOnError:true})
  return <div dangerouslySetInnerHTML={{__html:html}}/>
}
