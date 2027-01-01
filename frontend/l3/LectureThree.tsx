import { useState } from 'react'
import { BookOpen, Code2, FileText } from 'lucide-react'
import type { Pair } from '../../content/cs231n/lessons'
import { sections } from '../../content/cs231n/l3/sections'
import { path } from '../../content/cs231n/l3/path'
import python from '../../content/cs231n/l3/optimization.py?raw'
import { Hint, CodeCell, CodeDownloads, makeNotebook, navigationColumns, NotebookButton, Title } from '../Chapter'
import { FoundationsLink } from '../foundations/FoundationsLink'
import { LectureGuide } from '../LectureGuide'
import { Review, Test } from '../ChapterPractice'
import { Parallel, Resource } from '../lessonUI'
import { useStudyItem } from '../StudyItem'
import type { LessonView } from '../Reader'
import { Capacity, Diagnosis, Descent, Penalty, Schedule, Slope, Valley } from './Figures'
import './lecture.css'

const code = sections[9]
const book = makeNotebook('CS231n-L3-Optimization.ipynb','cs231n_l3.py',python,i=>
  [i===0 && code.intro, code.blocks[i].text, i===2 && code.tip].filter(Boolean).flat().join('\n\n'))

function Concepts(props:LessonView) {
  const en=props.language==='en'
  return <LectureGuide view={props} path={path} sections={sections} illustration={i=>{
    switch(i) {
      case 0: return <Penalty en={en}/>
      case 1: return <Slope en={en}/>
      case 2: return <Descent en={en}/>
      case 3: return <Descent en={en} mini/>
      case 4: return <Valley en={en}/>
      case 5: return <Valley en={en} initial="RMSprop"/>
      case 6: return <Valley en={en} initial="AdamW"/>
      case 7: return <Schedule en={en}/>
      case 8: return <Capacity en={en}/>
      case 9: return <CodeDownloads book={book} en={en}/>
    }
  }} afterBlock={(i,block)=>{
    if(i===8 && block===1) return <Diagnosis en={en}/>
    if(i===9) return <CodeCell book={book} id={block} en={en}/>
  }} extra={i=><>
    {i===1 && <Resource href="https://cs231n.github.io/optimization-1/"><BookOpen/>Stanford · Optimization</Resource>}
    {i===4 && <Resource href="https://docs.pytorch.org/docs/2.11/generated/torch.optim.SGD.html"><BookOpen/>PyTorch · SGD</Resource>}
    {i===6 && <Resource href="https://docs.pytorch.org/docs/2.11/generated/torch.optim.AdamW.html"><BookOpen/>PyTorch · AdamW</Resource>}
    {i===8 && <FoundationsLink {...props} step={4}/>}
    {i===8 && <Resource href="https://cs231n.github.io/neural-networks-3/"><BookOpen/>Stanford · Training neural networks</Resource>}
  </>}/>
}

const prompts:Pair[] = [
  ['Keep λ at 0.1. Move a from 1 to 0, then to −1. Explain why the blue segment stays fixed and the orange one shrinks, then grows. Try setting λ to 0.',
    '保持 λ = 0.1，把 a 从 1 移到 0，再移到 −1。解释为什么蓝色部分不变，橙色部分先缩短再变长。然后试试把 λ 设为 0。'],
  ['For w² start at 3 and try rates 0.5, 0.8, 1 and 1.1. Then start at 0 with rate 0.1 and alternate targets. Use the arrows to inspect why two updates leave w at −0.04.',
    '对 w² 从 3 出发，依次试学习率 0.5、0.8、1 和 1.1。然后从 0 出发，学习率取 0.1，交替取正负目标。用箭头逐步观察为什么两步后 w 等于 −0.04。'],
  ['For J = (u² + 10v²)/2, hold η = 0.1. At step 2, compare Momentum with the dashed SGD baseline. Then compare Adam and AdamW at steps 1 and 12. Only AdamW applies decay. The chart compares trajectories at one rate, not tuned performance.',
    '取 J = (u² + 10v²)/2，固定 η = 0.1。第 2 步对比动量与虚线 SGD 基准。再比较 Adam 和 AdamW 的第 1、12 步。这里只有 AdamW 使用衰减。这个实验在同一学习率下展示轨迹，各优化器还可以分别调参。'],
  ['With peak 0.1 and four warmup steps, predict the rates at steps 1, 4, 12 and 20. Now extend warmup to eight steps. Which endpoint stays fixed?',
    '峰值为 0.1、预热四步时，先预测第 1、4、12、20 步的学习率。再把预热改成八步。哪个端点保持不变？'],
  ['Compare both losses from step 0 to 8. Find the earliest validation minimum, then pick the pattern and propose a single change to test your hypothesis.',
    '对照第 0 到 8 步的两条曲线，找到验证损失第一次达到最低值的位置。选择曲线特征，提出一项能检验假设的改动。'],
  ['Try negative, zero and positive weights. Which way does one step move?',
    '把权重分别调到负数、零和正数。沿着切线看，每次更新会往哪边走？'],
  ['Compare the line and the flexible fit. Does a better fit to the circles also help on the squares?',
    '对比直线和折线。圆点拟合得更好，方块上的预测也会更准吗？'],
]

