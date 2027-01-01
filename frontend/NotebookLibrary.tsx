import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, CheckCheck, Download, FileJson, FileText, Search, Upload, X } from 'lucide-react'
import { lessons } from '../content/cs231n/lessons'
import { completed, type Study, type SaveStatus, type RestoreResult, type Snapshot } from './journal'
import { lectureChanges, readStudy, workshopChanges, writeStudy } from './progress'
import { positionChanges } from './learningPath'
import { notesFor, notebookMarkdown, noteChanges, searchNotes } from './noteLibrary'
import { download } from './Notes'
import './notebookLibrary.css'

type Props = {
  study:Study
  status:SaveStatus
  original:Snapshot
  generating:boolean
  close:()=>void
  jump:(id:number,start:number,end:number)=>void
  restore:(candidate:Study)=>Promise<RestoreResult>
  restored:()=>void
}
type Candidate = {
  name:string
  base:Study
  state:Study
  normalized:boolean
  recoveredTorchCursor:boolean
  recoveredLesson?:number
}
type Translate=(zh:string,en:string)=>string
const maxJournalBytes=2*1024*1024

function summary(study:Study) {
  const notes=notesFor(study,lessons)
  const tasks=lessons.reduce((n,l)=>n+completed(study.entries[l.id]??{},l).filter(Boolean).length,0)
  return [notes.length,notes.reduce((n,item)=>n+Array.from(item.text).length,0),tasks,'L'+study.lesson]
}

