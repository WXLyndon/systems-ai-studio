import {useEffect, useState} from 'react'
import {check, type Provider} from './tutorChat'

type Window = {period:'5h'|'weekly'; remaining:number; reset:number|null}
type Result = {windows:Window[];checked:number}
type Props = {en:boolean; headers:Record<string,string>; providers:Provider[]; pending:string[]; incompatible:(reason:'instance'|'restart')=>void}

function QuotaRow({provider,revision,waiting,en,headers,incompatible}:Omit<Props,'providers'|'pending'> & {
  provider:Provider; revision:number; waiting:boolean
}) {
  const [data,setData]=useState<Result|null>()
  const t=(zh:string,english:string)=>en?english:zh
  useEffect(()=>{
    if (waiting) return
    const abort=new AbortController()
    const query=new URLSearchParams({provider:provider.id})
    if (revision>1) query.set('refresh','1')
    setData(undefined)
    fetch('/api/tutor/quota?'+query,{headers,signal:abort.signal}).then(check).then(r=>r.json()).then(result=>{
      if (!abort.signal.aborted) setData(result?.windows?.length?result:null)
    }).catch(e=>{
      if (abort.signal.aborted) return
      if (e.message==='instance') incompatible('instance')
      else setData(null)
    })
    return ()=>abort.abort()
  },[headers,revision,provider.id,waiting,incompatible])
  const stamp=(seconds:number)=>new Date(seconds*1000).toLocaleString(en?'en':'zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
  return <div className="quota-row">
    <div className="row"><strong>{provider.name}</strong>
      {waiting || data===undefined?t('查询中…','Checking…'):data?t('更新于 ','Updated ')+stamp(data.checked):t('额度暂不可用','Usage unavailable')}</div>
    {!waiting && data?.windows.map(w=><div className="quota-window" key={w.period}
      data-level={w.remaining<5?'low':w.remaining<20?'warn':'ok'}>
      <span>{w.period==='5h'?t('5 小时','5h'):t('每周','Week')}</span>
      <progress max={100} value={w.remaining} aria-label={w.period}/>
      <b>{+w.remaining.toFixed(1)}%</b>
      {w.reset && <small>{t('重置 ','Resets ')}{stamp(w.reset)}</small>}
    </div>)}
  </div>
}

export function TutorQuota({providers,pending,...props}:Props) {
  const [revision,setRevision]=useState(0)
  return <div className="tutor-quota">
    <div className="row"><strong>{props.en?'Remaining quota':'剩余额度'}</strong>
      <button onClick={()=>setRevision(v=>v+1)}>{revision?(props.en?'Refresh usage':'刷新额度'):(props.en?'Check usage':'查询额度')}</button></div>
    {revision>0 && providers.filter(p=>p.available).map(p=><QuotaRow key={p.id} provider={p} revision={revision}
      waiting={pending.includes(p.id)} {...props}/>)}
  </div>
}
