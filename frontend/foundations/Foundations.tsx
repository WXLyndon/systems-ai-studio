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
        'Study alongside L2–L6. Predict the result and change one control. Copy the settings into the top of the matching notebook cell and run it on CPU. Each cell checks fixed examples separately. Answer correctly and confirm completion. Cards are for recall only.',
        '配合 L2–L6 任选一节。先预测，再调一个控件。把参数手动填到 Notebook 对应格的开头，用 CPU 单独运行。每格另有固定样例用于自检。答对检查题后手动确认完成，翻卡不计进度。']}/>
      <CodeDownloads book={book} en={language==='en'}/>
    </Workshop>
  </div>
}
