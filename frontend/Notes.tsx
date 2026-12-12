import { useRef } from 'react'
import { Check, CheckCheck, Code, Download, List, NotebookPen, PanelRightClose, Quote } from 'lucide-react'
import { completed, type SaveStatus } from './journal'
import { tabs, type LessonView } from './Reader'

export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], {type:'text/plain;charset=utf-8'}))
  const link = document.createElement('a')
  link.download = name
  link.href = url
  link.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),1000)
}

export function Notes({view,status,close}: {view:LessonView; status:SaveStatus; close:()=>void}) {
  const {lesson,entry,language,tab,go,patch} = view
  const en = language==='en'
  const done = completed(entry,lesson)
  const note = entry.note || ''
  const editor = useRef<HTMLTextAreaElement>(null)
  const closeTitle = en?'Close notebook':'收起学习面板'
  const noteTitle = en?'Lecture notes':'随堂笔记'
  const saveTitle = en?'Export notes':'导出笔记'
  function insert(mark:string) {
    const el = editor.current!
    const start = el.selectionStart, end = el.selectionEnd
    const selected = note.slice(start,end)
    const prefix = mark==='`' || !start || note[start-1]==='\n' ? mark : '\n'+mark
    const content = mark==='`'?selected+'`':selected.replaceAll('\n','\n'+mark)
    patch({note:note.slice(0,start)+prefix+content+note.slice(end)})
    el.focus()
    requestAnimationFrame(()=>el.setSelectionRange(start+prefix.length, start+prefix.length+selected.length))
  }
  return <>
    <section className="checklist">
      <div className="row">
        <h3>{en?'Lesson progress':'本讲进度'}<span>{done.filter(Boolean).length} / {done.length}</span></h3>
        <button className="icon" onClick={close} aria-label={closeTitle} title={closeTitle}><PanelRightClose/></button>
      </div>
      <div className="segments">{tabs.map((t,i)=><i key={t.id} className={done[i]?'filled':''}/>)}</div>
      {tabs.map((t,i)=><div key={t.id} className={`task ${done[i]?'done':''}`}>
        <button className="check" role={t.id==='quiz'?'button':'checkbox'} aria-checked={t.id==='quiz'?undefined:done[i]}
          aria-label={t.id==='quiz'?(en?'Open quiz':'打开自测'):(en?t.en:t.task)}
          title={t.id==='quiz'?(en?'Open quiz':'通过自测后自动完成'):undefined}
          onClick={()=>t.id==='quiz'?go(t.id):patch({[t.field]:!done[i]})}>
          {done[i] && <Check size={12} strokeWidth={3}/>}
        </button>
        <button className="task-name" onClick={()=>go(t.id)}>{en?t.en:t.task}
          {!done[i] && tab===t.id && <i>{en?'Current':'当前'}</i>}
        </button>
      </div>)}
    </section>
    <div className="notebook">
      <div className="row">
        <h3><NotebookPen size={17}/>{noteTitle}</h3>
        <button className="icon" disabled={!note} aria-label={saveTitle} title={saveTitle}
          onClick={()=>download(`CS231n-L${lesson.id}.md`, `# CS231n · L${lesson.id} ${lesson.title[0]}\n\n${note}\n`)}><Download/></button>
      </div>
      <div className="paper">
        <div className="tools">
          {([
            [List,en?'List':'插入列表','- '], [Quote,en?'Quote':'插入引用','> '], [Code,en?'Inline code':'行内代码','`'],
          ] as const).map(([Icon,label,mark])=><button className="icon" title={label} aria-label={label} key={mark} onClick={()=>insert(mark)}><Icon/></button>)}
          <span>Markdown</span>
        </div>
        <textarea id="notes" spellCheck={false} ref={editor} aria-label={noteTitle} value={note}
          placeholder={en?'Write down key ideas or questions…':'记下你的理解、疑问或灵感…'}
          onChange={e=>patch({note:e.target.value})}/>
      </div>
      <div className="note-meta">
        <span>{status==='saved' && <CheckCheck size={14}/>}
          {status==='saved'?(en?'Saved locally':'已保存到本地'):status==='saving'?(en?'Saving…':'保存中…'):(en?'Unsaved':'尚未保存')}</span>
        <span>{Array.from(note).length} {en?'chars':'字'}</span>
      </div>
    </div>
  </>
}
