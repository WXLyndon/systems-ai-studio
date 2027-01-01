import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import { Bot, Bookmark, Check, ChevronDown, ChevronLeft, ChevronRight, Languages, Maximize, Minimize, NotebookPen, PanelLeft, Video } from 'lucide-react'
import { groups, lessons } from '../content/cs231n/lessons'
import { JournalRecovery, loadJournal, useJournal, type Language, type Snapshot, type Tab } from './journal'
import { activeKey, activeWorkshop, updateProgress, workshopFor, writeStudy } from './progress'
import { remember, returnLesson, visit } from './learningPath'
import { Reader, tabs, type LessonView } from './Reader'
import { chapterFor } from './chapters'
import { Sidebar } from './Sidebar'
import { coreLessons as core } from './review'
import DailyReview from './DailyReview'
import { Notes, download, revealMatch } from './Notes'
import NotebookLibrary from './NotebookLibrary'
import { LiveMaterial } from './liveMaterial'
import { ClearSelectionContext, ItemContext, MaterialContext, type StudyItem } from './StudyItem'
import { TutorDrafts } from './tutorDrafts'
import { deferred, PanelBoundary } from './PanelBoundary'
import './studio.css'

const Tutor = deferred(()=>import('./Tutor'))
const languages = {stack:'中英对照',split:'左右对照',zh:'中文', en:'English'}
const shortLabels = {
  lecture:['Video','视频'], concepts:['Ideas','概念'], visualizer:['Lab','实验'],
  assignment:['Task','作业'], quiz:['Quiz','自测'], review:['Review','复习'],
}
const narrow = '(max-width: 1119px)'
type Side = 'left' | 'right'

// A triple-click may end inside the next control, before any of its text.
// Clip a copy so checking the overlap never moves the user's selection.
function selectsText(range:Range, node:Element) {
  if (range.collapsed || !range.intersectsNode(node)) return false
  const overlap=range.cloneRange()
  if (!node.contains(range.startContainer)) overlap.setStart(node,0)
  if (!node.contains(range.endContainer)) overlap.setEnd(node,node.childNodes.length)
  return overlap.toString().trim().length>0
}

function readerRanges(root:Element,selection:Selection) {
  // Selection.toString() can include several disjoint ranges. Only accept
  // a reader selection if all of them belong to the reader.
  const ranges=Array.from({length:selection.rangeCount},(_,i)=>selection.getRangeAt(i))
  if (ranges.every(range=>root.contains(range.commonAncestorContainer))) return ranges
}

