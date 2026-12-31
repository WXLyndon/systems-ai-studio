import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowUp, Bot, ChevronDown, FilePlus2, Lightbulb, PanelRightClose, Plus, SlidersHorizontal, Square, X } from 'lucide-react'
import type { LiveMaterial } from './liveMaterial'
import type { StudyItem } from './StudyItem'
import type { Draft, TutorDrafts } from './tutorDrafts'
import type { LessonView } from './Reader'
import { instanceHeader } from './journal'
import { chapterFor } from './chapters'
import { activeKey, activeWorkshop, type WorkshopKey } from './progress'
import type { ChapterSection } from '../content/cs231n/chapter'
import * as foundations from '../content/cs231n/l2/workshop'
import * as torch from '../content/cs231n/l6/workshop'
import { basics } from '../content/cs231n/l6/firstRun'
import * as capstone from '../content/cs231n/l11/workshop'
import { quickPrompts, stagePrompts, type Prompt } from './tutorPrompts'
import { badge, check, composeContext, conceptOnly, defaults, historySizes, initialChoice, labels, legacyProvider, limits, modes, post, providerName,
  references, stream, tutorProtocol, uuid, validChoice, withoutPrivate,
  type Choice, type History, type HistorySize, type Mode, type Provider } from './tutorChat'
import { TutorPicker } from './TutorPicker'
import { TutorAnswer } from './TutorAnswer'
import './tutor.css'

const errors:Record<string,string[]> = {
  missing:['Tutor unavailable. Check installation, then reload.','未找到助教服务，请检查安装后重新载入。'],
  selection:['Choose an available provider, model and effort before sending.','请先选择可用的供应商、模型和思考强度。'],
  login:['Sign in to the provider, then retry.','请先登录对应的助教服务，再重试。'],
  subscription:['Cannot verify the required subscription. Check your account and refresh the models.','无法确认所需订阅。请核对登录账号并刷新模型列表。'],
  proxy:['Use a local HTTP or SOCKS5 proxy without authentication.','请检查本机 HTTP 或 SOCKS5 代理设置，仅支持无需认证的回环代理。'],
  upgrade:['Refresh models to verify the CLI.','请刷新模型列表，重新验证 CLI。'],
  blocked:['Read-only checks failed. Check the CLI version and isolation settings.','只读隔离检查未通过。请核对 CLI 版本和隔离设置。'],
  busy:['Another answer is in progress. Please retry shortly.','另一个回答正在生成，稍后再试。'],
  stale:['This chat changed in another window. Reload it before sending.','会话已经更新，请重新载入再提问。'],
  instance:['The service restarted. Copy your drafts and code, then export unsaved notes before refreshing.',
    '本机服务已重启。请先复制提问和代码草稿、导出未保存的笔记，再刷新页面。'],
  cancelled:['Stopped. This turn was not saved.','已停止。本轮未存档。'],
  unconfirmed:['No saved reply found for this request. Your draft is still here.','暂未查到本轮记录，已保留草稿。'],
  timeout:['Timed out. Try a shorter question.','等待超时，请稍后重试或缩短问题。'],
  limit:['Usage limit reached. Try again later.','当前额度或速率受限，请稍后再试。'],
  storage:['Cannot read or save chat history. Check local storage.','对话记录读写失败，请检查本机存储。'],
  network:['Connection lost. Check the local service and reload the chat.','连接中断，请检查本地服务后重新载入会话。'],
  restart:['Tutor versions differ. Copy your drafts, restart the local studio and refresh the page.',
    '助教版本不兼容。请先复制草稿，再重启本地学习平台并刷新页面。'],
  changed:['The preview changed. Review it before sending again.','预览内容已变化，请核对后再发送。'],
  length:['Too long. Shorten the context or ask for a shorter answer.','内容过长，请精简上下文或要求简短回答。'],
  provider:['Tutor did not finish. Check login, connection and CLI version.','助教未完成回答，请检查登录、网络和 CLI 版本。'],
}

// Keep full lesson texts out of the initial bundle. Each registered main
// chapter has a sections.ts under its manifest key.
const sections = import.meta.glob<ChapterSection[]>('../content/cs231n/l*/sections.ts',
  {eager:true,import:'sections'})
const practices={foundations,torch,capstone} satisfies Record<WorkshopKey,typeof torch>
const noUpdates = () => () => {}

type Props = {
  instance:string
  material:LiveMaterial
  view:LessonView; selected:string; clear:()=>void; close:()=>void
  scope:string; item?:StudyItem; drafts:TutorDrafts
  reportPending:(id?:number)=>void; visible:boolean
}
type Pending = {request:string; controller:AbortController}

