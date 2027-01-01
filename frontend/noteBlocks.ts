type Block =
  | {kind:'paragraph'|'quote'|'code'; text:string}
  | {kind:'heading'; level:1|2|3; text:string}
  | {kind:'list'; start?:number; items:string[]}

const heading=/^(#{1,3})[ \t]+(.+)$/
const item=/^(?:[-*]|\d{1,9}\.)[ \t]+(.*)$/
const quote=/^> ?/

// Parse only the blocks the notebook supports. Consume fences and display
// equations as units, including lines that look like list or quote markers.
export function noteBlocks(source:string):Block[] {
  const lines=source.replace(/\r\n?/g,'\n').split('\n')
  const blocks:Block[]=[]
  let i=0
  while (i<lines.length) {
    const line=lines[i++]
    if (!line.trim()) continue
    if (line.startsWith('```')) {
      const single=line.match(/^```(.*)```\s*$/)
      if(single) {
        blocks.push({kind:'code',text:single[1]})
        continue
      }
      const start=i
      while (i<lines.length && !/^```\s*$/.test(lines[i])) i++
      blocks.push({kind:'code',text:lines.slice(start,i).join('\n')})
      i++
      continue
    }
    const title=line.match(heading)
    if (title) {
      blocks.push({kind:'heading',level:title[1].length as 1|2|3,text:title[2]})
      continue
    }
    if (quote.test(line)) {
      const start=i-1
      while (i<lines.length && quote.test(lines[i])) i++
      blocks.push({kind:'quote',text:lines.slice(start,i).map(s=>s.replace(quote,'')).join('\n')})
      continue
    }
    const bullet=line.match(item)
    if (bullet) {
      const ordered=/^\d/.test(line)
      const items=[bullet[1]]
      while (i<lines.length && item.test(lines[i]) && /^\d/.test(lines[i])===ordered) {
        items.push(lines[i++].match(item)![1])
      }
      blocks.push(ordered?{kind:'list',start:parseInt(line,10),items}:{kind:'list',items})
      continue
    }
    const start=i-1
    const end=line.trimStart().startsWith('$$')?'$$':line.trimStart().startsWith('\\[')?'\\]':null
    if (end) {
      if(!line.trimStart().slice(2).includes(end)) {
        while (i<lines.length && !lines[i++].includes(end)) { /* display block */ }
      }
    } else {
      while (i<lines.length && lines[i].trim() && !heading.test(lines[i]) && !quote.test(lines[i])
        && !item.test(lines[i]) && !/^(?:```|\s*(?:\$\$|\\\[))/.test(lines[i])) i++
    }
    blocks.push({kind:'paragraph',text:lines.slice(start,i).join('\n')})
  }
  return blocks
}
