import { useState } from 'react'
import { BookOpen, Code2, FileText } from 'lucide-react'
import type { Pair } from '../../content/cs231n/lessons'
import { sections } from '../../content/cs231n/l2/sections'
import python from '../../content/cs231n/l2/classification.py?raw'
import { Hint, CodeCell, CodeDownloads, makeNotebook, NotebookButton, Title } from '../Chapter'
import { path } from '../../content/cs231n/l2/path'
import { LectureGuide } from '../LectureGuide'
import { Review, Test } from '../ChapterPractice'
import { Classifier } from '../Classifier'
import { Formula, Parallel, Resource } from '../lessonUI'
import { useStudyItem } from '../StudyItem'
import type { LessonView } from '../Reader'
import { Neighbors, Scores, Temperature } from './Figures'
import { MatrixProduct } from './MatrixProduct'
import { TrainingLab } from './TrainingLab'
import { Decisions } from './Decisions'
import { FoundationsLink } from '../foundations/FoundationsLink'
import './lecture.css'

const book = makeNotebook('CS231n-L2-Classification.ipynb','cs231n_l2.py',python,i=>
  [i===0 && sections[9].intro, sections[9].blocks[i].text, i===2 && sections[9].tip]
    .filter(Boolean).flat().join('\n\n'))

function Concepts(props:LessonView) {
  const en=props.language==='en'
  const explore=(step:number)=><FoundationsLink language={props.language} openFoundations={props.openFoundations} step={step}/>
  return <LectureGuide view={props} path={path} sections={sections} application={<Decisions {...props}/>}
    detailIllustration={i=>i===5 && <Temperature en={en}/>} illustration={i=>{
    switch(i) {
      case 0: return <Classifier english={en}/>
      case 1: return <Neighbors en={en}/>
      case 3: return <MatrixProduct en={en}/>
      case 4: return <Classifier english={en} details/>
      case 5: return <Scores en={en} guided/>
      case 6: return <Scores en={en} guided lossMode/>
      case 9: return <CodeDownloads book={book} en={en}/>
    }
  }} afterBlock={(i,block)=>{
    if(i===6 && block===1) return <TrainingLab en={en}/>
    if(i===7 && block===3) return <MatrixProduct en={en} backward/>
    if(i===9) return <CodeCell book={book} id={block} en={en}/>
  }} extra={i=><>
    {i===3 && explore(1)}
    {i===5 && <>{explore(0)}{explore(2)}</>}
    {i===6 && <>{explore(4)}{explore(3)}</>}
    {i===2 && <Resource href="https://cs231n.github.io/classification/"><BookOpen/>Stanford · Image Classification</Resource>}
    {i===5 && <Resource href="https://cs231n.github.io/linear-classify/"><BookOpen/>Stanford · Linear Classification</Resource>}
    {i===8 && <Resource href="https://docs.pytorch.org/docs/2.11/generated/torch.logsumexp.html"><BookOpen/>PyTorch · logsumexp</Resource>}
    {i===9 && <Resource href="https://docs.pytorch.org/docs/2.11/generated/torch.nn.functional.cross_entropy.html"><BookOpen/>PyTorch · cross_entropy</Resource>}
  </>}/>
}

const prompts:Pair[] = [
  ['Start at the origin. Switch from L1 to L2 with k = 1. The path changes from city blocks to a straight line. Switch back to L1 and try k = 3. Each ring marks a voter. The background shows the local majority.',
    '从原点出发，保持 k = 1，把 L1 切到 L2。折线路径变成直线。再切回 L1，试试 k = 3。光圈表示参与投票的邻居，底色表示各处多数票的类别。'],
  ['Hold the point fixed. Vary the cat weight to rotate its boundaries, then vary the bias to shift them. The other two scores stay fixed. Their probabilities can still change because the denominator is shared.',
    '先固定白点。调猫的权重让边界旋转，再调偏置让边界平移。其余两个分数没有变化，概率却可能改变，因为分母是共享的。'],
  ['Divide each score by the temperature T before applying Softmax. At [2, 1, 0], try T = 0.5 and T = 2. Which makes the distribution sharper? Shift all logits by 1,000. Compare the shifted column and the probability bars before and after.',
    '先把每个分数除以温度 T，再算 Softmax。保持 [2, 1, 0]，分别试 T = 0.5 和 T = 2。哪个分布更集中？再将全部分数加 1,000，比较操作前后的平移结果与概率条。'],
  ['Keep the logits fixed. Change the target from cat to dog. The axes show target probability and loss. The marked point moves up the curve by 2 and the negative derivative moves to dog. Raise that score and watch how both the loss and its gradient magnitude fall.',
    '固定分数，把真实类别从猫换成狗。横轴是真实类别的概率，纵轴是损失。标记点沿曲线上移，损失增加 2，负梯度转移到狗所在的位置。提高狗的分数，观察损失与该项梯度的绝对值怎样下降。'],
  ['Train the same two photos as in section 07. Track the gradient signs and predict when the model will change its prediction for the second photo.',
    '用第 07 节的两张照片重做训练。这次看梯度的正负，预测第二张图什么时候改判。'],
]

