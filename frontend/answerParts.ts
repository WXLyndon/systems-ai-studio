export function mathStrict(code:string) {
  // Unescaped % can silently hide the rest of an equation. Keep commentAtEnd strict.
  return code==='unicodeTextInMathMode' || code==='newLineInDisplayMode' ? 'ignore' : 'error'
}

type Inline = {kind:'text'|'math'|'code'|'block'; text:string}
type Part = Inline | {kind:'bold'; children:Inline[]}

// Keep code and display math ahead of single-dollar delimiters. A price
// cannot close a span. Also guard amounts next to Chinese text or punctuation.
const tokens = new RegExp('(' + [
  /```[^\n]*\n[\s\S]*?```/, /`[^`\n]+`/,
  /\$\$[\s\S]*?\$\$/, /\\\$/,
  // A price can introduce a parenthetical formula or a Chinese rate. Leave
  // the next $ for that formula. Balanced products like $2 (x+1)$ stay math.
  /\$(?=\d[\d,.]*[ \t]*(?:[(（][^$()（）\n]*|\/[ \t]*[\u3400-\u9fff][^$\n{}]*)\$\S[^$\n]*\$)/,
  /\$(?!\d[\d,.]*[，。；：、！？\u3400-\u9fff])(?!\d[^$\n]*\s\$)(?:\\[^\n]|(?!\*\*)[^\\$`\n])+\$(?!\d)/,
  /\\\([\s\S]*?\\\)/, /\\\[[\s\S]*?\\\]/, /\*\*/, /\n/,
].map(pattern=>pattern.source).join('|') + ')')

// Protect fenced code, inline code and math before pairing emphasis markers.
// Only one level of emphasis is supported. Unmatched delimiters stay visible.
export function answerParts(text:string):Part[] {
  const parts:Part[]=[]
  let strong:Inline[]|undefined
  const literal=(value:string):Inline=>({kind:'text',text:value})
  function flush() {
    if (strong) parts.push(literal('**'),...strong)
    strong=undefined
  }
  text.split(tokens).forEach((part,i)=>{
    if (!part) return
    if (i%2===0) (strong??parts).push(literal(part))
    else if (part==='$' || part==='\\$') (strong??parts).push(literal('$'))
    else if (part==='**') {
      if (!strong) strong=[]
      else {
        if (strong.length) parts.push({kind:'bold',children:strong})
        else parts.push(literal('****'))
        strong=undefined
      }
    } else if (part==='\n' || part.startsWith('```')) {
      flush()
      parts.push(part==='\n'?literal(part):{kind:'block',text:part.slice(part.indexOf('\n')+1,-3).trimEnd()})
    } else if (part.startsWith('`')) (strong??parts).push({kind:'code',text:part.slice(1,-1)})
    else (strong??parts).push({kind:'math',text:part})
  })
  flush()
  return parts
}
