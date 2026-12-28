import { steps, checks, cards, when } from '../../content/cs231n/l2/workshop'
import source from '../../content/cs231n/l2/foundations.py?raw'
import type { LessonView } from '../Reader'
import { Workshop, notes } from '../Workshop'
import { CodeCell, CodeDownloads, makeNotebook } from '../Chapter'
import { Disclosure, More } from '../LectureGuide'
import type { ReactNode } from 'react'
import { Parallel } from '../lessonUI'
import { Experiment } from './Experiments'
import './foundations.css'

const book=makeNotebook('CS231n-Foundations.ipynb','foundations.py',source,i=>{
  return when[i].join(' · ')+'\n\n'+notes(steps[i],true)
})

export default function Foundations(props:LessonView) {
  const {language}=props
  const en=language==='en'
  const explain=(i:number,blocks:ReactNode)=><div key={'detail-'+i} className="foundation-extra">
    {steps[i].foldMath ? <Disclosure label={en?'Go deeper · Equations and reasoning':'深入理解 · 公式与推导'}>
      <More blocks={steps[i].blocks} language={language}/>
    </Disclosure> : blocks}
    <Disclosure label={en?'Optional · Check in Python':'选学 · 用 Python 验证'}>
      <CodeCell book={book} id={i} en={en}/>
    </Disclosure>
    {i===1 && <p className="study-hint">{en?'Optional Huber check below. Open the Huber comparison to investigate the tails.':
      '下方的 Huber 检查题属于选学。展开实验中的 Huber 对照，可以看到两侧的梯度。'}</p>}
  </div>
  return <div className="foundations study-chapter">
    <Workshop {...props} steps={steps} checks={checks} supplement={{when,cards,explain}}
      finish={['All eight sections complete. Try early stopping and per-class error analysis on A2 Q4.',
        '八节已完成。在 A2 Q4 中尝试早停，并逐类分析错误。']}
      activity={(index,en)=><Experiment index={index} en={en}/>}>
      <Parallel language={language} text={[
        'Pick one question. Predict, try the experiment, then return to your lecture. For workshop credit, answer the check and confirm. Each optional notebook cell runs independently on CPU.',
        '只选眼下有疑问的一节，先猜再试，弄懂就可以返回原讲。想记录专项进度，再答题并确认。选学代码可在 CPU 上逐格独立运行。']}/>
      <CodeDownloads book={book} en={language==='en'}/>
    </Workshop>
  </div>
}
