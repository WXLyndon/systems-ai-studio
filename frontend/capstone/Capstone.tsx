import { useState } from 'react'
import { Code2, Download } from 'lucide-react'
import { steps, checks, readiness } from '../../content/cs231n/l11/workshop'
import source from '../../content/cs231n/l11/tiny.py?raw'
import { CodeCell, makeNotebook, NotebookButton, Title } from '../Chapter'
import { download } from '../Notes'
import { Parallel, Resource } from '../lessonUI'
import type { LessonView } from '../Reader'
import { Workshop } from '../Workshop'
import { Switch } from '../StudyChapter'
import { Experiment } from './Experiments'
import { Bridge } from './Bridge'
import { starter } from '../starter'
import './capstone.css'

function notes(i:number) {
  const section=steps[i]
  const next=i===steps.length-1 ? ['### CS336 · Self-check / 自检',...readiness.map(pair=>'- '+pair.join(' / '))] : []
  return [...section.heading,...section.intro,...section.blocks.flatMap(b=>
    [...(b.math?['$$'+b.math+'$$']:[]),...b.text]),...section.tip,...next].join('\n\n')
}

function exerciseNotes(i:number) {
  if(i!==0) return notes(i)
  return ['Replace each TODO and its exception, then run the six cells in order on CPU.',
    '替换每处 TODO 与对应的异常，在 CPU 上依次运行六格。',notes(i)].join('\n\n')
}

const practice=makeNotebook('CS231n-Tiny-Exercise.ipynb','tiny_exercise.py',starter(source),exerciseNotes)
const reference=makeNotebook('CS231n-Tiny-Reference.ipynb','tiny.py',source,notes)

function Activity({index,en}:{index:number;en:boolean}) {
  const [mode,setMode]=useState(0)
  return <>
    <Experiment index={index} en={en}/>
    <Switch choices={en?['Exercise · TODO','Reference']:['练习 · TODO','参考实现']} index={mode} set={setMode}/>
    <CodeCell key={mode} id={index} en={en} book={mode?reference:practice} exercise={!mode}/>
  </>
}

export default function Capstone(props:LessonView) {
  const {language,progress}=props
  const en=language==='en'
  const complete=progress.known?.length===steps.length
  return <div className="tiny study-chapter">
    <Workshop {...props} steps={steps} checks={checks}
      finish={['All six steps verified. Try the CS336 self-check below.','六步已核验。用下方的 CS336 清单独立自检。']}
      activity={(index,en)=><Activity index={index} en={en}/>}>
      <Title language={language} text={['Tiny Transformer · Build a decoder','Tiny Transformer 综合实践']}/>
      <Parallel language={language} text={['Open the exercise in a fresh Colab CPU session. Replace each TODO and its exception, then run the six cells in order. Check the reference separately. Answer each question here and confirm your run. Progress is separate from L11. Find optional CS336 labs below the step 6 self-check.',
        '将练习版上传到新的 Colab CPU 会话。替换每处 TODO 和对应的异常，依次运行六格。参考版可单独运行对照。每步答题后手动确认结果，专项进度独立于 L11 作业。第 6 步的准入自检下方有选做的 CS336 衔接实验。']}/>
      <div className="code-controls tiny-downloads">
        <NotebookButton book={practice} en={en} label={en?'Exercise Notebook':'练习版 Notebook'}/>
        <NotebookButton book={reference} en={en} label={en?'Reference Notebook':'参考版 Notebook'}/>
        <button className="secondary" onClick={()=>download(reference.script,reference.python)}><Download/>{en?'Reference .py':'参考代码 .py'}</button>
        <Resource href="https://colab.research.google.com/"><Code2/>{en?'Open Colab':'打开 Colab'}</Resource>
      </div>
    </Workshop>
    {(complete || progress.section===steps.length-1) && <>
    <section className="l4-board readiness">
      <h3>{en?'CS336 · Self-check':'CS336 · 准入自检'}</h3>
      <Parallel language={language} text={['Close the solution. Reproduce each check from a blank cell and explain the result. Revisit the corresponding step if you need a hint.',
        '先关掉参考实现。从空白单元格复现检查并解释结果，需要提示时回到对应步骤。']}/>
      <ol>{readiness.map((text,i)=><li key={i}><Parallel language={language} text={text}/></li>)}</ol>
    </section>
    <Bridge language={language}/>
    </>}
  </div>
}
