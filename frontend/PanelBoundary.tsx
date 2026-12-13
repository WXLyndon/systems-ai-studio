import { Component, lazy, Suspense, useState, type ComponentType, type ReactNode } from 'react'

// Share pending and successful imports. Keep the rejected lazy instance on
// existing mounts so the boundary gets the error. Retry mounts a fresh one.
export function deferred<P extends object>(load:()=>Promise<{default:ComponentType<P>}>) {
  const make = () => lazy(()=>load().catch(error=>{
    shared=make()
    throw error
  }))
  let shared=make()
  return function Deferred(props:P) {
    const [Module] = useState(()=>shared)
    return <Suspense fallback="…"><Module {...props}/></Suspense>
  }
}

type Props = {children:ReactNode; en:boolean; openNotes?:()=>void}

export class PanelBoundary extends Component<Props> {
  state = {failed:false}
  static getDerivedStateFromError() {return {failed:true}}

  render() {
    const {children,en,openNotes} = this.props
    if (!this.state.failed) return children
    const name = openNotes ? (en?'AI tutor':'AI 助教') : (en?'Lesson':'本节内容')
    return <div role="alert" className="panel-error">
      <strong>{name}{en?' could not be displayed.':'暂时无法显示。'}</strong>
      <p>{en?'Retry here. If you need to refresh the page, save or export your notes first.':
        '可以单独重试。如果仍需刷新页面，请先保存或导出笔记。'}</p>
      <button className="secondary" onClick={()=>this.setState({failed:false})}>
        {en?'Retry loading':'重新加载'}
      </button>
      {openNotes && <button className="secondary" onClick={openNotes}>{en?'Open notebook':'打开笔记'}</button>}
    </div>
  }
}
