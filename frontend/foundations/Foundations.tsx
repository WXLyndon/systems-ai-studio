import { steps, checks, cards, when } from '../../content/cs231n/l2/workshop'
import source from '../../content/cs231n/l2/foundations.py?raw'
import type { LessonView } from '../Reader'
import { Workshop, notes } from '../Workshop'
import { CodeCell, CodeDownloads, makeNotebook, Title } from '../Chapter'
import { Parallel } from '../lessonUI'
import { Experiment } from './Experiments'
import './foundations.css'

const book=makeNotebook('CS231n-Foundations.ipynb','foundations.py',source,i=>{
  return when[i].join(' · ')+'\n\n'+notes(steps[i],true)
})

export default function Foundations(props:LessonView) {
  const {language}=props
  return <div className="foundations study-chapter">
    <Workshop {...props} steps={steps} checks={checks} supplement={{when,cards}}
      finish={['All eight sections complete. Try early stopping and per-class error analysis on A2 Q4.',
        '八节已完成。在 A2 Q4 中尝试早停，并逐类分析错误。']}
      activity={(index,en)=><>
        <Experiment index={index} en={en}/>
        <CodeCell book={book} id={index} en={en}/>
      </>}>
      <Title language={language} text={['Deep learning foundations','深度学习基础补遗']}/>
      <Parallel language={language} text={[
        'Pick any section alongside L2–L6. Predict the result, change one control and check the matching notebook cell on CPU. Each cell runs independently. Answer the question and confirm completion. Cards are for recall only.',
        '配合 L2–L6 任选一节。先预测，调一个参数，再用 CPU 核对对应代码格。每格都可独立运行。答对检查题后手动确认完成，翻卡不计进度。']}/>
      <CodeDownloads book={book} en={language==='en'}/>
    </Workshop>
  </div>
}