function Lab({language}:LessonView) {
  const en=language==='en'
  const [mode,setMode]=useState(0)
  const prompt=<Parallel language={language} text={prompts[mode]}/>
  const names=[['k-NN','近邻投票'],['Linear','线性边界'],['Softmax','Softmax'],['Loss & grad','损失与梯度'],['Train','逐步训练']] as const
  useStudyItem('lab',mode,names[mode],prompts[mode])
  return <>
    <div className="lab-modes">
      {names.map((name,i)=>
        <button key={i} aria-pressed={mode===i} onClick={()=>setMode(i)}>{name[en?0:1]}</button>)}
    </div>
    {mode===0 && <Neighbors en={en}/>}
    {mode===1 && <Classifier english={en} details/>}
    {(mode===2 || mode===3) && <Scores key={mode} en={en} lossMode={mode===3}/>}
    {mode===4?<TrainingLab en={en}>{prompt}</TrainingLab>:prompt}
    {mode===1 && <Formula expression={String.raw`s_{\rm cat}=w_1 x_1+0.8x_2+b`}/>}
    {mode===2 && <Formula expression={String.raw`p_i=\frac{\exp((s_i-\max s)/T)}{\sum_j\exp((s_j-\max s)/T)}`}/>}
    {mode===3 && <Formula expression={String.raw`\ell=-\log p_y,\quad \nabla_s\ell=p-\operatorname{onehot}(y)`}/>}
  </>
}

const tasks = [
  {name:'Q1 · knn.ipynb',task:['Start with a tiny slice. Compare loop-based distances with a matrix calculation. Check that rows correspond to queries and columns to training samples. Use validation folds to choose k.',
        '先取一小批数据，对比循环与矩阵计算的距离。每行应对应一个查询，每列对应一个训练样本。用验证折选择 k。']},
  {name:'Q2 · softmax.ipynb',task:['First disable regularization. Compare the loop and vectorized losses and gradients on the same data. Verify row sums, check a central difference, then restore the penalty using the coefficient in your starter code.',
        '先关掉正则项。在同一批数据上比较循环版和向量化版的损失、梯度。检查概率与分数梯度的行和，做一次中心差分，再按作业代码中的系数恢复正则项。']},
] as const

function Practice({language}:LessonView) {
  useStudyItem('assignment',1,['Assignment 1','编程作业 1'],tasks.flatMap(t=>[t.name,...t.task]))
  const en=language==='en'
  return <>
    <Title text={['Assignment 1 · k-NN & Softmax','先练向量化，再手写分类器']} language={language}/>
    <Parallel language={language} text={['Upload this independent two-sample notebook to Colab and run the three cells in order on CPU. Compare the mean loss and a single derivative before moving to your own copy of the Stanford assignment.',
      '把本站独立编写的双样本 Notebook 上传至 Colab，在 CPU 上依次运行三个单元格。先核对平均损失和一个权重梯度，再打开自己的 Stanford 作业副本。']}/>
    <div className="code-controls">
      <NotebookButton book={book} en={en}/>
      <Resource href="https://colab.research.google.com/"><Code2/>{en?'Open Colab':'打开 Colab'}</Resource>
    </div>
    <div className="row metrics"><span>loss ≈ 0.907606</span><span>dW[1, 0] ≈ −0.212395</span></div>
    <section className="l4-board">
      <h3>{tasks[0].name} · {en?'Selected practice':'选做向量化部分'}</h3>
      <Parallel language={language} text={tasks[0].task}/>
      <Hint label={en?'Hint · Pairwise distances':'提示 · 如何减少中间数组'}>
        <Formula expression={String.raw`\|x-z\|_2^2=\|x\|^2+\|z\|^2-2x^\mathsf{T}z`}/>
        <Parallel language={language} text={['Use two norm vectors and a matrix product to avoid a queries × training × features array. Inspect small negative squared distances for roundoff before taking a square root.',
          '用两个范数向量和一次矩阵乘法，避免构造「查询数 × 训练数 × 特征数」的数组。开方前检查微小负数是否来自舍入误差。']}/>
      </Hint>
    </section>
    <section className="l4-board">
      <h3>{tasks[1].name} · {en?'Core exercise':'重点练习'}</h3>
      <Parallel language={language} text={tasks[1].task}/>
      <Hint label={en?'Hint · Loss is infinite':'提示 · 损失变成无穷大'}>
        <Parallel language={language} text={['Subtract a per-row maximum and work in log space. Offset different rows by +1000 and −1000. Both their losses and gradients should stay unchanged.',
          '逐行减最大值，在对数空间计算。给不同行分别加 1000 和减 1000，损失和梯度都应保持不变。']}/>
      </Hint>
      <Hint label={en?'Hint · Gradients disagree':'提示 · 梯度对不上'}>
        <Parallel language={language} text={['Check G before dW. Each row of G sums to zero. If every element differs by a factor of N, inspect the mean. If the mismatch appears only with regularization, differentiate the exact penalty again.',
          '先比较 G 再看 dW。G 每行之和应为零。整体相差 N 倍时检查是否漏除或重复除以 N。若仅开启正则后出现误差，重新对照实际的惩罚项求导。']}/>
      </Hint>
    </section>
    <div className="resources">
      <Resource href="https://cs231n.github.io/assignments2026/assignment1/"><FileText/>{en?'2026 handout & starter code':'2026 作业说明与代码包'}</Resource>
      <Resource href="https://cs231n.github.io/setup-instructions/"><BookOpen/>{en?'Setup guide':'环境指南'}</Resource>
    </div>
    <p className="guide">{en?'Use the topic names if your assignment year differs. Mark the exercise complete here after checking your results.':'不同年份按题目主题对应。核对结果后，回到这里手动标记练习完成。'}</p>
  </>
}

export default function LectureTwo(props:LessonView) {
  const {tab}=props
  return <div className="l4 l2">
    {tab==='concepts' && <Concepts {...props}/>}
    {tab==='visualizer' && <Lab {...props}/>}
    {tab==='assignment' && <Practice {...props}/>}
    {tab==='quiz' && <Test {...props}/>}
    {tab==='review' && <Review {...props}/>}
  </div>
}
