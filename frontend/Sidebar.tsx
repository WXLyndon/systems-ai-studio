import { useState } from 'react'
import { Bookmark, Check, ChevronDown, ChevronRight, CirclePlay, Code2, Layers, PanelLeftClose, Search, X } from 'lucide-react'
import { groups, lessons } from '../content/cs231n/lessons'
import type { Study } from './journal'
import { coreProgress, resumeTab } from './learningPath'
import { tabs } from './Reader'
import { activeWorkshop, mainKey, workshopFor } from './progress'
import { compact } from './lessonUI'
import { overview } from './review'

export function Sidebar({study, select, close, review}: {study: Study;select:(id:number, workshop?:boolean)=>void;close:()=>void;review:()=>void}) {
  const [query,setQuery] = useState('')
  const [stars,setStars] = useState(false)
  const [folded,setFolded] = useState<number[]>([])
  const en = study.language==='en'
  const {core,steps,workshops}=overview(study)
  const search = query.toLowerCase().trim()
  const terms=search.replace(/\blecture\s*(\d+)\b/g,'l$1').split(/\s+/)
  const visible = lessons.filter(l => (!stars || study.entries[l.id]?.favorite)
    && terms.every(term=>{
      const number=term.match(/^l(\d+)$/)
      if(number) {
        const id=Number(number[1])
        // Linked lecture numbers (e.g. L14 inside L13) are exact aliases.
        return id===l.id || !!l.keywords?.some(words=>words.toLowerCase().split(/\s+/).includes('l'+id))
      }
      const text=['lecture',...l.title,...l.topic,...(l.keywords??[]),...(workshopFor(l.id)?.title??[])].join(' ').toLowerCase()
      return term==='he'?/\bhe\b/.test(text):text.includes(term)
    }))
  const workshop=activeWorkshop(study.lesson,study.tab,study.entries[study.lesson]??{})
  const starLabel = en ? 'Favorites only' : '只看收藏'
  return <>
    <div className="catalog-top">
      <div className="row"><span className="eyebrow">STANFORD · CS231n</span>
        <button className="icon" aria-label={en?'Close outline':'收起目录'} onClick={close}><PanelLeftClose/></button>
      </div>
      <h2>Deep Learning for<br/>Computer Vision</h2>
      <button className="daily-link" aria-haspopup="dialog" aria-label={en?'Daily review':'每日复习'} onClick={review}>
        <span><Layers size={16}/>{en?'Daily review':'每日复习'}<small>{en?'10 min':'10 分钟'}</small><ChevronRight size={14}/></span>
        <span>{en?'Core':'核心掌握'} <b>{core.done}/{core.total}</b>
          {en?'Basic projects':'专项基础'} <b>{steps.done}/{steps.total}</b></span>
      </button>
      <div className="search-row">
        <label className="search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)}
          placeholder={en?'Search lessons or topics':'搜索课程或知识点'} aria-label={en?'Search lessons':'搜索课程或知识点'}/>
          {query && <button aria-label={en?'Clear search':'清空搜索'} onClick={()=>setQuery('')}><X size={14}/></button>}
        </label>
        <button className="icon filter" aria-pressed={stars} title={starLabel} aria-label={starLabel} onClick={()=>setStars(!stars)}><Bookmark fill={stars?'currentColor':'none'}/></button>
      </div>
    </div>
    <nav className="catalog" aria-label={en?'Outline':'课程目录'}>
      {groups.map(({name, ids}, i) => {
        const items = visible.filter(l=>ids.some(n=>n===l.id))
        if (!items.length) return null
        const expanded = !folded.includes(i) || !!search
        return <div className="group" key={i}>
          <button className="group-head" aria-expanded={expanded} disabled={!!search} onClick={()=>setFolded(expanded?[...folded,i]:folded.filter(n=>n!==i))}>
            <ChevronDown size={14}/>{compact(name,study.language)}<span>{items.length}</span>
          </button>
          {expanded && items.map(l=>{
            const record = study.entries[l.id] || {}
            const active = study.lesson===l.id && !workshop
            const all = coreProgress(record).mastered
            const position=study.learningPath?.lessons[l.id]
            const tab=tabs.find(t=>t.id===resumeTab(study,l.id))!
            const key=mainKey(l.id)
            const section=key?record.chapters?.[key]?.section:undefined
            const caption=tab.id==='concepts' && position?.recap ? (en?'Recap':'理解检查与复述') :
              (en?tab.en:tab.label)+(tab.id==='concepts' && section!==undefined?' · '+String(section+1).padStart(2,'0'):'')
            return <button key={l.id} className="outline-item" aria-current={active?'page':undefined}
              onClick={()=>select(l.id)} title={l.title.join(' · ')}>
              <span className={`number ${all?'mastered':''}`}>{all?<Check size={14}/>:String(l.id).padStart(2,'0')}</span>
              <span>{compact(l.title,study.language)}
                {(active || position?.tab || section!==undefined) && <small className="resume-caption">
                  {active?'':en?'Resume · ':'续读 · '}{caption}
                </small>}
              </span>
              {record.favorite && <Bookmark size={13} fill="currentColor" className="marked"/>}
              {active ? <CirclePlay size={16}/> : record.watched && !all && <Check className="watched" size={14} aria-label={en?'Video watched':'已看视频'}/>}
            </button>
          })}
          {expanded && items.map(({id})=>{
            const practice=workshops.find(w=>w.lesson===id)
            return practice && <button key={practice.key} className="outline-item workshop-link"
              aria-current={workshop?.key===practice.key?'page':undefined} onClick={()=>select(id,true)}>
              <Code2 size={16}/><span>{compact(practice.title,study.language)}</span>
              <small>{practice.done} / {practice.size}</small>
            </button>
          })}
        </div>
      })}
      {!visible.length && <div className="empty">{stars?(en?'No matching bookmarks':'没有匹配的收藏'):(en?'No results':'没有匹配的课程')}
        <button className="secondary" onClick={()=>{setQuery('');setStars(false)}}>{en?'Show all':'查看全部'}</button></div>}
    </nav>
  </>
}
