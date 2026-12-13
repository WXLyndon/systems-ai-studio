import { BookOpen, Code2, FileText } from 'lucide-react'
import { sections as l5 } from '../../content/cs231n/l5/sections'
import { sections as l6 } from '../../content/cs231n/l6/sections'
import { questions as q5, cards as c5 } from '../../content/cs231n/l5/practice'
import { questions as q6, cards as c6 } from '../../content/cs231n/l6/practice'
import { useMaterial, useStudyItem } from '../StudyItem'
import { steps, checks } from '../../content/cs231n/l6/workshop'
import { reviewNotebook } from '../../content/cs231n/resources'
import conv from '../../content/cs231n/l5/convolution.py?raw'
import arch from '../../content/cs231n/l6/architecture.py?raw'
import training from '../../content/cs231n/l6/workshop.py?raw'
import type { ChapterSection } from '../../content/cs231n/chapter'
import type { Pair } from '../../content/cs231n/lessons'
import type { LessonView } from '../Reader'
import { Parallel, Resource, Formula, compact } from '../lessonUI'
import { CodeCell, CodeDownloads, Guide, makeNotebook, Title } from '../Chapter'
import { Review, Test } from '../ChapterPractice'
import { Lab, labs } from './Labs'

function notes(section:ChapterSection) {
  return [...section.heading,...section.intro,...section.blocks.flatMap(b=>b.text),...section.tip].join('\n\n')
}
const codeSections = {5:[6,4,7],6:[2,6,7]}
const books = {
  5:makeNotebook('CS231n-L5-Convolution.ipynb','cs231n_l5.py',conv,i=>notes(l5[codeSections[5][i]])),
  6:makeNotebook('CS231n-L6-Architecture.ipynb','cs231n_l6.py',arch,i=>notes(l6[codeSections[6][i]])),
}
const workshop = makeNotebook('CS231n-PyTorch-Workshop.ipynb','cs231n_pytorch.py',training,i=>notes(steps[i]))

function assignmentLinks(en:boolean) {
  return <div className="resources">
    <Resource href="https://cs231n.github.io/assignments2026/assignment2/"><FileText/>{en?'2026 A2 & starter code':'2026 A2 说明与代码包'}</Resource>
    <Resource href="https://cs231n.github.io/setup-instructions/"><BookOpen/>{en?'Setup guide':'环境指南'}</Resource>
    <Resource href="https://colab.research.google.com/"><Code2/>{en?'Open Colab':'打开 Colab'}</Resource>
    <Resource href={reviewNotebook}><BookOpen/>Stanford · PyTorch Review</Resource>
  </div>
}

const tasks:Record<5|6,{name:string;task:Pair;hint:Pair}[]> = {
  5:[
    {name:'Q3 · ConvolutionalNetworks.ipynb',
      task:['Start with a single image and filter. Match the forward shape and a corner value, then check dx, dw and db separately with numerical gradients. Next verify pooling before stacking the layers.',
        '先用一张图与一个核。核对前向形状和角落的值，再分别用数值梯度检查 dx、dw、db。接着验证池化，最后再堆叠网络。'],
      hint:['If the center fails but corners match, inspect accumulation of overlapping windows. If only borders fail, draw the padded input and check the crop when padding is zero.',
        '如果角落正确而中心错误，检查重叠窗口的累加。如果只错边界，画出补零的输入，检查填充为零时的裁剪逻辑。']},
    {name:'Q4 · PyTorch.ipynb',
      task:['After L6, transfer the shape audit to the CIFAR-10 classifier. Record the tensor shape after each stage before starting a longer training run.',
        '学完 L6 后，把形状检查迁移到 CIFAR-10 分类器。先记录每个阶段的输出，再开始较长的训练。'],
      hint:['The first linear layer consumes the flattened feature width. Derive it from a single forward pass and keep the batch axis.',
        '第一个线性层接收展平后的特征宽度。用一次前向确认这个数字，并保留批维。']},
  ],
  6:[
    {name:'Q1 · BatchNormalization.ipynb',
      task:['Check per-feature means and variances with simple affine parameters, then test learned scale and shift. Compare training and test branches after updating running statistics.',
        '先用简单的仿射参数检查每个特征的均值和方差，再测试缩放与平移。更新运行统计量后，对比训练与测试两个分支。'],
      hint:['Read the assignment’s definition of momentum. Its coefficient may weight the old estimate, whereas PyTorch uses momentum for the new estimate.',
        '先读题目中 momentum 的定义。作业中的系数可能表示旧统计量的权重，PyTorch 的 momentum 则是新统计量的权重。']},
    {name:'Q2 · Dropout.ipynb',
      task:['Identify whether the assignment parameter means keep or drop probability. Check the output mean on many inputs, then compare the backward mask with the forward mask.',
        '先确认题目参数表示保留率还是丢弃率。用大量输入检查输出均值，再核对反向掩码与前向一致。'],
      hint:['Freeze randomness during a numerical gradient check. Compare test-mode outputs with the original inputs.',
        '数值梯度检查时先固定随机性。测试模式下要对照输出与原输入。']},
    {name:'Q4 · PyTorch.ipynb',
      task:['Complete the workshop first. On CIFAR-10, establish a baseline, then change one design decision per run. Compare validation accuracy with the same split and training budget.',
        '先完成专项实践。回到 CIFAR-10 后建立基线，每次只改一项设计。在相同划分和训练预算下比较验证准确率。'],
      hint:['Check BN buffers before and after validation, class-index dtype and optimizer parameters. Reserve the test split for a final estimate.',
        '检查验证前后的 BN 缓冲区、类别标签类型和优化器参数。测试集留给最后评估。']},
  ],
}

