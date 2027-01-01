import { useState } from 'react'
import { BookOpen, Code2, FileText } from 'lucide-react'
import { sections } from '../../content/cs231n/l4/sections'
import { path } from '../../content/cs231n/l4/path'
import python from '../../content/cs231n/l4/network.py?raw'
import { useStudyItem } from '../StudyItem'
import type { LessonView } from '../Reader'
import { Parallel, Resource } from '../lessonUI'
import { Hint, CodeCell, CodeDownloads, makeNotebook, NotebookButton, Title } from '../Chapter'
import { FoundationsLink } from '../foundations/FoundationsLink'
import { LectureGuide } from '../LectureGuide'
import { Review, Test } from '../ChapterPractice'
import { Activations, Network, SingleUpdate } from './Figures'
import { Graph } from './Graph'
import { SignalFlow, Xor } from './Intuition'

const book = makeNotebook('CS231n-L4-Backprop.ipynb', 'cs231n_l4.py', python, i=>{
  const section = sections.find(s=>s.code===i)!
  return [...section.intro, ...section.tip].join('\n\n')
})

function Concepts(props: LessonView) {
  const en = props.language==='en'
  return <LectureGuide view={props} sections={sections} path={path} illustration={idx=>{
    const section = sections[idx]
    if(section.illustration==='network') return <Xor en={en}/>
    if(idx===1) return <Graph language={props.language}/>
    if(section.illustration==='activations') return <Activations english={en}/>
    if(idx===4) return <SingleUpdate language={props.language}/>
    if(section.code!==undefined) return <>
      <CodeDownloads book={book} id={section.code} en={en}/>
      <CodeCell book={book} id={section.code} en={en}/>
    </>
  }} detailIllustration={idx=>idx===0 && <Network english={en}/>}
    afterBlock={(idx,block)=>idx===2 && block===1 && <SignalFlow en={en}/>}
    extra={idx=><>
    {idx===2 && <>
      <FoundationsLink {...props} step={5}/>
      <FoundationsLink {...props} step={6}/>
    </>}
    {idx===6 && <Resource href="https://docs.pytorch.org/docs/2.11/notes/autograd.html"><BookOpen/>PyTorch · Autograd mechanics</Resource>}
    {idx===7 && <Resource href="https://docs.pytorch.org/docs/2.11/generated/torch.autograd.gradcheck.gradcheck.html"><BookOpen/>PyTorch · gradcheck</Resource>}
  </>}/>
}

function Lab({language}:LessonView) {
  const en=language==='en'
  const [mode,setMode] = useState(0)
  const names=[['Graph','计算图'],['Activations','激活函数'],['SGD step','更新权重'],['XOR','异或'],['Signal flow','信号传递']] as const
  useStudyItem('lab',mode,names[mode])
  return <>
    <div className="lab-modes">
      {names.map((name,i)=>
        <button key={i} aria-pressed={mode===i} onClick={()=>setMode(i)}>{name[en?0:1]}</button>)}
    </div>
    {mode===0 && <Graph language={language}/>}
    {mode===1 && <>
      <Activations english={en}/>
      <Parallel language={language} text={['The mint curve shows the output and the orange line its tangent. Compare the slopes at x = −2 and 0. ReLU and LeakyReLU have no unique tangent at zero. Read the numbers as the vertical scale changes.',
        '绿色曲线表示输出，橙色线是切线。比较 x = −2 和 0 处的斜率。ReLU 和 LeakyReLU 在零点没有唯一切线。纵轴比例会变化，比较时看斜率读数。']}/>
    </>}
    {mode===2 && <SingleUpdate language={language}/>}
    {mode===3 && <Xor en={en}/>}
    {mode===4 && <SignalFlow en={en}/>}
  </>
}

const tasks = [
  {name:'Q3 · two_layer_net.ipynb',task:['Check the score shape (N, C), the initial loss, then the gradients of W2, b2, W1 and b1. Set regularization to zero first. Compare against log C only when the scores are nearly equal.',
        '依次检查分数形状 (N, C)、初始损失和 W2、b2、W1、b1 的梯度。先关闭正则项。只有当各类别分数近乎相等时，才用 log C 估计初始损失。']},
  {name:'Q5 · FullyConnectedNets.ipynb',task:['Add hidden layers one at a time. Check the caches in reverse order. Fit a tiny fixed training batch before tuning on the validation set.',
        '逐层增加隐藏层，按相反顺序检查缓存。先在固定的小批样本上尝试过拟合，再用验证集调参。']},
] as const

function Practice({language}:LessonView) {
  useStudyItem('assignment',1,['Assignment 1','编程作业 1'],tasks.flatMap(t=>[t.name,...t.task]))
  const en=language==='en'
  return <>
    <Title text={['Assignment 1 · Q3 & Q5','从两层网络到多层网络']} language={language}/>
    <Parallel language={language} text={['First download this independent 17-parameter example and upload it to Colab. Run the three cells in order on CPU. Then apply the checks to your own Stanford assignment copy.',
      '先下载本站独立编写的 17 参数示例，在 Colab 中上传笔记本。使用 CPU 顺序运行三个单元格，再把检查方法用到自己的 Stanford 作业副本。']}/>
    <div className="code-controls">
      <NotebookButton book={book} en={en}/>
      <Resource href="https://colab.research.google.com/"><Code2/>{en?'Open Colab':'打开 Colab'}</Resource>
    </div>
    <section className="l4-board">
      <h3>{tasks[0].name}</h3>
      <Parallel language={language} text={tasks[0].task}/>
      <Hint label={en?'Hint for a gradient mismatch':'提示 · 梯度不匹配时'}>
        <Parallel language={language} text={['If the discrepancy is a constant factor N, inspect the reduction. If only the first layer fails, check your ReLU mask and the cached activations.',
          '若梯度总是相差 N 倍，先检查平均操作。若只有第一层不对，检查 ReLU 掩码和前向缓存。']}/>
      </Hint>
    </section>
    <section className="l4-board">
      <h3>{tasks[1].name}</h3>
      <Parallel language={language} text={tasks[1].task}/>
      <Hint label={en?'Hint for regularization':'提示 · 正则项的系数'}>
        <Parallel language={language} text={['Read the specified loss carefully. A penalty λ‖W‖² gives 2λW, whereas ½λ‖W‖² gives λW. Keep the loss and gradient conventions consistent.',
          '先核对题目给出的损失。λ‖W‖² 的导数是 2λW，½λ‖W‖² 的导数是 λW。损失和梯度必须采用同一约定。']}/>
      </Hint>
    </section>
    <div className="resources">
      <Resource href="https://cs231n.github.io/assignments2026/assignment1/"><FileText/>{en?'2026 handout & starter code':'2026 作业说明与代码包'}</Resource>
      <Resource href="https://cs231n.github.io/setup-instructions/"><BookOpen/>{en?'Setup guide':'环境指南'}</Resource>
    </div>
  </>
}

export default function LectureFour(props: LessonView) {
  const Page = {concepts:Concepts,visualizer:Lab,assignment:Practice,quiz:Test,review:Review,lecture:null}[props.tab]
  return Page && <div className="l4"><Page {...props}/></div>
}
