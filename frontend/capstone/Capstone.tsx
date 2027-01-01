import { useState } from 'react'
import { Code2, Download } from 'lucide-react'
import { steps, checks, readiness } from '../../content/cs231n/l11/workshop'
import source from '../../content/cs231n/l11/tiny.py?raw'
import basicTail from '../../content/cs231n/l11/tiny_basic.py?raw'
import { tinyCore, tinyEngineering } from '../../content/cs231n/l11/workshopPractice'
import { CodeCell, makeNotebook, NotebookButton, Title } from '../Chapter'
import { tinyDestination } from '../learningPath'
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
  const next=i===tinyEngineering.at(-1) ? ['### Optional CS336 · Self-check / 选做自检',...readiness.map(pair=>'- '+pair.join(' / '))] : []
  return [...section.heading,...section.intro,...section.blocks.flatMap(b=>
    [...(b.math?['$$'+b.math+'$$']:[]),...b.text]),...section.tip,...next].join('\n\n')
}

function exerciseNotes(i:number) {
  if(i!==0) return notes(i)
  return ['Replace each TODO and its exception, then run all six steps on CPU, including the separate checks.',
    '替换每处 TODO 与对应的异常，在 CPU 上按顺序运行六步，包括单独列出的检查格。',notes(i)].join('\n\n')
}

const practice=makeNotebook('CS231n-Tiny-Exercise.ipynb','tiny_exercise.py',starter(source),exerciseNotes)
const reference=makeNotebook('CS231n-Tiny-Reference.ipynb','tiny.py',source,notes)

const setup=source.split(/(?=^# %% )/m).slice(0,3).join('')
const continuation=makeNotebook('CS231n-Tiny-Resume.ipynb','tiny_resume.py',setup+starter(source.slice(setup.length)),
  i=>i<3?'Setup only · Run all cells, including checks. / 仅准备环境，顺序运行本步所有格，包括检查。':
    (i===3?'Replace the TODOs and exceptions in steps 4–6. / 替换第 4–6 步的 TODO 和对应异常。\n\n':'')+notes(i))
const basicSource=setup+basicTail
const basicNotes=(i:number)=>notes(tinyCore[i])
const basicReference=makeNotebook('CS231n-Tiny-Basic-Reference.ipynb','tiny_basic.py',basicSource,basicNotes)
const basicPractice=makeNotebook('CS231n-Tiny-Basic-Exercise.ipynb','tiny_basic_exercise.py',starter(basicSource),
  i=>(i===0?'Run all five steps on CPU, including the separate checks. Replace each TODO and its exception.\n\n在 CPU 上按顺序运行五步，包括单独列出的检查格。替换每个 TODO 和对应异常。\n\n':'')+basicNotes(i))

function Activity({index,en,extended}:{index:number;en:boolean;extended:boolean}) {
  const [mode,setMode]=useState(0)
  const book=extended?(mode?reference:practice):(mode?basicReference:basicPractice)
  return <>
    <Experiment index={index} en={en}/>
    <Switch choices={en?['Exercise · TODO','Reference']:['练习 · TODO','参考实现']} index={mode} set={setMode}/>
    <CodeCell key={mode} id={extended?index:tinyCore.indexOf(index)} en={en} book={book} exercise={!mode}/>
  </>
}

export default function Capstone(props:LessonView) {
  const {language,progress}=props
  const en=language==='en'
  const index=progress.section??0
  const extended=tinyEngineering.includes(index)
  const route=extended?tinyEngineering:tinyCore
  const solved=extended?reference:basicReference
  const known=progress.known??[]
  const completed=tinyCore.filter(i=>known.includes(i)).length
  const switchTo=(order:number[])=>props.patchProgress(
    {section:tinyDestination(order,progress,props.position)},{tinyOther:index})
  return <div className="tiny study-chapter">
    <Workshop {...props} steps={steps} checks={checks}
      route={{order:route,first:extended?4:1,title:extended?['Engineering · optional','工程选学']:['Basic project','基础实践']}}
      finish={extended?['Engineering checks complete.','工程选学已核验。']:['Basic project complete. Proceed to week 10.','基础实践已核验，可以进入第 10 周换题复测。']}
      activity={(index,en)=><Activity index={index} en={en} extended={extended}/>}>
      <Title language={language} text={['Tiny Transformer · Build a decoder','Tiny Transformer 综合实践']}/>
      <div className="l4-switch">
        <button aria-pressed={!extended} onClick={()=>extended&&switchTo(tinyCore)}>{en?'Basic':'基础'} · {completed}/5</button>
        <button aria-pressed={extended} onClick={()=>!extended&&switchTo(tinyEngineering)}>{en?'Optional engineering':'工程选学'} · {tinyEngineering.filter(i=>known.includes(i)).length}/3</button>
      </div>
      <Parallel language={language} text={extended?
        ['Finished the basics? Choose Continue in a fresh CPU session. Run steps 1–3 as setup, including checks. Practice scheduling, accumulation, resume and sampling in steps 4–6. The full exercise also lets you write steps 1–3.',
         '学过基础版就选「接着练」。另开 CPU 会话，前三步直接运行，包括检查格。第 4–6 步练调度、变长累积、恢复、成本与采样。想自己重写前三步可选完整练习版。选学进度单独记录。']:
        ['Start after L8. Open the five-step exercise in a new CPU session. Replace each TODO and its exception, run the checks and confirm the result here. Finish after training, generation and the prefix test.',
         '学完 L8 就能开始。把基础练习版放进新的 CPU 会话，替换五步中的 TODO 和对应异常。按顺序运行所有格，包括自动检查，回到这里答题并确认。能训练、生成并解释前缀检验，就可以结束。']}/>
      <div className="code-controls tiny-downloads">
        <NotebookButton book={extended?practice:basicPractice} en={en} label={en?'Exercise Notebook':'练习版 Notebook'}/>
        {extended && <NotebookButton book={continuation} en={en} label={en?'Continue · Run 1–3, practice 4–6':'接着练 · 直跑 1–3，练 4–6'}/>}
        <NotebookButton book={solved} en={en} label={en?'Reference Notebook':'参考版 Notebook'}/>
        <button className="secondary" onClick={()=>download(solved.script,solved.python)}><Download/>{en?'Reference .py':'参考代码 .py'}</button>
        <Resource href="https://colab.research.google.com/"><Code2/>{en?'Open Colab':'打开 Colab'}</Resource>
      </div>
    </Workshop>
    {index===route.at(-1) && <>
    {extended &&
    <section className="l4-board readiness">
      <h3>{en?'Optional · CS336 self-check':'选做 · CS336 准备度自检'}</h3>
      <Parallel language={language} text={['Close the solution. Reproduce each check from a blank cell and explain the result. Revisit the corresponding step if you need a hint.',
        '先关掉参考实现。从空白单元格复现检查并解释结果，需要提示时回到对应步骤。']}/>
      <ol>{readiness.map((text,i)=><li key={i}><Parallel language={language} text={text}/></li>)}</ol>
    </section>}
    <Bridge language={language}/>
    </>}
  </div>
}
