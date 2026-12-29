import { useState } from 'react'
import { BookOpen, Code2, Download, FileText } from 'lucide-react'
import { starter } from '../starter'
import { Switch } from '../StudyChapter'
import { download } from '../Notes'
import { sections as l5, reference as reference5 } from '../../content/cs231n/l5/sections'
import { sections as l6, reference as reference6 } from '../../content/cs231n/l6/sections'
import { Workshop, notes } from '../Workshop'
import { useStudyItem } from '../StudyItem'
import { steps, checks } from '../../content/cs231n/l6/workshop'
import { reviewNotebook } from '../../content/cs231n/resources'
import conv from '../../content/cs231n/l5/convolution.py?raw'
import arch from '../../content/cs231n/l6/architecture.py?raw'
import training from '../../content/cs231n/l6/workshop.py?raw'
import type { Pair } from '../../content/cs231n/lessons'
import type { LessonView } from '../Reader'
import { Parallel, Resource } from '../lessonUI'
import { CodeCell, CodeDownloads, NotebookButton, makeNotebook, Title } from '../Chapter'
import { Review, Test } from '../ChapterPractice'
import { path as path5 } from '../../content/cs231n/l5/path'
import { path as path6 } from '../../content/cs231n/l6/path'
import { LectureGuide } from '../LectureGuide'
import { Features, Channels, Shapes, Transfer } from './Examples'
import { Lab, labs } from './Labs'
import { ErrorAnalysis } from './ErrorAnalysis'

const codeSections = {5:[6,4,7],6:[2,6,7,8,9]}
const books = {
  5:makeNotebook('CS231n-L5-Convolution.ipynb','cs231n_l5.py',conv,i=>notes(reference5[codeSections[5][i]])),
  6:makeNotebook('CS231n-L6-Architecture.ipynb','cs231n_l6.py',arch,i=>notes(reference6[codeSections[6][i]],true)),
}
const workshop = makeNotebook('CS231n-PyTorch-Workshop.ipynb','cs231n_pytorch.py',training,i=>notes(steps[i],true))
const exercise = makeNotebook('CS231n-PyTorch-Exercise.ipynb','pytorch_exercise.py',starter(training),i=>{
  const intro=i===0?'Replace each TODO and its exception before running the cell.\n\n运行每格前替换其中的 TODO 和对应的异常。\n\n':''
  return intro+notes(steps[i],true)
})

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
      task:['Check per-feature means and variances, then test learned scale and shift. Compare training and test branches after updating running statistics. Check dx, dγ and dβ separately with central differences as in cell 4.',
        '检查每个特征的均值和方差，再测试缩放与平移。更新运行统计量后，对比训练与测试两个分支。参照第 4 格用中心差分分别检查 dx、dγ 和 dβ。'],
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
      ['Run the three independent example cells in order on CPU before starting Q3. Check the first output 3, the shared weight gradient 10, the center input gradient −6 at S = 1, P = 0 with dY = j − i and the 1,562 parameters. Use your own Stanford copy for the assignment.',
        '先在 CPU 上顺序运行本站独立示例的三格，再做 Q3。核对首个输出 3、共享权重梯度 10、S = 1、P = 0、dY = j − i 时的中心输入梯度 −6、参数量 1,562。正式作业使用自己的 Stanford 副本。']:
      ['Run the five example cells on CPU. Check BN buffers, the shortcut, frozen backbone, normalization gradients and dropout before beginning the assignment. Practice training a full model in the PyTorch workshop.',
        '在 CPU 上顺序运行本站独立示例的五格，核对 BN 缓冲区、零残差捷径、冻结的骨干、归一化梯度和 Dropout，再做正式作业。完整训练循环放在 PyTorch 专项。']}/>
    <CodeDownloads book={books[id]} en={en}/>
    {assignmentLinks(en)}
    {tasks[id].map(t=><section key={t.name} className="l4-board">
      <h3>{t.name}</h3><Parallel language={language} text={t.task}/>
      <details><summary>{en?'Debugging hint':'调试提示'}</summary><Parallel language={language} text={t.hint}/></details>
    </section>)}
    {id===6 && <ErrorAnalysis language={language}/>}
  </>
}

