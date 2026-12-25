import { useEffect, useRef, useState } from 'react'
import { RefreshCw, X } from 'lucide-react'
import { check, chooseModel, validChoice, type Choice, type Provider } from './tutorChat'
import { TutorQuota } from './TutorQuota'
import type { TutorDrafts } from './tutorDrafts'

type Props = {
  en:boolean; headers:Record<string,string>; current:Choice|null
  providers:Provider[]; drafts:TutorDrafts
  preferred?:string; apply:(value:Choice,remember:boolean,changed:boolean)=>void; close:()=>void
  update:(provider:Provider)=>void; incompatible:(reason:'instance'|'restart')=>void
}

// Each provider can be used as soon as its own catalog is ready.
export function TutorPicker({en,headers,current,providers,drafts,preferred,apply,close,update,incompatible}:Props) {
  const dialog=useRef<HTMLDialogElement>(null)
  const [initial]=useState(providers)
  const [pending,setPending]=useState(()=>initial.map(p=>p.id))
  const [stored,setStored]=useState(()=>drafts.remembering())
  const [remember,setRemember]=useState(stored)
  useEffect(()=>{
    function sync(event:StorageEvent) {
      if (event.key!==null && event.key!==drafts.key) return
      const next=drafts.remembering()
      if (next!==stored) {
        setStored(next)
        setRemember(next)
      }
    }
    window.addEventListener('storage',sync)
    return ()=>window.removeEventListener('storage',sync)
  },[drafts,stored])
  // Selection belongs to the user, never to a late catalog response.
  const [selected,setSelected]=useState(preferred??current?.provider)
  const [manual,setManual]=useState(preferred?null:current)
  const [revision,setRevision]=useState(0)
  const t=(zh:string,english:string)=>en?english:zh
  useEffect(()=>{
    const node=dialog.current!
    node.showModal()
    return ()=>node.close()
  },[])
  useEffect(()=>{
    const controller=new AbortController()
    const {signal}=controller
    for (const entry of initial) {
      const query=new URLSearchParams()
      if (initial.length>1) query.set('provider',entry.id)
      if (revision) query.set('refresh','1')
      fetch('/api/tutor/providers'+(query.size?'?'+query:''),{headers,signal})
        .then(check).then(r=>r.json()).then((rows:Provider[])=>{
          if (signal.aborted) return
          const row=rows.find(p=>p.id===entry.id)
          if (!row || !Array.isArray(row.models) || typeof row.available!=='boolean') throw new Error('restart')
          update(row)
        }).catch(e=>{
          if (signal.aborted) return
          if (e.message==='instance' || e.message==='restart') {
            controller.abort()
            incompatible(e.message)
          } else update({...entry,models:[],error:'network'})
        }).finally(()=>{if (!signal.aborted) setPending(ids=>ids.filter(id=>id!==entry.id))})
    }
    return ()=>controller.abort()
  },[headers,initial,revision,update,incompatible])

  const provider=providers.find(p=>p.id===selected)
  const loading=provider ? pending.includes(provider.id) : pending.length>0
  const first=provider?.models?.[0]
  const saved=provider && drafts.choice(provider.id)
  // An invalid default has no model row to repair. Offer the current server
  // default after explicit provider selection, still requiring Apply.
  const choice=manual ?? (saved?.model ? saved : provider?.defaultChoice) ??
    (provider && first ? chooseModel(provider.id,first) : null)
  const model=provider?.models?.find(m=>m.id===choice?.model)
  const builtin=choice?.model===null ? provider?.defaultChoice : null
  const confirmFixed=model && !model.efforts.length && choice?.effort!=null
  const valid=validChoice(provider,choice)
  const refresh=t('刷新模型列表','Refresh models')
  const title=t('助教模型','Tutor model')
  function problem(p:Provider) {
    if (p.error==='proxy') return t('请使用无需认证的本机 HTTP 或 SOCKS5 代理，检查 HTTPS_PROXY 和系统代理。','Use a local HTTP or SOCKS5 proxy without authentication. Check HTTPS_PROXY and system settings.')
    if (p.error==='busy') return p.models?.length
      ? t('另一进程正在复验，暂用上次验证的模型列表。','Verification in progress. Using the last verified model list.')
      : t('另一进程正在复验，请稍后刷新。','Verification in progress. Refresh shortly.')
    if (p.error==='upgrade') return t('CLI 升级复验未通过，请检查签名、版本和系统编译器。','CLI verification failed. Check signature, version and system compiler.')
    if (p.error==='login') return t('请登录后刷新模型列表。','Sign in and refresh the list.')
    if (p.error==='subscription') return t('无法确认订阅，请核对账号并刷新。','Check your subscription and refresh.')
    if (p.error==='blocked') return t('只读隔离检查未通过，请核对 CLI 版本和隔离设置。','Check the CLI version and isolation settings.')
    if (p.error==='limit') return t('额度或速率受限，请稍后刷新。','Usage limit reached. Refresh later.')
    return t('无法读取模型列表。请检查 CLI 和网络后刷新。','No models found. Check the CLI and connection, then refresh.')
  }
  return <dialog ref={dialog} className="tutor-picker" aria-label={title} onCancel={e=>{e.preventDefault();close()}}>
    <div className="row">
      <h3>{title}</h3>
      <button className="icon" onClick={close} aria-label={t('关闭','Close')}><X/></button>
    </div>
    <label>{t('供应商','Provider')}
      <select value={selected??''} onChange={e=>{
        setSelected(e.target.value)
        setManual(null)
      }}>
        {!selected && <option disabled value="">{t('请选择供应商','Select a provider')}</option>}
        {providers.map(p=><option key={p.id} value={p.id}
          disabled={pending.includes(p.id) || !p.available || (!p.defaultChoice && !p.models?.length)}>
          {p.name}{pending.includes(p.id)?'…':''}</option>)}
      </select>
    </label>
    <label>{t('模型','Model')}
      <select value={choice?.model??''} disabled={!provider || loading || !provider.available} onChange={e=>{
        if (!provider) return
        const next=provider.models?.find(m=>m.id===e.target.value)
        if (next) setManual(chooseModel(provider.id,next))
        else if (!e.target.value) setManual(provider.defaultChoice)
      }}>
        {!provider?.defaultChoice && !choice?.model && <option disabled value="">{t('请选择模型','Select a model')}</option>}
        {provider?.defaultChoice && <option value="">{t('跟随默认模型','Use default model')}</option>}
        {choice?.model && !model && <option disabled value={choice.model}>{choice.model}</option>}
        {provider?.models?.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
    </label>
    <label>{t('思考强度','Reasoning effort')}
      <select value={choice?.effort??''} disabled={loading || (!model?.efforts.length && !confirmFixed)}
        onChange={e=>choice && setManual({...choice,effort:e.target.value || null})}>
        {builtin?.effort && <option value={builtin.effort}>{builtin.effort[0].toUpperCase()+builtin.effort.slice(1)}</option>}
        {model?.efforts.map(e=><option key={e} value={e}>
          {e==='xhigh'?'XHigh':e[0].toUpperCase()+e.slice(1)}
        </option>)}
        {!builtin?.effort && !model?.efforts.length && <option value="">{t('固定档位','Fixed')}</option>}
        {model && !valid && <option disabled value={choice?.effort??''}>{choice?.effort||'—'}</option>}
      </select>
    </label>
    <p role="status">{loading?t('正在读取可用模型…','Loading available models…')
      :!provider && !providers.some(p=>p.available)?t('未找到可用的助教服务，请检查安装。','No provider found. Check installation.')
      :!provider?t('请选择可用的供应商。','Select an available provider.')
      :!provider.available?t('此供应商不可用，请检查安装或选择其他供应商。','Provider unavailable. Check installation or choose another provider.')
      :provider.error || !provider.models?.length?problem(provider)
      :!valid?t('当前选项已失效，请重新选择。','Selection unavailable. Choose again.')
      :builtin?t('选择具体模型后可调整思考强度。','Pick a specific model to adjust effort.')
      :t('切换供应商会重置附件授权。','Switching providers resets attachment permissions.')}</p>
    {provider?.subscription && valid && !loading && <p>
      {t('仅使用','Uses only')} {provider.subscription} {t('订阅额度。额度用尽即停止。','quota. Stops when exhausted.')}
    </p>}
    {provider?.status && (!provider.error || (provider.error==='busy' && !!provider.models?.length)) && !loading && <p role="status">
      {provider.status.fallback
        ? t('升级复验未通过，继续使用已验证版本','Update not verified. Using verified version')
        :t('已验证版本','Verified version')} {provider.status.version}
    </p>}
    {providers.filter(p=>p.id!==provider?.id && p.available && p.error && !pending.includes(p.id)).map(p=>
      <p key={p.id} role="status">{[p.name,p.subscription].filter(Boolean).join(' · ')} {problem(p)}</p>)}
    <TutorQuota en={en} headers={headers} providers={providers} pending={pending} incompatible={incompatible}/>
    <label className="remember-choice"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/>
      {t('在此浏览器记住模型、档位、教学模式和回答语言','Remember models, effort, mode and reply language here')}</label>
    <div className="row">
      <button className="secondary" disabled={loading} onClick={()=>{
        setPending(initial.map(p=>p.id))
        setRevision(n=>n+1)
      }} title={refresh}>
        <RefreshCw size={14}/>{refresh}</button>
      <button className="primary" disabled={loading || !valid} onClick={()=>choice && apply(choice,remember,remember!==stored)}>{t('应用','Apply')}</button>
    </div>
  </dialog>
}
