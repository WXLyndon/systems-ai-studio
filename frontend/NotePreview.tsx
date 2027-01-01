import { AnswerContent } from './TutorAnswer'
import { noteBlocks } from './noteBlocks'

function blocks(text:string,depth=0) {
  return noteBlocks(text).map((block,i)=>{
    if (block.kind==='code') return <pre key={i}><code>{block.text}</code></pre>
    if (block.kind==='list') {
      const items=block.items.map((value,j)=><li key={j}><AnswerContent text={value}/></li>)
      return block.start===undefined ? <ul key={i}>{items}</ul> : <ol key={i} start={block.start}>{items}</ol>
    }
    if (block.kind==='quote') return <blockquote key={i}>
      {depth<8?blocks(block.text,depth+1):block.text}
    </blockquote>
    const content=<AnswerContent text={block.text}/>
    if (block.kind==='heading') {
      const Heading=(['h1','h2','h3'] as const)[block.level-1]
      return <Heading key={i}>{content}</Heading>
    }
    return <div key={i}>{content}</div>
  })
}

export default function NotePreview({text,en}:{text:string;en:boolean}) {
  return <div className="tutor-answer note-preview" tabIndex={0}>
    {text.trim()?blocks(text):<p>{en?'Write a note to see its preview.':'写下笔记后，在这里查看预览。'}</p>}
  </div>
}
