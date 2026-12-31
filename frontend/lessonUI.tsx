import { deferred } from './PanelBoundary'
import { useMaterial } from './StudyItem'
import { ExternalLink } from 'lucide-react'
import type { Pair } from '../content/cs231n/lessons'
import type { Language } from './journal'

export function Parallel({text, language}: {text: Pair; language: Language}) {
  return <div className={`pair ${language}`}>
    {language !== 'zh' && <p lang="en">{text[0]}</p>}
    {language !== 'en' && <p lang="zh-CN">{text[1]}</p>}
  </div>
}

export function compact(text: Pair, language: Language) {
  return text[language==='en'?0:1]
}

const MathBlock = deferred(() => import('./MathBlock'))
export function Formula({expression}: {expression: string}) {
  useMaterial(expression,'formula')
  return <div className="formula"><MathBlock expression={expression}/></div>
}

export function Resource({href, children}: {href: string; children: React.ReactNode}) {
  return <a className="resource" target="_blank" href={href} rel="noreferrer">{children}<ExternalLink size={15}/></a>
}