function Lab({language}:LessonView) {
  const en=language==='en'
  const [mode,setMode]=useState(0)
  const names=[['Penalty','正则化'],['Descent','梯度下降'],['Optimizers','优化器对比'],['Schedule','学习率调度'],['Diagnosis','训练诊断'],['Slope','斜率'],['Capacity','模型容量']] as const
  useStudyItem('lab',mode,names[mode],prompts[mode])
  const Figure=[Penalty,Descent,Valley,Schedule,Diagnosis,Slope,Capacity][mode]
  return <>
    <div className="lab-modes" style={navigationColumns(names.length,5,2)}>
      {names.map((name,i)=>
        <button key={i} aria-pressed={mode===i} onClick={()=>setMode(i)}>{name[en?0:1]}</button>)}
    </div>
    <Figure en={en}/>
    <Parallel language={language} text={prompts[mode]}/>
  </>
}

const tasks = [
  {name:'Q2 · softmax.ipynb',task:['Use your own working Softmax classifier. Save the initial weights and fix the sample order. Change only the learning rate. Record the objective after each of the first ten updates and measure validation accuracy at the same steps.',
        '使用你已跑通的 Softmax 分类器。保存初始权重，固定取样顺序，只改变学习率。记录前十次更新后的目标值，在相同步数比较验证准确率。']},
  {name:'Q3 / Q5',task:['Use two_layer_net.ipynb and FullyConnectedNets.ipynb once the gradients pass their checks. Fit a small fixed batch first. Then compare optimizers with fresh state for each run. Record batch size, rate, update count and validation score in your notes.',
        '在 two_layer_net.ipynb 和 FullyConnectedNets.ipynb 中，先通过梯度检查，再拟合一个固定的小批次。然后从全新的优化器状态开始每次对比。在笔记中记录批大小、学习率、更新次数和验证成绩。']},
] as const

function Practice({language}:LessonView) {
  useStudyItem('assignment',1,['Assignment 1','编程作业 1'],tasks.flatMap(t=>[t.name,...t.task]))
  const en=language==='en'
  return <>
    <Title language={language} text={['Assignment 1 · Run a controlled experiment','用一次对照实验练习调参']}/>
    <Parallel language={language} text={['Start with the independent CPU notebook. Run all three cells in order. You can complete the linear classifier experiment before L4. Return to the network exercises after learning backpropagation.',
      '先用本站独立编写的 CPU Notebook，按顺序运行三格。现在可以完成线性分类器实验。等学完 L4 的反向传播，再回到网络练习。']}/>
    <div className="code-controls">
      <NotebookButton book={book} en={en}/>
      <Resource href="https://colab.research.google.com/"><Code2/>{en?'Open Colab':'打开 Colab'}</Resource>
    </div>
    <section className="l4-board">
      <h3>{tasks[0].name} · {en?'Do now':'现在练习'}</h3>
      <Parallel language={language} text={tasks[0].task}/>
      <Hint label={en?'Hint · Different outcomes':'提示 · 怎么区分步长和正则项的影响'}>
        <Parallel language={language} text={['Check the two initial losses before taking a step. If both runs are stable, keep one rate fixed and vary regularization separately. Compare validation cross-entropy without adding the penalty.',
          '更新前先确认两个初始损失相同。若两组都稳定，选定一个学习率，另做一组只改变正则强度的实验。比较验证交叉熵时不加惩罚项。']}/>
      </Hint>
    </section>
    <section className="l4-board">
      <h3>{tasks[1].name} · {en?'After L4':'学完 L4 后再做'}</h3>
      <Parallel language={language} text={tasks[1].task}/>
      <Hint label={en?'Hint · First mismatch':'提示 · 第一步就对不上'}>
        <Parallel language={language} text={['Compare the incoming gradient, buffer initialization, step index, ε placement and decay convention. Match one coordinate by hand before looking at a long loss curve.',
          '核对传入梯度、缓冲量初值、步数从几开始、ε 放在哪里，以及衰减约定。先手算对一个坐标，再观察长程损失曲线。']}/>
      </Hint>
    </section>
    <div className="resources">
      <Resource href="https://cs231n.github.io/assignments2026/assignment1/"><FileText/>{en?'2026 handout & starter code':'2026 作业说明与代码包'}</Resource>
      <Resource href="https://cs231n.github.io/setup-instructions/"><BookOpen/>{en?'Setup guide':'环境指南'}</Resource>
    </div>
    <p className="guide">{en?'Mark L3 practice complete after the controlled comparison. Save Q3 and Q5 for L4.':'完成学习率对照实验后即可勾选本讲练习，Q3 和 Q5 留给 L4。'}</p>
  </>
}

export default function LectureThree(props:LessonView) {
  const {tab}=props
  return <div className="l4 l3">
    {tab==='concepts' && <Concepts {...props}/>}
    {tab==='visualizer' && <Lab {...props}/>}
    {tab==='assignment' && <Practice {...props}/>}
    {tab==='quiz' && <Test {...props}/>}
    {tab==='review' && <Review {...props}/>}
  </div>
}
