import { useEffect, useRef, useState } from 'react'
import { RefreshCw, X } from 'lucide-react'
import { check, chooseModel, defaultChoice, providerName, type Choice, type Provider } from './tutorChat'

type Props = {
  en:boolean; headers:Record<string,string>; current:Choice
  apply:(value:Choice)=>void; close:()=>void; expired:()=>void
}

// Load capabilities only while choosing a model. Chat history never waits for a CLI.
export function TutorPicker({en,headers,current,apply,close,expired}:Props) {
  const dialog=useRef<HTMLDialogElement>(null)
  const [items,setItems]=useState<Provider[]>([])
  const [choice,setChoice]=useState(current)
  const [loading,setLoading]=useState(true)
  const [revision,setRevision]=useState(0)
  const t=(zh:string,english:string)=>en?english:zh
  useEffect(()=>{
    const node=dialog.current!
    node.showModal()
    return ()=>node.close()
  },[])
  useEffect(()=>{
    const controller=new AbortController()
    setLoading(true)
    fetch('/api/tutor/providers'+(revision?'?refresh=1':''),{headers,signal:controller.signal})
      .then(check).then(r=>r.json()).then((data:Provider[])=>{
        if (!controller.signal.aborted) setItems(data)
      }).catch(e=>{
        if (controller.signal.aborted) return
        if (e.message==='instance') expired()
        else setItems([])
      }).finally(()=>{if (!controller.signal.aborted) setLoading(false)})
    return ()=>controller.abort()
  },[headers,revision,expired])

  const provider=items.find(p=>p.id===choice.provider)
  const model=provider?.models.find(m=>m.id===choice.model)
  const builtin=choice.provider==='codex' && choice.model===null
  const valid=builtin || (model && (model.efforts.length ? model.efforts.some(e=>e===choice.effort) : choice.effort===null))
  const title=t('助教模型','Tutor model')
  const refresh=t('刷新模型列表','Refresh models')
  const closeTitle=t('关闭','Close')
  return <dialog ref={dialog} className="tutor-picker" aria-label={title} onCancel={e=>{e.preventDefault();close()}}>
    <div className="row">
      <h3>{title}</h3>
      <button className="icon" onClick={close} aria-label={closeTitle}><X/></button>
    </div>
    <label>{t('供应商','Provider')}
      <select value={choice.provider} disabled={loading} onChange={e=>{
        const next=items.find(p=>p.id===e.target.value)
        if (next?.id==='codex') setChoice(defaultChoice)
        else if (next?.models.length) setChoice(chooseModel(next.id,next.models[0]))
      }}>
        {!provider && <option value={choice.provider}>{providerName(choice.provider)}</option>}
        {items.map(p=><option key={p.id} value={p.id} disabled={p.id!=='codex' && !p.models.length}>{p.name}</option>)}
      </select>
    </label>
    <label>{t('模型','Model')}
      <select value={choice.model??''} disabled={loading} onChange={e=>{
        const next=provider?.models.find(m=>m.id===e.target.value)
        if (next) setChoice(chooseModel(choice.provider,next))
        else if (choice.provider==='codex' && !e.target.value) setChoice(defaultChoice)
      }}>
        {choice.provider==='codex' && <option value="">{t('跟随 Codex 默认模型','Use Codex default')}</option>}
        {choice.model && !model && <option disabled value={choice.model}>{choice.model}</option>}
        {provider?.models.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
    </label>
    <label>{t('思考强度','Reasoning effort')}
      <select value={choice.effort??''} disabled={loading || !model?.efforts.length}
        onChange={e=>setChoice({...choice,effort:e.target.value})}>
        {(builtin?['high']:model?.efforts??[]).map(e=><option key={e} value={e}>
          {e==='xhigh'?'XHigh':e[0].toUpperCase()+e.slice(1)}
        </option>)}
        {!builtin && !model?.efforts.length && <option value="">{t('不可调节','Fixed')}</option>}
        {model && !valid && choice.effort && <option disabled value={choice.effort}>{choice.effort}</option>}
      </select>
    </label>
    <p role="status">{loading?t('正在读取可用模型…','Loading available models…')
      :provider?.error==='login'?t('请先登录对应的服务，再刷新模型列表。','Sign in to this provider, then refresh.')
      :provider?.error || !provider?.models.length
        ?t('无法读取模型列表。请检查 CLI 和登录状态后刷新。','No models found. Check the CLI and sign-in, then refresh.')
      :!valid?t('当前选项已失效，请重新选择。','Selection unavailable. Choose again.')
      :builtin?t('默认使用 High。选择具体模型后可调整思考强度。','Default uses High. Pick a specific model to adjust effort.')
      :t('仅对本学习页面生效。切换供应商会重置附件授权。','Applies to this page. Switching providers resets attachment permissions.')}</p>
    <div className="row">
      <button className="secondary" disabled={loading} onClick={()=>setRevision(n=>n+1)} title={refresh}>
        <RefreshCw size={14}/>{refresh}</button>
      <button className="primary" disabled={loading || !valid} onClick={()=>apply(choice)}>{t('应用','Apply')}</button>
    </div>
  </dialog>
}
