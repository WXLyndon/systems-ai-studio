import {useCallback, useEffect, useState} from 'react'
import {check, type Provider} from './tutorChat'
import {quotaAge, quotaPercent, untilReset} from './quotaDisplay'

type Window = {period:'5h'|'weekly'; remaining:number; reset:number|null}
type Result = {windows:Window[];checked:number}
type Props = {en:boolean; headers:Record<string,string>; providers:Provider[]; pending:string[]; incompatible:(reason:'instance'|'restart')=>void}

function QuotaRow({provider,revision,waiting,en,headers,incompatible,finish,now}:Omit<Props,'providers'|'pending'> & {
  provider:Provider; revision:number; waiting:boolean; finish:(id:string)=>void; now:number
}) {
  const [data,setData]=useState<Result|'restart'|null>(null)
  const [started,start]=useState(0)
  const t=(zh:string,english:string)=>en?english:zh
  const blocked=!provider.available || ['missing','login','subscription','upgrade','blocked'].includes(provider.error??'')
  // Wait for this catalog once per click. Later catalog refreshes must not replay usage.
  useEffect(()=>{
    if (!waiting) start(revision)
  },[waiting,revision])
  useEffect(()=>{
    if (blocked) setData(null)
    if (!started || started!==revision) return
    if (blocked) {finish(provider.id);return}
    const abort=new AbortController()
    const query=new URLSearchParams({provider:provider.id})
    if (started>1) query.set('refresh','1')
    fetch('/api/tutor/quota?'+query,{headers,signal:abort.signal}).then(check).then(r=>r.json()).then(result=>{
      if (!abort.signal.aborted) setData(Array.isArray(result?.windows) && result.windows.length &&
        Number.isFinite(result.checked)?result:null)
    }).catch(e=>{
      if (abort.signal.aborted) return
      if (e.message==='instance') incompatible('instance')
      else setData(e.message==='restart'?'restart':null)
    }).finally(()=>{if (!abort.signal.aborted) finish(provider.id)})
    return ()=>abort.abort()
  },[headers,revision,started,provider.id,blocked,incompatible,finish])
  if (!provider.available) return null
  const stamp=(seconds:number)=>new Date(seconds*1000).toLocaleString(en?'en':'zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
  const result=!blocked && !revision && data && data!=='restart'?data:null
  return <div className="quota-row">
    <div className="row"><strong>{provider.name}</strong>
      <span title={result?stamp(result.checked):undefined}>{revision?t('查询中…','Checking…')
        :result?quotaAge(now-result.checked,en)
        :data==='restart'?t('请重启学习平台以查询额度','Restart the studio to check usage')
        :t('额度暂不可用','Usage unavailable')}</span></div>
    {result?.windows.map(w=><div className="quota-window" key={w.period}
      data-level={w.remaining<5?'low':w.remaining<20?'warn':'ok'}>
      <span>{w.period==='5h'?t('5 小时','5h'):t('每周','Week')}</span>
      <progress max={100} value={w.remaining} aria-label={w.period}/>
      <b>{quotaPercent(w.remaining)}</b>
      {w.reset!=null && <small>{t('重置 ','Resets ')}{stamp(w.reset)} · {untilReset(w.reset-now,en)}</small>}
    </div>)}
  </div>
}

const seconds=()=>Math.floor(Date.now()/1000)

export function TutorQuota({providers,pending,...props}:Props) {
  const [revision,setRevision]=useState(0)
  const [busy,setBusy]=useState<string[]>([])
  const [now,setNow]=useState(seconds)
  const finish=useCallback((id:string)=>{
    setNow(seconds())
    setBusy(ids=>ids.filter(key=>key!==id))
  },[])
  useEffect(()=>{
    if (!revision) return
    const timer=setInterval(()=>setNow(seconds()),15000)
    return ()=>clearInterval(timer)
  },[revision])
  return <div className="tutor-quota">
    <div className="row"><strong>{props.en?'Remaining quota':'剩余额度'}</strong>
      <button disabled={!!busy.length || !providers.some(p=>p.available)} onClick={()=>{
        setBusy(providers.filter(p=>p.available).map(p=>p.id))
        setRevision(v=>v+1)
      }}>{revision?(props.en?'Refresh usage':'刷新额度'):(props.en?'Check usage':'查询额度')}</button></div>
    {revision>0 && providers.map(p=><QuotaRow key={p.id} provider={p} revision={busy.includes(p.id)?revision:0}
      waiting={pending.includes(p.id)} now={now} finish={finish} {...props}/>)}
  </div>
}