function Comparison({study,candidate,t}:{study:Study;candidate:Candidate;t:Translate}) {
  const current=summary(study), incoming=summary(candidate.state)
  const changes=noteChanges(study,candidate.state)
  const lectures=lectureChanges(study,candidate.state)
  const positions=positionChanges(study,candidate.state)
  const origin=study.learningPath?.returnTo
  const workshops=workshopChanges(study,candidate.state)
  const labels={
    watched:t('视频','Video'),read:t('阅读','Reading'),lab:t('实验','Lab'),
    practice:t('作业','Assignment'),reviewed:t('复习','Review'),favorite:t('收藏','Bookmark'),
  }
  const answerLoss=(items:number[])=>t('将改写或清除作答','Answers changed or lost')+' · '+items.join(', ')
  const position=([from,to]:number[])=>t('小节','Section')+' '+from+' → '+to
  return <section className="import-review">
    <strong><FileJson size={16}/>{candidate.name}</strong>
    <table>
      <thead><tr><th>{t('学习记录','Study records')}</th><th>{t('本窗口','Here')}</th><th>{t('导入后','After')}</th></tr></thead>
      <tbody>
        {[t('有笔记的讲次','Lectures with notes'),t('笔记总字数','Characters'),t('讲次已完成任务','Completed lecture tasks'),t('上次位置','Last lecture')].map((label,i)=>
          <tr key={label}><th>{label}</th><td>{current[i]}</td><td>{incoming[i]}</td></tr>)}
        {workshops.map(({key,lesson,title,size,before,after,removed,answers,section,open})=>
          <tr key={key}>
            <th>L{lesson} · {t(title[1],title[0])}
              {key==='capstone' && <div>{t('记录编号 1–3 为共用，4–6 为工程选学，7–8 为基础训练与生成。','Record IDs 1–3 are shared, 4–6 are optional engineering, 7–8 are basic training and generation.')}</div>}
              {!!removed.length && <div className="loss">{t('将清除完成标记','Completion marks lost')} · {removed.join(', ')}</div>}
              {!!answers.length && <div className="loss">{answerLoss(answers)}</div>}
              {open!==undefined && <div>{open?t('主讲作业 → 专项','Assignment → Workshop')
                :t('专项 → 主讲作业','Workshop → Assignment')}</div>}
              {section && <div>{position(section)}</div>}
            </th>
            <td>{before}/{size}</td><td className={removed.length?'loss':undefined}>{after}/{size}</td>
          </tr>)}
      </tbody>
    </table>
    {origin!==undefined && origin!==candidate.state.learningPath?.returnTo &&
      <p className="loss">{t('专项返回位置将更改或清除','Workshop return point changes or clears')} · L{origin}</p>}
    {!!(lectures.length || positions.length) && <div className="lecture-changes">
      <strong>{t('逐讲进度变化','Lecture progress changes')}</strong>
      {positions.map(({id,sections,forgotten,moved})=><p key={'path-'+id}><b>L{id}</b>
        {!!sections.length && <span className="loss">{t('将清除已读小节','Section marks lost')} · {sections.join(', ')}</span>}
        {!!forgotten.length && <span className="loss">{t('将清除再练标记','Revisit marks lost')} · {forgotten.join(', ')}</span>}
        {moved && <span>{t('续读位置将更改或清除','Resume position changes or clears')}</span>}
      </p>)}
      {lectures.map(({id,flags,answer,quizMode,answers,removed,section})=>
        <p key={id}><b>L{id}</b>
          {!!flags.length && <span className="loss">{t('将清除标记','Marks lost')} · {flags.map(f=>labels[f]).join(', ')}</span>}
          {answer && <span className="loss">{t('单题答案将改写或清除','Single answer changed or lost')}</span>}
          {quizMode && <span className="loss">{quizMode==='chapter'
            ?t('自测将改为整章计分','Grading switches to the chapter quiz')
            :t('自测将改为单题计分','Grading switches to the single question')}</span>}
          {!!answers.length && <span className="loss">{answerLoss(answers)}</span>}
          {!!removed.length && <span className="loss">{t('将清除已掌握卡片','Mastered cards lost')} · {removed.join(', ')}</span>}
          {section && <span>{position(section)}</span>}
        </p>)}
    </div>}
    <p>{t('笔记变化','Note changes')} · {t('新增','Added')} {changes.added.length} · {t('修改','Changed')} {changes.changed.length} · {t('移除','Removed')} {changes.removed.length}</p>
    {!!changes.changed.length && <p>{t('将改写','Changed')} · {changes.changed.join(', ')}</p>}
    {!!changes.removed.length && <p className="loss">{t('将移除','Removed')} · {changes.removed.join(', ')}</p>}
    {candidate.normalized && <p>{t('已将旧讲次编号转成标准编号。','Legacy lecture numbers were normalized.')}</p>}
    {candidate.recoveredTorchCursor && <p>{t('PyTorch 两个书签都指向选学步骤。保留当前步，基础路线从第 1 步打开，已完成记录不变。',
      'Both PyTorch bookmarks point to optional steps. The current step stays open. The basic route will open at step 1 with completed steps preserved.')}</p>}
    {candidate.recoveredLesson!==undefined && <p>{t('原位置已下架，保留历史记录并转到','Archived lecture retained. Opening')} L{candidate.state.lesson}</p>}
  </section>
}