function Assignment({id,language}:{id:5|6;language:LessonView['language']}) {
  useStudyItem('assignment',id,['Assignment 2','编程作业 2'],tasks[id].flatMap(t=>[t.name,...t.task]))
  const en=language==='en'
  return <>
    <Title language={language} text={id===5?['A2 · Convolution and pooling','实现卷积与池化']:['A2 · Normalization and training','归一化与网络训练']}/>
    <Parallel language={language} text={id===5?
      ['Run the three independent example cells in order on CPU before starting Q3. Check the first output 3, the shared weight gradient 10 and the 1,562 parameters. Use your own Stanford copy for the assignment.',
        '先在 CPU 上顺序运行本站独立示例的三格，再做 Q3。核对首个输出 3、共享权重梯度 10、参数量 1,562。正式作业使用自己的 Stanford 副本。']:
      ['Run the three independent example cells on CPU. Verify the BN buffers, zero-residual shortcut and frozen backbone before beginning the assignment. Practice training a full model in the PyTorch workshop.',
        '在 CPU 上顺序运行本站独立示例的三格，核对 BN 缓冲区、零残差捷径和冻结的骨干，再做正式作业。完整训练循环放在 PyTorch 专项。']}/>
    <CodeDownloads book={books[id]} en={en}/>
    {assignmentLinks(en)}
    {tasks[id].map(t=><section key={t.name} className="l4-board">
      <h3>{t.name}</h3><Parallel language={language} text={t.task}/>
      <details><summary>{en?'Debugging hint':'调试提示'}</summary><Parallel language={language} text={t.hint}/></details>
    </section>)}
  </>
}

