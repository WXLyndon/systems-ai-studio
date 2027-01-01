import { useRef } from 'react'
import { Check, CheckCheck, Code, Download, List, NotebookPen, PanelRightClose, Quote, Search, Eye, Pencil } from 'lucide-react'
import { completed, type SaveStatus } from './journal'
import { coreProgress } from './learningPath'
import { activeWorkshop } from './progress'
import { tabs, type LessonView } from './Reader'
import { formatSelection } from './noteLibrary'
import { deferred, PanelBoundary } from './PanelBoundary'

export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], {type:'text/plain;charset=utf-8'}))
  const link = document.createElement('a')
  link.download = name
  link.href = url
  link.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),1000)
}

const NotePreview=deferred(()=>import('./NotePreview'))

export function revealMatch(editor:HTMLTextAreaElement,start:number,end:number) {
  editor.focus()
  editor.setSelectionRange(start,end)
  editor.scrollIntoView({block:'nearest'})
  if (!start || editor.scrollHeight<=editor.clientHeight) {
    editor.scrollTop=0
    return
  }
  // Measure the prefix with the same wrapping, type and padding as the editor.
  const probe=editor.cloneNode(false) as HTMLTextAreaElement
  probe.removeAttribute('id')
  probe.setAttribute('aria-hidden','true')
  const style=getComputedStyle(editor)
  Object.assign(probe.style,{position:'fixed',visibility:'hidden',height:'0',minHeight:'0',
    width:editor.clientWidth+'px',overflow:'hidden',border:'none'})
  probe.value=editor.value.slice(0,end)
  editor.after(probe)
  const bottom=probe.scrollHeight-parseFloat(style.paddingBottom)
  probe.remove()
  editor.scrollTop=bottom-editor.clientHeight/2
}

export function Notes({view,status,close,preview,toggle,library}: {
  view:LessonView; status:SaveStatus; close:()=>void; preview:boolean; toggle:()=>void; library:()=>void
}) {
  const {lesson,entry,language,tab,go,patch} = view
  const en = language==='en'
  const done = completed(entry,lesson)
  const core=coreProgress(entry)
  const opened=activeWorkshop(lesson.id,tab,entry)
  const note = entry.note || ''
  const editor = useRef<HTMLTextAreaElement>(null)
  const closeTitle = en?'Close notebook':'收起学习面板'
  const noteTitle = en?'Lecture notes':'随堂笔记'
  const saveTitle = en?'Export notes':'导出笔记'
  function insert(mark:string) {
    const el = editor.current!
    const {note,start,end}=formatSelection(el.value,el.selectionStart,el.selectionEnd,mark)
    patch({note})
    el.focus()
    requestAnimationFrame(()=>el.setSelectionRange(start,end))
  }
  function task(id:LessonView['tab']) {
    const i=tabs.findIndex(t=>t.id===id)
    const t=tabs[i]
    const label=!en?t.task:id==='visualizer'?'Test an example':id==='review'?'Explain from memory':t.en
    const reading=view.openReading && (id==='concepts' || id==='review')
    const current=reading ? tab==='concepts' && !!view.position.recap===(id==='review') : tab===id
    return <div key={t.id} className={`task ${done[i]?'done':''}`}>
        <button className="check" role={t.id==='quiz'?'button':'checkbox'} aria-checked={t.id==='quiz'?undefined:done[i]}
          aria-label={t.id==='quiz'?(en?'Open quiz':'打开自测'):label}
          title={t.id==='quiz'?(en?'Open quiz':'通过自测后自动完成'):undefined}
          onClick={()=>t.id==='quiz'?go(t.id):patch({[t.field]:!done[i]})}>
          {done[i] && <Check size={12} strokeWidth={3}/>}
        </button>
        <button className="task-name" onClick={()=>reading?view.openReading?.(id==='review'):go(id)}>{label}
          {!done[i] && current && !opened && <i>{en?'Current':'当前'}</i>}
        </button>
      </div>
  }
  return <>
    <section className="checklist">
      <div className="row">
        <h3>{opened && 'L'+lesson.id+' · '}{en?'Core self-check':'核心掌握'}<span>{core.done} / 3</span></h3>
        <button className="icon" onClick={close} aria-label={closeTitle} title={closeTitle}><PanelRightClose/></button>
      </div>
      <div className="segments">{[entry.read,entry.lab,entry.reviewed].map((value,i)=><i key={i} className={value?'filled':''}/>)}</div>
      {task('concepts')}{task('visualizer')}{task('review')}
      <div className="task-label">{en?'Video':'视频观看'}</div>
      {task('lecture')}
      <div className="task-label">{en?'Optional · In depth & code':'选学 · 深入与编程'}</div>
      {task('quiz')}{task('assignment')}
    </section>
    <div className="notebook">
      <div className="row">
        <h3><NotebookPen size={17}/>{noteTitle}</h3>
        <div className="note-actions">
          <button className="icon" title={en?'All notes & backups':'全部笔记与备份'} aria-label={en?'All notes & backups':'全部笔记与备份'}
            onClick={library}><Search/></button>
          <button className="icon" disabled={!note.trim()} aria-label={saveTitle} title={saveTitle}
            onClick={()=>download(`CS231n-L${lesson.id}.md`, `# CS231n · L${lesson.id} ${lesson.title[0]}\n\n${note}\n`)}><Download/></button>
        </div>
      </div>
      <div className="paper">
        <div className="tools">
          {!preview && ([
            [List,en?'List':'插入列表','- '], [Quote,en?'Quote':'插入引用','> '], [Code,en?'Inline code':'行内代码','`'],
          ] as const).map(([Icon,label,mark])=><button className="icon" title={label} aria-label={label} key={mark} onClick={()=>insert(mark)}><Icon/></button>)}
          {preview && <span className="preview-label">Markdown</span>}
          <button className="note-mode" aria-pressed={preview} onClick={toggle}>
            {preview?<Pencil/>:<Eye/>}{preview?(en?'Edit':'编辑'):(en?'Preview':'预览')}
          </button>
        </div>
        {preview ? <PanelBoundary en={en}><NotePreview text={note} en={en}/></PanelBoundary> :
        <textarea id="notes" spellCheck={false} ref={editor} aria-label={noteTitle} value={note}
          placeholder={en?'Write down key ideas or questions…':'记下你的理解、疑问或灵感…'}
          onChange={e=>patch({note:e.target.value})}/>}
      </div>
      <div className="note-meta">
        <span>{status==='saved' && <CheckCheck size={14}/>}
          {status==='saved'?(en?'Saved locally':'已保存到本地'):status==='saving'?(en?'Saving…':'保存中…'):(en?'Unsaved':'尚未保存')}</span>
        <span>{Array.from(note).length} {en?'chars':'字'}</span>
      </div>
    </div>
  </>
}