function TorchCell({index,en}:{index:number;en:boolean}) {
  const [mode,setMode]=useState(0)
  return <>
    <Switch choices={en?['Exercise · TODO','Reference']:['练习 · TODO','参考实现']} index={mode} set={setMode}/>
    <CodeCell key={mode} id={index} en={en} book={mode?workshop:exercise} exercise={!mode}/>
  </>
}

export function TorchWorkshop(props:LessonView) {
  const {language}=props
  const en=language==='en'
  return <div className="cnn"><Workshop {...props} steps={steps} checks={checks}
    finish={['Ready for A2 Q4.','可以开始 A2 Q4 的 CIFAR-10 实践。']}
    activity={i=><TorchCell index={i} en={en}/>}>
    <Title language={language} text={['PyTorch · Train a stripe classifier','PyTorch 专项 · 训练条纹分类器']}/>
    <Parallel language={language} text={['Replace all 10 TODOs and their exceptions in the exercise. Run the seven cells in order. Check the reference separately. Answer each question here and confirm the run yourself. Progress is separate from L6 assignments. No code or results are uploaded to the studio.',
      '在练习版中替换 10 处 TODO 和对应的异常，顺序运行七格。参考版可单独运行对照。每步答对检查题，再手动确认运行结果。专项进度与 L6 作业分开记录，平台不接收运行代码或结果。']}/>
    <div className="code-controls">
      <NotebookButton book={exercise} en={en} label={en?'Exercise Notebook':'练习版 Notebook'}/>
      <NotebookButton book={workshop} en={en} label={en?'Reference Notebook':'参考版 Notebook'}/>
      <button className="secondary" onClick={()=>download(workshop.script,workshop.python)}><Download/>{en?'Reference .py':'参考代码 .py'}</button>
    </div>
    {assignmentLinks(en)}
  </Workshop></div>
}

export default function VisionChapter(props:LessonView) {
  const {lesson,language,tab}=props
  const id=lesson.id===5?5:6
  const en=language==='en'
  const sections=id===5?l5:l6
  const [Window,Pool,Field,InputGradient]=labs[5]
  const [Cost,Norm,Skip,Backward,Dropout]=labs[6]
  function illustration(index:number) {
    if(id===5) switch(index) {
      case 0:return <Features language={language}/>
      case 1:return <Window language={language} focus="filter"/>
      case 2:return <Channels language={language}/>
      case 3:return <Window language={language} focus="shape"/>
      case 4:return <Pool language={language} focus="pool"/>
      case 5:return <Field language={language} focus="field"/>
      case 6:return <InputGradient language={language}/>
      case 7:return <Shapes language={language}/>
    }
    if(id===6) switch(index) {
      case 1:return <Cost language={language}/>
      case 2:return <Norm language={language} focus="batch"/>
      case 3:return <Norm language={language} focus="modes"/>
      case 4:return <Norm language={language}/>
      case 5:return <Skip language={language} focus="skip"/>
      case 7:return <Transfer language={language}/>
      case 8:return <Backward language={language}/>
      case 9:return <Dropout language={language} focus="mask"/>
    }
  }
  function code(index:number) {
    const cell=codeSections[id].indexOf(index)
    return cell<0?null:<>
      <CodeDownloads book={books[id]} id={cell} en={en}/>
      <CodeCell book={books[id]} id={cell} en={en}/>
    </>
  }
  return <div className="l4 cnn">
    {tab==='concepts' && <LectureGuide view={props} sections={sections} path={id===5?path5:path6}
      illustration={illustration} extra={i=>sections[i].optional && code(i)}
      detailIllustration={code}/>}
    {tab==='visualizer' && <Lab id={id} language={language}/>}
    {tab==='assignment' && <Assignment id={id} language={language}/>}
    {tab==='quiz' && <Test {...props}/>}
    {tab==='review' && <Review {...props}/>}
  </div>
}