function Workshop({entry,language,patch,capture}:LessonView) {
  const en=language==='en'
  const index=entry.torchSection??0
  const section=steps[index], q=checks[index]
  useMaterial([...q.ask,...q.options].join('\n'))
  const progress=entry.torchKnown??[], answers=entry.torchAnswers??{}
  const done=progress.includes(index), correct=answers[index]===q.correct
  function jump(i:number) {
    patch({torchSection:i})
    document.querySelector('.torch-steps')?.scrollIntoView({block:'start'})
  }
  return <div className="workshop">
    <Title language={language} text={['PyTorch · Train a stripe classifier','PyTorch 专项 · 训练条纹分类器']}/>
    <Parallel language={language} text={['Run the five cells in order in your own notebook. Answer each check here and confirm the run yourself. Progress is separate from L6 assignments. No code or results are uploaded to the studio.',
      '在自己的 Notebook 中顺序运行五格。每步答对检查题，再手动确认运行结果。专项进度与 L6 作业分开记录，平台不接收运行代码或结果。']}/>
    <CodeDownloads en={en} book={workshop}/>
    {assignmentLinks(en)}
    <div className="torch-steps">
      <div className="row"><h3>{en?'CPU workshop':'CPU 实践'}</h3><span className="score">{progress.length} / {steps.length}</span></div>
      <div className="number-strip">{steps.map((s,i)=><button key={i} className={progress.includes(i)?'good':''}
        aria-current={index===i?'step':undefined} onClick={()=>jump(i)}>{i+1} · {compact(s.label,language)}</button>)}</div>
    </div>
    <Title language={language} text={section.heading}/>
    <Parallel text={section.intro} language={language}/>
    {section.blocks.map((b,i)=><div key={i} className="l4-block">
      {b.math && <Formula expression={b.math}/>}<Parallel text={b.text} language={language}/>
    </div>)}
    <CodeCell book={workshop} id={index} en={en}/>
    <div className="takeaway"><Parallel text={section.tip} language={language}/></div>
    <div className="l4-question">
      <Parallel language={language} text={q.ask}/>
      <div className="answers">{q.options.map((o,i)=><button key={o} disabled={done} aria-pressed={answers[index]===i}
        className={answers[index]===i?correct?'correct':'wrong':''}
        onClick={()=>patch({torchAnswers:{...answers,[index]:i}})}><span>{'ABC'[i]}</span>{o}</button>)}</div>
      {answers[index]!==undefined && <div className="explanation" role="status">
        <h3>{correct?(en?'Correct':'回答正确'):(en?'Try again':'再试一次')}</h3>
        <Parallel text={q.why} language={language}/>
      </div>}
    </div>
    <div className="code-controls">
      <button className={done?'finished':'primary'} disabled={!done&&!correct} aria-pressed={done}
        onClick={()=>patch({torchKnown:done?progress.filter(i=>i!==index):[...progress,index]})}>
        {done?(en?'Verified · Undo':'已验证 · 撤销'):(en?'I verified the output':'我已运行并核对结果')}</button>
      {index<steps.length-1 && <button className="secondary" onClick={()=>jump(index+1)}>{en?'Next step':'下一步'}</button>}
      <button className="excerpt" onClick={()=>capture(notes(section))}>{en?'Save to notes':'摘录到笔记'}</button>
    </div>
    {progress.length===steps.length && <p className="score">{en?'5/5 · Ready for A2 Q4.':'5/5 · 可以开始 A2 Q4 的 CIFAR-10 实践。'}</p>}
  </div>
}

export default function VisionChapter(props:LessonView) {
  const {lesson,language,entry,patch,tab}=props
  const id=lesson.id===5?5:6
  const en=language==='en'
  const sections=id===5?l5:l6
  const [first,second,third]=labs[id]
  const illustrations=id===5?[undefined,first,undefined,first,second,third]:[undefined,first,second,second,second,third]
  return <div className="l4 cnn">
    {tab==='concepts' && <Guide {...props} field={id===5?'l5Section':'l6Section'} sections={sections} illustration={idx=>{
      const Demo=illustrations[idx]
      return Demo && <Demo language={language}/>
    }} extra={idx=>{
      const cell=codeSections[id].indexOf(idx)
      return cell<0?null:<>
        <CodeDownloads book={books[id]} id={cell} en={en}/>
        <CodeCell book={books[id]} id={cell} en={en}/>
      </>
    }}/>}
    {tab==='visualizer' && <Lab id={id} language={language}/>}
    {tab==='assignment' && <>
      {id===6 && <div className="l4-switch workshop-switch">
        <button aria-pressed={!entry.torchOpen} onClick={()=>patch({torchOpen:false})}>{en?'L6 assignments':'L6 作业'}</button>
        <button aria-pressed={!!entry.torchOpen} onClick={()=>patch({torchOpen:true})}>{en?'PyTorch workshop':'PyTorch 专项实践'}</button>
      </div>}
      {id===6 && entry.torchOpen?<Workshop {...props}/>:<Assignment id={id} language={language}/>}
    </>}
    {tab==='quiz' && <Test {...props} field={id===5?'l5Answers':'l6Answers'} questions={id===5?q5:q6}/>}
    {tab==='review' && <Review {...props} field={id===5?'l5Known':'l6Known'} cards={id===5?c5:c6}/>}
  </div>
}