export default function Tutor({instance,view,selected,clear,close,scope,item,drafts,reportPending,visible,material}:Props) {
  const headers = useMemo(()=>({[instanceHeader]:instance}),[instance])
  const {lesson,entry,capture,language} = view
  const en = language==='en'
  const t = (zh:string,english:string)=>en?english:zh
  const id = lesson.id
  const [history,setHistory] = useState<History & {session:string}>()
  const [target,setTarget] = useState(()=>({id:drafts.selected(id)}))
  const [editor,setEditor] = useState<Draft>({question:'',code:''})
  const {question:draft,code} = editor
  const [enabled,setEnabled] = useState(defaults)
  const [choice,setChoice] = useState<Choice|null>(null)
  const [picker,setPicker] = useState<boolean|string>(false)
  const [storageError,setStorageError]=useState(false)
  const [phase,setPhase]=useState('')
  const [elapsed,setElapsed]=useState(0)
  const start=useRef(0)
  const [shareHistory,setShareHistory] = useState(false)
  const incompatible = useCallback((reason:'instance'|'restart')=>{
    setPicker(false)
    setPanel(null)
    setError(reason)
  },[])
  const updateProvider = useCallback((row:Provider)=>{
    const saved=drafts.choice()
    if (saved?.model && saved.provider===row.id) drafts.recordCheck(instance,saved,validChoice(row,saved))
    setHistory(h=>{
      if (!h) return h
      const providers=h.providers.map(p=>p.id===row.id?row:p)
      return {...h,providers,available:providers.some(p=>p.available)}
    })
  },[drafts,instance])
  const [manualMode,setManualMode] = useState<Mode>('explain')
  const [promptMode,setPromptMode] = useState<Mode>()
  const mode=promptMode??manualMode
  const [level,setLevel] = useState(1)
  const [reply,setReply] = useState(drafts.reply || (en?'en':'zh'))
  const replyLanguage = mode==='interview'?'en':reply
  const [error,setError] = useState('')
  const [pending,setPending] = useState(false)
  const [stopping,setStopping] = useState(false)
  const [partial,setPartial] = useState('')
  const [historySize,setHistorySize] = useState<HistorySize>(6)
  const [panel,setPanel] = useState<'preview'|'quick'|null>(null)
  const [undo,setUndo]=useState<{question:string;promptMode?:Mode;level:number;needs?:Prompt['needs']}>()
  const preview=panel==='preview'
  const quick=panel==='quick'
  const feed = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const active = useRef<Pending|null>(null)
  const follow = useRef(true)
  const turns = history?.turns??[]
  const key = activeKey(id,view.tab,entry)
  const practice = activeWorkshop(id,view.tab,entry)
  const content = practice && practices[practice.key]
  const index = view.progress.section??0
  const basicTorch=practice?.key==='torch' && !view.position.torchExtended && index<basics.length
  const section = basicTorch ? basics[index] : content ? content.steps[index] : key ? sections[`../content/cs231n/${key}/sections.ts`][index] : undefined
  const questions = content ? content.checks : chapterFor(id)?.questions??[]
  const answers = view.progress.answers??(content?{}:undefined)
  const topic = (view.tab==='lecture' ? lesson.topic : item?.label??section?.label??lesson.topic)[en?0:1]
  const current=practice && section ? {...lesson,lead:practice.title,task:item?.label??section.heading}
    : id===6 && item?.kind==='assignment' ? {...lesson,lead:item.label,
      task:['Train, validate and compare one change','训练、验证并比较一个改动'] as typeof lesson.task} : lesson
  const providers=history?.providers??[]
  const provider=providers.find(p=>p.id===choice?.provider)
  const foreign = choice && turns.some(turn=>(turn.provider??legacyProvider)!==choice.provider)
  const choiceLabel=choice?badge(choice,providers):t('选择模型','Select model')
  const destination=choice?providerName(choice.provider,providers):''
  // The one-turn grant must never rewrite the ordinary history preference.
  const included = shareHistory ? {...enabled,history:true} : enabled
  // Folded foundation blocks are supplied by More only while expanded.
  const reading=section && practice?.key==='foundations' && foundations.steps[index].foldMath
    ? {...section,blocks:[]} : section
  const sources = references(current,entry,reading,questions,answers,selected,code,turns,item?.text,view.tab,
    choice?.provider??null,shareHistory,historySize)
  const subscribe=visible && !pending ? material.subscribe : noUpdates
  const snapshot = useSyncExternalStore(subscribe,material.read)
  const card = useSyncExternalStore(quick ? subscribe : noUpdates,material.cardState)
  const bridgeTopic = useSyncExternalStore(quick ? subscribe : noUpdates,material.bridgeTopic)
  const math = useSyncExternalStore(quick ? subscribe : noUpdates,material.hasFormula)
  const hasCode = material.hasCode()
  const codeIncluded=(enabled.concept && hasCode) || (enabled.code && !!code.trim())
  const qIndex=item?.kind==='quiz'?item.index:index
  const answer=questions.length ? answers?.[qIndex] : entry.answer
  const prompts = quick ? quickPrompts({tab:item?.kind==='notice'?'notice':view.tab,lesson:id,workshop:!!practice,
    foundationStep:practice?.key==='foundations'?index:undefined,
    bridgeTopic:practice?.key==='capstone'?bridgeTopic:undefined,
    math,recap:item?.kind==='recap',
    code:hasCode || codeIncluded,
    correct:answer===undefined?undefined:answer===(questions[qIndex]?.correct??lesson.quiz.correct),
    revealed:item?.kind==='card'?item.revealed:card,
    notebook:(practice?.key==='capstone' || practice?.key==='torch') && hasCode
      ? material.has('trace')?'trace':material.has('exercise')?'exercise':'reference' : undefined},en) : []
  const missingMaterial=editor.needs==='code' ? !codeIncluded : editor.needs==='concept' && !enabled.concept
  const {context,parts} = composeContext(sources,included,snapshot)
  const attached=parts.filter(p=>p.included)
  const excess=context.length-limits.context
  const largest=excess>0 ? [...attached].sort((a,b)=>b.size-a.size)[0] : undefined
  const questionSize=draft.trim().length
  const over = excess>0 || questionSize>limits.question
  const historyCount=included.history ? sources.historyIds.length : 0
  const expired = error==='instance' || error==='restart'
  const checked=choice?.model && provider?.available && !provider.models
    ? drafts.checkedChoice(instance,choice) : validChoice(provider,choice)
  const restoring=checked===undefined && !expired
  useEffect(()=>{
    if (!restoring || !choice || picker) return
    const controller=new AbortController()
    const query=new URLSearchParams({provider:choice.provider})
    fetch('/api/tutor/providers?'+query,{headers,signal:controller.signal}).then(check).then(r=>r.json()).then(rows=>{
      const row=rows.find((p:Provider)=>p.id===choice.provider)
      if (!Array.isArray(row?.models) || typeof row.available!=='boolean') throw new Error('restart')
      if (!controller.signal.aborted) updateProvider(row)
    }).catch(e=>{
      if (controller.signal.aborted) return
      if (e.message==='instance'||e.message==='restart') incompatible(e.message)
      else if (provider) updateProvider({...provider,models:[],error:'network'})
    })
    return ()=>controller.abort()
  },[restoring,choice,provider,picker,headers,updateProvider,incompatible])
  useEffect(()=>{
    if (!pending) return
    const timer=setInterval(()=>setElapsed(Math.floor((performance.now()-start.current)/1000)),1000)
    return ()=>clearInterval(timer)
  },[pending])
  const alternative=providers.find(p=>p.available && p.id!==choice?.provider)
  const needsChoice = checked===false
  const issue = error || (history && needsChoice ? (history.available?'selection':'missing') : '')
  const canSend = history && !restoring && !needsChoice && !expired && !['selection','missing','stale'].includes(issue)
    && !pending && !over && draft.trim() && (!enabled.code || code.trim())
  const newChat = t('新建对话','New chat')
  const closeTitle = t('收起助教','Hide tutor')
  const saveTitle = t('存到笔记','Save to notes')
  const languageTitle = t('回答语言','Reply language')
  const modeTitle = t('教学模式','Teaching mode')

  function edit(changes:Partial<Draft>) {
    if (!history) return
    if (error==='unconfirmed') setError('')
    const next={...editor,...changes}
    drafts.save(id,history.session,next)
    setEditor(next)
  }

  function insertPrompt(question:string,next?:Mode,needs?:Prompt['needs']) {
    const append=!draft.trimEnd().endsWith(question)
    if (append || (next && (next!==mode || (next==='hint' && level!==1)))) {
      setUndo({question:draft,promptMode,level,needs:editor.needs})
    }
    if (append) edit({question:draft ? draft+'\n'+question : question,needs})
    else if (needs && needs!==editor.needs) edit({needs})
    if (next) setPromptMode(next)
    if (next==='hint') setLevel(1)
    setPanel(null)
    input.current?.focus()
  }

  useLayoutEffect(()=>{
    if (history) drafts.rememberSettings(id,history.session,{enabled,historySize,mode:manualMode,promptMode,level,reply})
  },[drafts,id,history,enabled,historySize,manualMode,promptMode,level,reply])

  // Consent belongs to one question and one source, even inside a single lecture.
  useLayoutEffect(()=>{
    setEnabled(withoutPrivate)
    setShareHistory(false)
  },[scope,sources.notes,sources.quiz,target])

  useEffect(()=>{
    const controller = new AbortController()
    const query = new URLSearchParams({lesson:String(id),session:target.id})
    setHistory(undefined)
    setError('')
    follow.current = true
    fetch('/api/tutor?'+query,{headers,signal:controller.signal}).then(check)
      .then(r=>r.json()).then((data:History)=>{
        if (!controller.signal.aborted) {
          if (data.protocol!==tutorProtocol || !Array.isArray(data.providers)) throw new Error('restart')
          const session=data.session??uuid()
          setEditor(drafts.reconcile(id,session,data.turns))
          const saved=drafts.settingsFor(id,session)
          setEnabled({...defaults,...saved?.enabled})
          setHistorySize(saved?.historySize??6)
          setPromptMode(saved?.promptMode)
          setManualMode(saved?.mode??(Object.hasOwn(modes,drafts.mode)?drafts.mode as Mode:'explain'))
          setReply(saved?.reply??(drafts.reply || (en?'en':'zh')))
          setLevel(saved?.level??1)
          setShareHistory(false)
          setUndo(undefined)
          setChoice(drafts.needsChoice?null:initialChoice(data.providers,drafts.choice()))
          setHistory({...data,session})
        }
      }).catch(e=>{
        if (controller.signal.aborted) return
        // A rejected history load must still let the learner copy their local draft.
        if (['instance','restart'].includes(e.message) && target.id) setEditor(drafts.select(id,target.id))
        setError(Object.hasOwn(errors,e.message)?e.message:'network')
      })
    return ()=>controller.abort()
  },[id,target,drafts,headers])

  // A hidden panel unmounts as soon as the stream ends. Acknowledge a
  // failure only once the matching conversation can actually display it.
  useLayoutEffect(()=>{
    if (visible && !pending && !expired && history?.available) {
      const unread=drafts.takeError(id,history.session)
      if (unread) setError(unread)
    }
  },[visible,pending,expired,history,drafts,id])

  useLayoutEffect(()=>{
    if (!pending) return
    reportPending(id)
    return ()=>reportPending(undefined)
  },[id,pending,reportPending])

  useEffect(()=>{
    function dispose() {
      const job = active.current
      if (!job) return
      active.current = null
      void post('cancel',{request:job.request},headers).catch(()=>job.controller.abort())
      job.controller.abort()
    }
    window.addEventListener('pagehide',dispose)
    return ()=>{window.removeEventListener('pagehide',dispose);dispose()}
  },[headers])

  useEffect(()=>{
    const node = feed.current
    if (visible && node && follow.current) node.scrollTop = node.scrollHeight
  },[history,pending,partial,preview,visible])

  function switchChat(session:string) {
    setHistory(undefined)
    // After a restart only drafts in this page are available. Do not try to
    // resolve their session IDs against a different tutor database.
    if (expired) setEditor(drafts.select(id,session))
    else {
      setTarget({id:session})
      setEditor({question:'',code:''})
    }
    setUndo(undefined)
    setEnabled(defaults)
    setHistorySize(6)
    setShareHistory(false)
    setPanel(null)
    setLevel(1)
    clear()
  }

  function saveResult(saved:boolean) {
    setStorageError(!saved)
  }

  function applyChoice(next:Choice,remember:boolean,changed:boolean) {
    if (next.provider!==choice?.provider) {
      setUndo(undefined)
      setEnabled(withoutPrivate)
      setShareHistory(false)
      clear()
    }
    drafts.rememberChoice(next,instance)
    if (remember || changed) {
      void drafts.persist({choice:next,consent:changed?remember:undefined,initialMode:manualMode,initialReply:reply}).then(saveResult)
    }
    setChoice(next)
    setPicker(false)
    if (['selection','missing','login','subscription','blocked','limit','proxy','upgrade','timeout','provider','network'].includes(error)) setError('')
  }

  async function stop() {
    const job = active.current
    if (!job || stopping) return
    setStopping(true)
    try {
      const result = await (await post('cancel',{request:job.request},headers)).json()
      if (result.cancelled===true) return
    } catch (e) {
      if (active.current!==job) return
      if (e instanceof Error && (e.message==='instance' || e.message==='restart')) {
        incompatible(e.message)
        job.controller.abort()
        return
      }
    }
    // The server may have committed the answer before receiving Stop.
    if (active.current===job) job.controller.abort('reconcile')
  }

  async function ask() {
    if (!canSend || !history || !choice || active.current) return
    const current = composeContext(sources,included,material.read())
    if (preview && context!==current.context) {
      setError('changed')
      return
    }
    if (current.context.length>limits.context) {
      setPanel('preview')
      return
    }
    const job = {request:uuid(),controller:new AbortController()}
    active.current = job
    const session = history.session
    drafts.takeError(id,session)
    drafts.save(id,session,{...editor,submitted:{request:job.request,sentCode:enabled.code}})
    const question = draft.trim()
    const data = {protocol:tutorProtocol,progress:true,lesson:id,session,request:job.request,mode,language:replyLanguage,
      level,question,...choice,previous:turns.at(-1)?.request??null,
      context:current.base,history:included.history?sources.historyIds:[],shareHistory:shareHistory && historyCount>0}
    // Snapshot before dispatch. Retry, cancellation and network errors all
    // require fresh opt-ins, while the editor keeps unsent text in memory.
    setEnabled(withoutPrivate)
    setShareHistory(false)
    clear()
    follow.current = true
    setPanel(null)
    start.current=performance.now()
    let first:number|undefined
    setElapsed(0)
    setPhase('connecting')
    setUndo(undefined)
    setPending(true)
    setError('')
    let answer = ''
    try {
      const response = await post('ask',data,headers,job.controller.signal)
      setPhase('checking')
      const confirmed = await stream(response,delta=>{
        first??=performance.now()-start.current
        answer += delta
        setPartial(answer)
      },()=>setPhase('ready'))
      if (active.current!==job) return
      if (first!==undefined) drafts.times.set(job.request,{first,total:performance.now()-start.current})
      const title = history.sessions.find(s=>s.session===session)?.title??question.slice(0,56)
      setHistory({...history,session,
        sessions:[{session,title,count:turns.length+1},...history.sessions.filter(s=>s.session!==session)],
        turns:[...turns,{request:job.request,question,mode,answer,...(confirmed??choice)}]})
      edit({question:'',code:enabled.code?'':code,needs:undefined})
    } catch (e) {
      if (active.current!==job) return
      const reason = e instanceof Error && Object.hasOwn(errors,e.message) ? e.message : 'network'
      const {aborted,reason:abortReason}=job.controller.signal
      if (aborted ? abortReason==='reconcile' : reason==='network') {
        setHistory(undefined)
        setTarget({id:session})
        return
      }
      drafts.save(id,session,editor)
      if (aborted) return
      if (reason==='selection') drafts.recordCheck(instance,choice,false)
      if (provider && ['login','missing','subscription','upgrade','blocked'].includes(reason)) {
        updateProvider({...provider,error:reason,models:[],status:undefined})
      }
      if (reason!=='cancelled' && reason!=='stale') drafts.rememberError(id,session,reason)
      setError(reason)
    } finally {
      active.current = null
      setPartial('')
      setPending(false)
      setStopping(false)
    }
  }

  const sessions = expired ? [] : history?.sessions??[]
  const unsent = drafts.sessions(id).filter(s=>expired || (s!==history?.session && !sessions.some(h=>h.session===s)))
  const selectedChat = expired ? drafts.selected(id) : history?.session??''
  const showNewChat = expired ? !unsent.includes(selectedChat) : !turns.length
  const sessionTitle = t('本讲对话','Lecture chats')
  const hintTitle = t('提示等级','Hint level')
  const quickTitle=t('快捷提问','Quick prompts')
  return <div className="tutor">
    <div className="tutor-head">
      <div className="row">
        <h3><Bot size={19}/>{t('AI 助教','AI tutor')}</h3>
        <button className="tutor-choice" aria-haspopup="dialog" aria-label={t('选择助教模型','Choose tutor model')}
          title={choiceLabel} disabled={pending || expired || !history} onClick={()=>setPicker(true)}>
          <span>{choiceLabel}</span><ChevronDown size={13}/>
        </button>
        {picker && history && <TutorPicker en={en} current={choice} preferred={typeof picker==='string'?picker:undefined} headers={headers} apply={applyChoice}
          providers={providers} drafts={drafts} update={updateProvider}
          close={()=>setPicker(false)} incompatible={incompatible}/>}
        <button className="icon" onClick={close} aria-label={closeTitle} title={closeTitle}><PanelRightClose/></button>
      </div>
      <div className="tutor-row">
        <select aria-label={sessionTitle} value={selectedChat} disabled={pending || (expired ? !unsent.length : !history)}
          onChange={e=>switchChat(e.target.value)}>
          {showNewChat && <option value={selectedChat}>L{id} · {newChat}</option>}
          {unsent.map((s,i)=><option key={s} value={s}>L{id} · {t('未发送草稿','Draft')} {i+1}</option>)}
          {sessions.map(s=><option key={s.session} value={s.session}>L{id} · {s.title} ({s.count})</option>)}
        </select>
        <button className="icon" aria-label={newChat} title={newChat} disabled={!history || (!turns.length && !draft && !code) || pending || expired}
          onClick={()=>switchChat(uuid())}><Plus/></button>
      </div>
      <div className="tutor-row">
        <select aria-label={modeTitle} disabled={pending || !history} value={mode} onChange={e=>{
          setUndo(undefined)
          setPromptMode(undefined)
          setManualMode(e.target.value as Mode)
          void drafts.persist({mode:e.target.value}).then(saveResult)
        }}>
          {Object.entries(modes).map(([key,m])=><option key={key} value={key}>{en?m[0]:m[1]+' · '+m[0]}</option>)}
        </select>
        <select aria-label={languageTitle} disabled={pending || !history || mode==='interview'} value={replyLanguage}
          onChange={e=>{
            setReply(e.target.value)
            void drafts.persist({reply:e.target.value}).then(saveResult)
          }}>
          <option value="zh">中文</option><option value="both">{t('中英对照','Bilingual')}</option><option value="en">English</option>
        </select>
      </div>
      {mode==='hint' && <select aria-label={hintTitle} value={level} disabled={pending || !history} onChange={e=>{setUndo(undefined);setLevel(+e.target.value)}}>
        <option value={1}>1 · {t('指个方向','Direction')}</option>
        <option value={2}>2 · {t('关键关系','Key relationship')}</option>
        <option value={3}>3 · {t('示例起步','Partial example')}</option>
      </select>}
    </div>
    <div className="tutor-feed" ref={feed} role="log" aria-label={sessionTitle}
      onScroll={e=>{const n=e.currentTarget; follow.current=n.scrollHeight-n.scrollTop-n.clientHeight<56}}>
      {!history && !error && <p role="status">{t('读取对话…','Loading…')}</p>}
      {history && !turns.length && !pending && !expired && <div className="tutor-intro">
        <div className="eyebrow">CS231n / L{String(id).padStart(2,'0')}</div>
        <h3>{topic}</h3>
        <p>{t('选中正文就可以引用。试试从这个问题开始。','Select a passage to refer to it, or start with this question.')}</p>
        <button onClick={()=>insertPrompt(modes[mode][en?2:3])}>
          <Lightbulb size={16}/>{modes[mode][en?2:3]}</button>
      </div>}
      {turns.map(turn=><div className="exchange" key={turn.request}>
        <p className="tutor-question">{turn.question}</p>
        <div className="tutor-meta"><span>{badge(turn,providers)} · {modes[turn.mode][en?0:1]}</span>
          <button disabled={pending} onClick={()=>capture(turn.answer)}><FilePlus2 size={14}/>{saveTitle}</button>
        </div>
        <TutorAnswer text={turn.answer}/>
        {drafts.times.has(turn.request) && <div className="tutor-timing">
          {t('首字','First text')} {(drafts.times.get(turn.request)!.first/1000).toFixed(1)}s · {t('总耗时','Total')} {(drafts.times.get(turn.request)!.total/1000).toFixed(1)}s
        </div>}
      </div>)}
      {pending && <div className="exchange">
        <p className="tutor-question">{draft}</p>
        <div className="tutor-meta" role="status">{choiceLabel} · {stopping?t('正在停止','Stopping'):partial?t('正在回答…','Responding…')
          :phase==='ready'?t('会话已验证，等待回答','Session verified, waiting')
          :phase==='checking'?t('正在验证会话','Checking session'):t('正在连接','Connecting')} · {elapsed}s</div>
        <div className="tutor-answer">{partial}</div>
      </div>}
    </div>
    <div className="tutor-bottom">
      {restoring && <p role="status">{t('正在核对保存的模型…','Checking saved model…')}</p>}
      {storageError && <p role="alert">{t('浏览器偏好保存失败，请检查本地存储。','Could not save preferences. Check browser storage.')}</p>}
      {issue && <div className="tutor-error" role="alert">{errors[issue][en?0:1]}
        {history && alternative && ['limit','timeout','login','subscription','blocked','upgrade','provider','proxy','network'].includes(issue) &&
          <button onClick={()=>setPicker(alternative.id)}>{t('切换至 ','Switch to ')}{alternative.name}</button>}
        {history && ['length','changed'].includes(issue) && <button onClick={()=>setPanel('preview')}>{t('检查上下文','Review context')}</button>}
        {!expired && history && ['timeout','provider','selection','missing','login','subscription','blocked','limit','proxy','upgrade'].includes(issue) &&
          <button onClick={()=>setPicker(true)}>{t('选择模型','Select model')}</button>}
        {!expired && (!history || ['stale','missing','network','unconfirmed'].includes(issue)) &&
          <button onClick={()=>setTarget({id:history?.session??target.id})}>{t('重新载入','Reload')}</button>}
      </div>}
      <div className="tutor-tools">
        <button aria-expanded={preview} disabled={pending || !history || expired}
          onClick={()=>setPanel(preview?null:'preview')}>
          <SlidersHorizontal size={15}/>{t('上下文预览','Preview context')} · {attached.length}<ChevronDown size={13}/>
        </button>
        <button aria-expanded={quick} disabled={pending || !history || expired}
          onClick={()=>setPanel(quick?null:'quick')}>
          <Lightbulb size={15}/>{quickTitle}<ChevronDown size={13}/>
        </button>
      </div>
      {quick && <div className="tutor-preview quick-prompts" role="group" aria-label={quickTitle}>
        <p>{t('选择后切换教学模式，问题会追加到草稿。','Select to switch modes and append to your draft.')}</p>
        <details>
          <summary>{t('阶段考核','Stage assessments')}</summary>
          {stagePrompts(en).map(p=><button key={p.label} onClick={()=>insertPrompt(p.question,p.mode)}>
            <strong>{p.label}<small>{modes[p.mode][en?0:1]}</small></strong>
            <span>{p.question}</span>
          </button>)}
        </details>
        {prompts.map(p=><button key={p.label} onClick={()=>insertPrompt(p.question,p.mode,p.needs)}>
          <strong>{p.label}<small>{modes[p.mode][en?0:1]}</small></strong>
          <span>{p.question}</span>
        </button>)}
      </div>}
      {preview && <div className="tutor-preview">
        <div className="context-title"><span title={topic}>L{id} · {topic}</span>
          <strong>{context.length} / {limits.context}</strong>
        </div>
        <div className="context-actions">
          <button onClick={()=>{setShareHistory(false);setEnabled(conceptOnly)}}>{t('仅发送当前概念','Concept only')}</button>
          <button onClick={()=>{setShareHistory(false);setEnabled({...enabled,history:false})}}>{t('排除历史','Exclude history')}</button>
          <button onClick={()=>{setShareHistory(false);setEnabled(defaults);setHistorySize(6)}}>{t('恢复默认','Defaults')}</button>
        </div>
        <div className="sources">
          {parts.map(({key:k,size})=>{
            const available=size>0 || k==='code' || (k==='history' && sources.historyClipped)
            const name=labels[k][en?0:1]
            return <label key={k}>
              <input type="checkbox" aria-label={name} disabled={!available} checked={included[k] && available}
                onChange={e=>{
                  if (k==='history') setShareHistory(false)
                  setEnabled({...enabled,[k]:e.target.checked})
                }}/>{name}<span>{size}</span>
            </label>
          })}
          {!!turns.length && <div className="history-window">
            <select aria-label={t('最近对话轮数','Recent chat turns')} value={historySize} onChange={e=>{
              setShareHistory(false)
              setHistorySize(Number(e.target.value) as HistorySize)
            }}>
              {historySizes.map(n=><option key={n} value={n}>{en?n+(n===1?' turn':' turns'):'最近 '+n+' 轮'}</option>)}
            </select>
            <small>{en?historyCount+' included':'已附 '+historyCount+' 轮'}</small>
          </div>}
        </div>
        {foreign && <label className="share-history">
          <input type="checkbox" checked={shareHistory} onChange={e=>setShareHistory(e.target.checked)}/>
          {t('仅本轮允许将其他供应商的最近问答发送给 ','Include other providers’ recent turns this time for ')}
          {destination}
        </label>}
        {enabled.code && <textarea value={code} onChange={e=>edit({code:e.target.value})} aria-label={t('粘贴作业代码','Paste code')}
          placeholder={t('只粘贴必要片段，请移除密钥。','Paste a snippet without secrets.')}/>}
        <p>{t('计数含标题和分隔符。当前概念包含页面上的实验、示例和题目。','Counts include headings and separators. Concept includes live examples, experiments and questions.')}</p>
        <pre tabIndex={0}>{context || t('无附加内容','No attachments')}{'\n\n'}{draft.trim()}</pre>
        <p>{t('笔记、代码、答题记录只附加一次，重试时需重新勾选。最近对话可能包含私人资料，默认仅限当前供应商。','Notes, code and quiz opt-ins reset after sending. Recent chat may quote private content. Only this provider’s turns are included by default.')}</p>
      </div>}
      {!preview && !pending && history && <div className="tutor-chips">
        <span>{context.length} / {limits.context}</span>
        {attached.map(({key:k})=>
          <button key={k} data-private={['notes','quiz','code'].includes(k) || (k==='history' && shareHistory)}
            title={t('移除','Remove')+' · '+labels[k][en?0:1]} onClick={()=>{
            if (k==='history') setShareHistory(false)
            if (k==='selection') clear()
            else setEnabled({...enabled,[k]:false})
          }}>
            {k==='history' && shareHistory?t('含其他供应商问答','Cross-provider history'):labels[k][en?0:1]}
            {k==='history' && ' · '+historyCount}<X size={12}/></button>)}</div>}
      {(undo || missingMaterial) && history && !pending && !expired && <div className="prompt-actions">
        {undo && <button onClick={()=>{
          edit({question:undo.question,needs:undo.needs})
          setPromptMode(undo.promptMode)
          setLevel(undo.level)
          setUndo(undefined)
          input.current?.focus()
        }}>{t('撤销插入','Undo insertion')}</button>}
        {missingMaterial && <span role="status">
          {editor.needs==='code'?t('未附加代码','Code excluded'):t('未附加当前概念','Concept excluded')}
          {!preview && <button onClick={()=>setPanel('preview')}>{t('检查上下文','Review context')}</button>}
        </span>}
      </div>}
      {!pending && included.history && sources.historyClipped && <p role="status">
        {historyCount===0 ? t('最新一轮超过 '+limits.history+' 字符，未附加历史。','Latest turn exceeds '+limits.history+' characters. History excluded.')
          :en?'History exceeds '+limits.history+' characters. Included '+historyCount+' complete '+(historyCount===1?'turn.':'turns.')
          :'历史超过 '+limits.history+' 字符，仅附最近 '+historyCount+' 轮完整问答。'}
      </p>}
      {expired && code && <details key={selectedChat} className="tutor-preview">
        <summary>{t('查看代码草稿','View code draft')}</summary>
        <textarea readOnly value={code} aria-label={t('代码草稿','Code draft')}/>
      </details>}
      {!expired && !pending && history && code && !enabled.code && <div className="saved-snippet">
        {t('代码草稿未附加','Code draft excluded')}
        <button onClick={()=>{setPanel('preview');setEnabled({...enabled,code:true})}}>{t('附加代码','Attach code')}</button>
        <button onClick={()=>edit({code:''})}>{t('清除草稿代码','Clear code')}</button>
      </div>}
      {!preview && enabled.code && !code.trim() && <p>{t('请展开预览粘贴代码，或取消勾选作业代码。','Open the preview to paste code or deselect it.')}</p>}
      {largest && <p role="alert">
        {en?'Context is '+excess+' characters over the limit. Largest source: ':'上下文超出 '+excess+' 字符。占用最多的是'}
        {labels[largest.key][en?0:1]} ({largest.size})
        {!preview && <button onClick={()=>setPanel('preview')}>{t('检查上下文','Review context')}</button>}
      </p>}
      {questionSize>limits.question && <p role="alert">
        {t('请缩短问题，已超出 ','Shorten your question by ')}{questionSize-limits.question}{t(' 字符。',' characters.')}
      </p>}
      <div className="tutor-editor">
        <textarea ref={input} value={draft} onChange={e=>{
          setUndo(undefined)
          edit({question:e.target.value,needs:e.target.value.trim()?editor.needs:undefined})
        }} readOnly={pending || !history || expired}
          aria-label={t('向助教提问','Ask the tutor')} placeholder={t('输入问题，⌘ / Ctrl + Enter 发送','Ask a question · ⌘ / Ctrl + Enter')}
          onKeyDown={e=>{if ((e.ctrlKey || e.metaKey) && e.key==='Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault()
            void ask()
          }}}/>
        <div className="row">
          <small>{pending?t('收起后继续生成，点「停止」可中止','Hiding keeps the reply running. Select Stop to cancel.')
            :destination?t('只读 · 发送至 ','Read-only · Send to ')+destination:t('请先选择助教模型','Select a tutor model')}{!pending && <span> · {questionSize}/{limits.question}</span>}</small>
          {pending ? <button className="secondary" disabled={stopping} onClick={stop}>
            <Square size={13}/>{t('停止','Stop')}</button> :
            <button className="primary" disabled={!canSend} onClick={ask}>{t('发送','Send')}<ArrowUp/></button>}
        </div>
      </div>
    </div>
  </div>
}