export default function NotebookLibrary({study,status,original,generating,close,jump,restore,restored}:Props) {
  const dialog=useRef<HTMLDialogElement>(null)
  const file=useRef<HTMLInputElement>(null)
  const [backupTab,setBackupTab]=useState(false)
  const [query,setQuery]=useState('')
  const [candidate,setCandidate]=useState<Candidate>()
  const [backedUp,setBackedUp]=useState(false)
  const [confirmed,setConfirmed]=useState(false)
  const [checking,setChecking]=useState(false)
  const [applying,setApplying]=useState(false)
  const [error,setError]=useState('')
  const [success,setSuccess]=useState(false)
  const en=study.language==='en'
  const t:Translate=(zh,english)=>en?english:zh
  const notes=notesFor(study,lessons)
  const results=searchNotes(notes,query)
  const conflicts=original.conflictingKeys??[]
  const busy=applying||checking
  const disabled=conflicts.length>0 || status!=='saved' || generating
  useEffect(()=>{
    const el=dialog.current!
    el.showModal()
    el.querySelector<HTMLInputElement>('input[type=search]')?.focus()
    return ()=>el.close()
  },[])

  function backup() {
    const data=writeStudy(study)
    for(const key of conflicts) data.entries[key]=original.originalEntries![key]
    download('studio-backup.json',JSON.stringify(data))
    if(candidate && study===candidate.base) setBackedUp(true)
  }

  async function inspect(input:File) {
    setSuccess(false)
    setConfirmed(false)
    setCandidate(undefined)
    setBackedUp(false)
    setError('')
    const tooLarge=t('文件过大，学习记录上限为 2 MiB。','The journal size limit is 2 MiB.')
    if (input.size>maxJournalBytes) return setError(tooLarge)
    setChecking(true)
    try {
      // The local server checks the raw bytes before any JSON keys can collapse.
      const response=await fetch('/api/journal/preview',{method:'POST',headers:{'Content-Type':'application/json'},body:input})
      if (response.status===404) return setError(t('请重启新版本机服务以使用导入。','Restart the updated local server to enable import.'))
      if (response.status===413) return setError(tooLarge)
      const data=await response.json()
      if (!response.ok && data==='number') return setError(t(
        '备份中的数字超出浏览器安全范围。请保留原件并核对大整数编号。未写入。',
        'A number is outside the safe range. Keep the original and check large IDs. No changes made.'))
      if (!response.ok) return setError(data==='duplicate'
        ?t('文件有重复字段或讲次编号冲突，请核对原件。未写入。','Duplicate fields or conflicting lecture numbers. No changes made.')
        :t('文件无效，请选择 CS231n 学习记录 JSON。','Invalid file. Choose a CS231n study JSON file.'))
      // Check the exact UTF-8 state that restore will submit. Normalizing a
      // backup (notably exponent notation) can change its byte length.
      const state=readStudy(data.state)
      if (new Blob([JSON.stringify(writeStudy(state))]).size>maxJournalBytes) return setError(tooLarge)
      setCandidate({name:input.name,base:study,state,
        recoveredTorchCursor:state.learningPath?.lessons[6]?.torchOther!==data.state.learningPath?.lessons[6]?.torchOther,
        normalized:data.normalized,recoveredLesson:data.recoveredLesson})
    } catch {
      setError(t('无法校验文件，请检查本机服务。未写入。','Could not validate the file. Check the local service. No changes made.'))
    } finally {
      setChecking(false)
    }
  }

  async function apply() {
    if(!candidate || busy || disabled || study!==candidate.base || !confirmed || !backedUp) return
    setApplying(true)
    const result=await restore(candidate.state)
    setApplying(false)
    if (result==='restored') {
      setCandidate(undefined)
      setSuccess(true)
      restored()
    } else {
      setConfirmed(false)
      setError({
        busy:t('请等待本窗口保存完成。','Wait for pending saves.'),
        conflict:t('服务已重启或记录已更新。已停止导入，请刷新后重新核对。','The service restarted or the journal changed. Import stopped. Reload and compare again.'),
        invalid:t('服务端拒绝了该记录。未覆盖原数据。','The server rejected the record. No changes made.'),
        unverified:t('未能确认写入结果。请保留备份，刷新后核对，勿重复提交。','Could not verify the write. Keep your backup and reload before retrying.'),
      }[result])
    }
  }

  return <dialog className="note-library" ref={dialog} aria-labelledby="library-title"
    onCancel={e=>{e.preventDefault();if(!applying)close()}}>
    <div className="library-header">
      <div className="row"><h2 id="library-title">{t('笔记与学习记录','Notes & study records')}</h2>
        <button className="icon" disabled={applying} aria-label={t('关闭','Close')} onClick={close}><X/></button>
      </div>
      <nav>
        <button aria-pressed={!backupTab} disabled={busy} onClick={()=>setBackupTab(false)}><Search/>{t('全部笔记','All notes')}</button>
        <button aria-pressed={backupTab} disabled={busy} onClick={()=>setBackupTab(true)}><FileJson/>{t('备份与恢复','Backup & restore')}</button>
      </nav>
    </div>
    {!backupTab ? <div className="library-body">
      <label className="note-query"><Search/><input type="search" maxLength={200}
        aria-label={t('搜索全部笔记','Search all notes')} placeholder={t('搜索笔记正文、讲次或标题','Search notes, lectures or titles')}
        value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <div className="row note-total">
        <span>{results.length} / {notes.length} {t('讲','lectures')}</span>
        <button disabled={!notes.length} onClick={()=>download('CS231n-notes.md',notebookMarkdown(notes))}>
          <Download/>{t('导出全部 Markdown','Export all Markdown')}</button>
      </div>
      <div className="note-results">
        {results.map(n=><button key={n.id} disabled={!n.lesson}
          onClick={()=>n.lesson && jump(n.lesson.id,n.start,n.end)}>
          <span><b>L{n.id}</b>{n.lesson?.title[en?0:1]??t('历史笔记 · 仅导出','Archived · export only')}{n.lesson&&<ArrowUpRight/>}</span>
          <span>{n.before}<mark>{n.hit}</mark>{n.after}</span>
        </button>)}
        {!results.length && <p>{notes.length?t('没有匹配的笔记。','No matching notes.'):t('写下第一条笔记后，即可在这里检索。','Your notes will appear here.')}</p>}
      </div>
    </div> : <div className="library-body restore-body">
      <p>{t('JSON 包含所有讲次的笔记、进度、收藏和阅读位置。助教对话单独保存，不受恢复影响。',
        'JSON includes your notes, progress, bookmarks and reading position across lectures. Tutor chats stay separate.')}</p>
      <div className="library-actions">
        {!candidate && <button className="secondary" disabled={busy} onClick={backup}><Download/>{t('下载当前备份','Download backup')}</button>}
        <button className="secondary" disabled={busy||disabled} onClick={()=>file.current?.click()}><Upload/>{t('选择 JSON','Choose JSON')}</button>
        <input hidden ref={file} type="file" accept=".json,application/json"
          onChange={e=>{const input=e.target.files?.[0];e.target.value='';if(input)void inspect(input)}}/>
      </div>
      {success && <p role="status" className="import-success"><CheckCheck/>{t('已恢复，并已回读核对。','Restored and verified.')}</p>}
      {error && <p role="alert" className="loss">{error}</p>}
      {disabled && !error && <p className="loss">{conflicts.length
        ?t('当前有冲突旧编号，已禁止覆盖。请先导出备份核对。','Resolve conflicting legacy IDs before restoring. Export a backup first.')
        :generating?t('助教正在回答，请稍后恢复。','Wait for the tutor to finish.')
        :t('请先处理未保存的记录，再导入。','Save or resolve pending changes before importing.')}</p>}
      {checking && <p role="status">{t('正在本机校验…','Validating locally…')}</p>}
      {!candidate && !busy && !success && <p className="file-hint"><FileText/>{t('可选备份、冲突草稿或原始记录，选择文件后先预览。','Preview a backup, conflict draft or original export before restoring.')}</p>}
      {candidate && <>
        <Comparison study={study} candidate={candidate} t={t}/>
        {candidate.base!==study && <p className="loss">{t('本窗口已有改动，请重新选择文件。','The current record changed. Choose the file again.')}</p>}
        <label className="import-confirm">
          <input type="checkbox" checked={confirmed} disabled={!backedUp||busy||disabled}
            onChange={e=>setConfirmed(e.target.checked)}/>
          {t('我已下载并确认备份，允许用所选文件替换全部学习记录。','I verified my downloaded backup and agree to replace all study records.')}
        </label>
        <div className="library-actions">
          <button className="secondary" disabled={busy} onClick={()=>{setCandidate(undefined);setError('')}}>{t('取消导入','Cancel import')}</button>
          {!backedUp?<button className="primary" disabled={disabled} onClick={backup}><Download/>{t('先下载当前备份','Back up first')}</button>
            :<button className="primary" disabled={!confirmed||busy||disabled||study!==candidate.base} onClick={apply}>
              {applying?t('正在核对…','Verifying…'):t('确认替换并恢复','Replace & restore')}</button>}
        </div>
      </>}
    </div>}
  </dialog>
}