function App({start}: {start: Snapshot}) {
  const {study,save,status,retry,restore} = useJournal(start)
  const [library,setLibrary] = useState(false)
  const [review,setReview] = useState(false)
  const [preview,setPreview] = useState(false)
  // Return from Foundations to the same task, without storing an answer in the journal.
  const [fold,setFold]=useState<{lesson:number;section:number}>()
  const [lossCase,setLossCase]=useState(0)
  const [restored,setRestored] = useState(0)
  const {lesson:id, language, entries, tab} = study
  const index = lessons.findIndex(l=>l.id===id)
  const lesson = lessons[index]
  const entry = entries[id] ?? {}
  const chapter = activeKey(id,tab,entry)
  const title = activeWorkshop(id,tab,entry)?.title??lesson.title
  const progress = chapter ? entry.chapters?.[chapter]??{} : {}
  const en = language==='en'
  const bilingual = language==='stack'||language==='split'
  const [mobile,setMobile] = useState(()=>matchMedia(narrow).matches)
  const [drawer,setDrawer] = useState<Side>()
  const [panes,setPanes] = useState({left:true,right:true})
  const [tutoring,setTutoring] = useState(false)
  const [answering,setAnswering] = useState<number>()
  const [passage,setPassage] = useState<{text:string;examples:string[]}>()
  const liveExamples=useRef(new WeakMap<Range,string[]>())
  const [material] = useState(()=>new LiveMaterial())
  const [item,setItem] = useState<StudyItem>()
  const [drafts] = useState(()=>new TutorDrafts(import.meta.env.DEV?'dev':'study'))
  const scope = [study.course,id,tab,chapter,progress.section,item?.kind,item?.index].join('/')
  const [focus,setFocus] = useState(false)
  const [recovery,setRecovery] = useState(start.recoveredLesson!==undefined || !!start.originalEntries)
  const [menu,setMenu] = useState(false)
  const [widths,setWidths] = useState<Partial<Record<'left'|'notes'|'tutor',number>>>({})
  const dragStart = useRef({x:0,width:0})
  const rightPanel = tutoring?'tutor':'notes'
  const languagePicker = useRef<HTMLDivElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const overlay = mobile || focus
  const show = (side: Side) => overlay ? drawer===side : panes[side]
  const tutorVisible = show('right') && tutoring
  const generating = answering===id
  const videos = core.filter(l=>entries[l.id]?.watched).length

  useLayoutEffect(()=>{
    const media = matchMedia(narrow)
    const change = ()=>{setMobile(media.matches);setDrawer(undefined)}
    media.addEventListener('change',change)
    // The viewport can cross the breakpoint between first render and subscription.
    setMobile(media.matches)
    return ()=>media.removeEventListener('change',change)
  },[])
  useEffect(()=>{
    const escape = (event: KeyboardEvent)=>{
      if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return
      if (menu) setMenu(false)
      else if (drawer) setDrawer(undefined)
      else setFocus(false)
    }
    const outside = (e: PointerEvent)=>{
      if (!languagePicker.current?.contains(e.target as Node)) setMenu(false)
    }
    document.addEventListener('pointerdown',outside)
    document.addEventListener('keydown',escape)
    return ()=>{
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('keydown',escape)
    }
  },[drawer,menu])

  useEffect(()=>{
    document.title = `L${id} · ${lesson.title[0]} | Systems & AI Studio`
    document.documentElement.lang = en?'en':'zh-CN'
  },[id,en,lesson])
  useEffect(()=>{
    scroll.current?.scrollTo(0,0)
    document.querySelector('.tabs [aria-current]')?.scrollIntoView({block:'nearest',inline:'nearest'})
  }, [id,tab,chapter])
  useEffect(()=>{
    document.querySelector('.catalog [aria-current]')?.scrollIntoView({block:'nearest'})
  }, [id, drawer, panes.left,chapter,tab])

  const clearSelection=useCallback((example?:string)=>{
    setPassage(current=>example && !current?.examples.includes(example) ? current : undefined)
    // A live range can reattach a dismissed passage on the next DOM update.
    // Clear only reader selections, leaving the notes and prompt cursors alone.
    const selection=window.getSelection()
    const reader=scroll.current
    if (!reader || !selection?.rangeCount || selection.isCollapsed) return
    const ranges=readerRanges(reader,selection)
    if (!ranges) return
    if (!example) return selection.removeAllRanges()
    const node=[...reader.querySelectorAll<HTMLElement>('[data-example]')].find(el=>el.dataset.example===example)
    // A removed answer can leave the other end of its range in the question.
    // The recorded overlap still identifies that range after React removes the node.
    if (ranges.some(range=>liveExamples.current.get(range)?.includes(example) ?? (!!node && selectsText(range,node)))) {
      selection.removeAllRanges()
      return
    }
    if (!node) return
    // Replacing a text node can move its end offset to zero, expanding a
    // boundary-only selection into the new value. Keep that edge outside.
    for (const range of ranges) {
      if (!selectsText(range,node)) continue
      if (node.contains(range.startContainer)) range.setStartAfter(node)
      else if (node.contains(range.endContainer)) range.setEndBefore(node)
    }
  },[])
  useLayoutEffect(clearSelection,[scope,language,clearSelection])
  useLayoutEffect(()=>{
    if (!tutorVisible) clearSelection()
  },[tutorVisible,clearSelection])
  useEffect(()=>{
    function selectText(event:Event) {
      // Restoring a draft can bubble a textarea's own selectionchange.
      if (event.target!==document) return
      const selection = window.getSelection()
      const article = scroll.current?.querySelector('article')
      if (!article || !selection?.rangeCount || selection.isCollapsed) return
      const ranges=readerRanges(article,selection)
      if (!ranges) return
      const text = selection.toString().trim()
      if (!text) return
      const nodes=[...article.querySelectorAll<HTMLElement>('[data-example]')]
      const examples=ranges.flatMap(range=>{
        const ids=nodes.filter(node=>selectsText(range,node)).map(node=>node.dataset.example!)
        liveExamples.current.set(range,ids)
        return ids
      })
      setPassage({text,examples})
    }
    document.addEventListener('selectionchange',selectText)
    return ()=>document.removeEventListener('selectionchange',selectText)
  },[])

  function toggleRight(ai:boolean) {
    setTutoring(ai)
    changePanel('right',!show('right') || tutoring!==ai)
  }
  function changePanel(side:Side, open=!show(side)) {
    if (overlay) setDrawer(open?side:undefined)
    else setPanes({...panes,[side]:open})
  }
  function select(n:number, openWorkshop=false,step?:number) {
    const next=visit(study,n,{workshop:openWorkshop,step})
    if(next!==study) save(next)
    setDrawer(undefined)
  }
  const go:LessonView['go']=(t,changes)=>{
    const next=visit(study,id,{tab:t})
    if(changes) save({...next,entries:{...next.entries,[id]:{...next.entries[id],...changes}}})
    else if(next!==study) save(next)
    setDrawer(undefined)
  }
  function toggleFocus() {
    setFocus(!focus)
    setDrawer(undefined)
  }
  const patch: LessonView['patch'] = changes=>save({...study,entries:{...entries,[id]:{...entry,...changes}}})
  const patchProgress:LessonView['patchProgress'] = (changes,position)=>{
    if (!chapter) throw new Error('No active chapter')
    const next=position?remember(study,position):study
    // Moving to another card or question must not start a chapter or change a grade.
    save(Object.keys(changes).length?{...next,entries:{...entries,[id]:updateProgress(entry,chapter,changes)}}:next)
  }
  function openNote(n:number,start:number,end:number) {
    setLibrary(false)
    setPreview(false)
    setTutoring(false)
    if(n!==id) save(visit(study,n))
    changePanel('right',true)
    requestAnimationFrame(()=>{
      const editor=document.querySelector<HTMLTextAreaElement>('#notes')
      if (editor) revealMatch(editor,start,end)
    })
  }
  function capture(text:string) {
    setPreview(false)
    setTutoring(false)
    patch({note: (entry.note ? entry.note + '\n\n':'') + '> '+text.replaceAll('\n','\n> ')+'\n'})
    changePanel('right',true)
    requestAnimationFrame(()=>{
      const editor = document.getElementById('notes') as HTMLTextAreaElement
      editor?.focus()
      editor?.setSelectionRange(editor.value.length,editor.value.length)
      if (editor) editor.scrollTop = editor.scrollHeight
    })
  }

  function handle(side:Side) {
    if (overlay) return null
    const panel = side==='left' ? side : rightPanel
    return <div className={`resize ${side}`} aria-hidden="true"
      onPointerDown={e=>{
        if (!e.isPrimary || e.button!==0) return
        dragStart.current={x:e.clientX,width:e.currentTarget.parentElement!.getBoundingClientRect().width}
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onDoubleClick={()=>setWidths(prev=>({...prev,[panel]:undefined}))}
      onPointerMove={e=>{
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
        const {x,width} = dragStart.current
        const next = width + (side==='left' ? e.clientX-x : x-e.clientX)
        setWidths(prev=>({...prev,[panel]:next}))
      }}/>
  }

  const following=lessons[index+1]
  const guided=chapterFor(id)?.guided
  function openReading(recap:boolean,section?:number,expand=false,lessonId=id) {
    if(!chapterFor(lessonId)?.guided) return
    setFold(expand && section?{lesson:lessonId,section}:undefined)
    const next=remember(visit(study,lessonId,{tab:'concepts'}),{recap})
    const key=activeKey(lessonId,'concepts',next.entries[lessonId]??{})
    if(section!==undefined && key) {
      save({...next,entries:{...next.entries,[lessonId]:updateProgress(next.entries[lessonId]??{},key,{section:section-1})}})
    } else save(next)
    setDrawer(undefined)
    scroll.current?.scrollTo(0,0)
    if(expand) return
    requestAnimationFrame(()=>{
      const target=scroll.current?.querySelector<HTMLElement>('.path-top') ??
        document.querySelector<HTMLElement>('.tabs [aria-current]')
      target?.focus({preventScroll:true})
    })
  }
  const view:LessonView = {lesson,entry,language,tab,go,patch,capture,progress,patchProgress,
    position:study.learningPath?.lessons[id]??{},
    openReading:guided?openReading:undefined,
    revealDetail:fold?.lesson===id && fold.section===(progress.section??0)+1?()=>setFold(undefined):undefined,
    openFoundations:step=>select(2,true,step),
    openTiny:id===8?()=>select(11,true):undefined,
    lossCase:id===2?{index:lossCase,select:setLossCase}:undefined,
    nextLecture:following && {id:following.id,optional:!core.includes(following),open:()=>select(following.id)},
    workshop:workshopFor(id) && {open:step=>select(id,true,step),origin:returnLesson(study),back:()=>select(returnLesson(study))},
  }
  const outline = en?'Course outline':'课程目录'
  const notes = en?'Notebook':'笔记'
  const tutor = en?'AI tutor':'AI 助教'
  const favorite = entry.favorite?(en?'Remove bookmark':'取消收藏'):(en?'Bookmark':'收藏本讲')
  const mode = focus?(en?'Exit focus':'退出专注模式'):(en?'Focus mode':'专注模式')
  const currentGroup = groups.find(g=>g.ids.some(n=>n===id))!
  const right = widths[rightPanel]
  return <div className="studio" style={{
    '--left': widths.left===undefined ? undefined : widths.left+'px',
    '--right': right===undefined ? undefined : right+'px',
  } as CSSProperties}>
    <header className="topbar" inert={!!drawer}>
      {!show('left') && <button className="icon" aria-label={outline} title={outline} onClick={()=>changePanel('left')}><PanelLeft/></button>}
      <div className="logo"><img src="/studio.svg" alt=""/><strong>Systems &amp; AI <span>Studio</span></strong></div>
      <div className="crumb"><span>CS231n</span><ChevronRight size={14}/> Lecture {String(id).padStart(2,'0')}</div>
      <div className="top-actions">
        <div className="progress" title={en?'Core videos watched':'主线课程视频已看'}>
          <Video size={16}/><span>{en?'Videos':'视频进度'}</span>
          <div className="bar"><i style={{width:videos/core.length*100+'%'}}/></div>
          <b>{videos}<span> / {core.length}</span></b>
        </div>
        <div className="picker" ref={languagePicker}>
          <button className="secondary" aria-label={en?'Reading language':'阅读语言'} aria-expanded={menu} onClick={()=>setMenu(!menu)}>
            <Languages/><span>{languages[language]}</span><ChevronDown/>
          </button>
          {menu && <div className="menu">
            {(Object.keys(languages) as Language[]).map(key=>
              <button key={key} aria-pressed={language===key} onClick={()=>{save({...study,language:key});setMenu(false)}}>
                {languages[key]}{key===language && <Check size={15}/>}
              </button>)}
          </div>}
        </div>
        <button className="secondary notes-toggle" aria-label={notes} aria-pressed={show('right') && !tutoring} onClick={()=>toggleRight(false)}><NotebookPen/><span>{notes}</span></button>
        <button className="secondary notes-toggle tutor-toggle" aria-label={tutor} aria-pressed={tutorVisible}
          title={generating?(en?'Generating a reply':'助教正在生成回答'):tutor} onClick={()=>toggleRight(true)}>
          <Bot/><span>{tutor}</span>
          {generating && <i className="reply-indicator" role="status" aria-label={en?'Generating a reply':'正在生成回答'}/>}
        </button>
        <button className="icon focus" aria-label={mode} title={mode} aria-pressed={focus} onClick={toggleFocus}>{focus?<Minimize/>:<Maximize/>}</button>
      </div>
    </header>
    {recovery && <div className="warning" role="status">
      {start.recoveredLesson!==undefined && (en
        ? `L${start.recoveredLesson} is outside the catalog. Opened L${start.state.lesson} with all your records preserved.`
        : `目录中没有 L${start.recoveredLesson}，已打开 L${start.state.lesson}，原学习记录已保留。`)}
      {start.originalEntries && (start.conflictingKeys?.length
        ? en?' Conflicting old entries are preserved separately in the original export.':' 旧记录有重复编号，冲突条目已保留，可导出原始记录查看。'
        : en?' Restored legacy entry numbers.':' 已识别旧版讲次编号。')}
      <button onClick={()=>download('studio-original.json',JSON.stringify({...writeStudy(start.state),
        lesson:start.recoveredLesson??start.state.lesson,...(start.originalEntries && {entries:start.originalEntries})}))}>
        {en?'Export original':'导出原始记录'}
      </button>
      <button onClick={()=>setRecovery(false)}>{en?'Dismiss':'知道了'}</button>
    </div>}
    {(status==='conflict'||status==='failed'||status==='unverified') && <div className="warning" role="alert">
      {status==='unverified'?(en?'Restore unverified. Keep your backup and reload.':'无法确认恢复结果，请保留备份，刷新核对。'):
        status==='conflict'?(en?'The service restarted or the journal changed. Export your draft before reloading.':
          '服务已重启或记录已更新。请先导出本窗口的记录，再刷新页面。'):(en?'Save failed. Check the local service and available disk space.':'本地保存失败，请检查服务和可用空间。')}
      <button onClick={()=>download('studio-draft.json',JSON.stringify(writeStudy(study)))}>{en?'Export draft':'导出当前记录'}</button>
      {status==='failed' && <button onClick={retry}>{en?'Retry':'重试'}</button>}
    </div>}
    <div className="workspace">
      {drawer && <button aria-label={en?'Dismiss':'关闭侧栏'} className="shade" onClick={()=>setDrawer(undefined)}/>}
      {show('left') && <aside className={`outline panel ${overlay?'floating':''}`}>
        <Sidebar study={study} close={()=>changePanel('left',false)} select={select} review={()=>setReview(true)}/>
        {handle('left')}
      </aside>}
      <main inert={!!drawer}>
        <nav className="tabs" aria-label={en?'Lesson activities':'学习页签'}>
          {tabs.map(t=><button key={t.id} onClick={()=>{if(t.id!==tab || (tab==='assignment' && activeWorkshop(id,tab,entry))) go(t.id)}} aria-label={en?t.en:t.label} aria-current={tab===t.id?'page':undefined}>
            <t.icon size={16}/><span>{en?t.en:t.label}</span><span className="short">{shortLabels[t.id][en?0:1]}</span>
          </button>)}
        </nav>
        <div className="scroll" ref={scroll}>
          <article>
            <div className="row lecture-id">
              <div><span className="eyebrow">LECTURE {String(id).padStart(2,'0')}</span><i/>{currentGroup.name[en?0:1]}</div>
              <div className="lecture-controls">
                <button className="icon" aria-label={favorite} title={favorite} aria-pressed={!!entry.favorite} onClick={()=>patch({favorite:!entry.favorite})}><Bookmark fill={entry.favorite?'currentColor':'none'}/></button>
                <button className="icon" disabled={index===0} aria-label={en?'Previous lecture':'上一讲'} title={en?'Previous lecture':'上一讲'} onClick={()=>select(lessons[index-1].id)}><ChevronLeft/></button>
                <button className="icon" disabled={index===lessons.length-1} aria-label={en?'Next lecture':'下一讲'} title={en?'Next lecture':'下一讲'} onClick={()=>select(lessons[index+1].id)}><ChevronRight/></button>
              </div>
            </div>
            <h1>{title[language==='zh'?1:0]}</h1>
            {bilingual && <div className="subtitle">{title[1]}</div>}
            <PanelBoundary key={restored+'-'+id+'-'+tab} en={en}>
              <MaterialContext.Provider value={material}>
                <ClearSelectionContext.Provider value={clearSelection}>
                  <ItemContext.Provider value={setItem}><Reader {...view}/></ItemContext.Provider>
                </ClearSelectionContext.Provider>
              </MaterialContext.Provider>
            </PanelBoundary>
          </article>
        </div>
      </main>
      {show('right') && !tutoring && <aside className={`journal panel ${overlay?'floating':''}`}>
        {handle('right')}
        <Notes key={restored+'-'+id} view={view} status={status} close={()=>changePanel('right',false)}
          preview={preview} toggle={()=>setPreview(!preview)} library={()=>setLibrary(true)}/>
      </aside>}
      {(tutorVisible || generating) && <aside hidden={!tutorVisible}
        className={`journal panel tutoring ${overlay?'floating':''}`}>
        {handle('right')}
        <PanelBoundary key={id} en={en} openNotes={()=>setTutoring(false)}>
          <Tutor instance={start.instance} view={view} material={material} selected={passage?.text??''} drafts={drafts} scope={scope} item={item}
            reportPending={setAnswering} visible={tutorVisible} clear={clearSelection} close={()=>changePanel('right',false)}/>
        </PanelBoundary>
      </aside>}
    </div>
    {review && <DailyReview study={study} save={save} status={status} retry={retry}
      revisit={target=>{
        if(target.workshop) select(target.lesson,true,target.index)
        else if(target.section==='assignment') save(visit(study,target.lesson,{tab:'assignment'}))
        else openReading(false,target.section,!!target.detail,target.lesson)
      }}
      nextLecture={activeWorkshop(id,tab,entry)?undefined:view.nextLecture} close={()=>setReview(false)}/>}
    {library && <NotebookLibrary study={study} original={start} status={status} generating={generating}
      close={()=>setLibrary(false)} jump={openNote} restore={restore}
      restored={()=>{setLossCase(0);setRecovery(false);setPreview(false);setRestored(n=>n+1);scroll.current?.scrollTo(0,0)}}/>}
  </div>
}

const root = createRoot(document.getElementById('root')!)
async function start() {
  try {
    const snapshot = await loadJournal()
    root.render(<App start={snapshot}/>)
  } catch (error) {
    const recovery = error instanceof JournalRecovery ? error : undefined
    const original = recovery?.original
    root.render(<div className="startup" role="alert">
      {recovery?.message ?? '无法打开本地学习记录。请检查本地服务，确认数据库可读。'}
      {original && <button onClick={()=>download('studio-original.json',original)}>导出原始记录</button>}
      <button className="primary" onClick={start}>重试</button>
    </div>)
  }
}
void start()
