import { useState } from 'react'
import { BookOpen, Code2, Download, FileText } from 'lucide-react'
import { starter } from '../starter'
import { Switch } from '../StudyChapter'
import { download } from '../Notes'
import { sections as l5, reference as reference5 } from '../../content/cs231n/l5/sections'
import { sections as l6, reference as reference6 } from '../../content/cs231n/l6/sections'
import { Workshop, notes } from '../Workshop'
import { useDynamicExample, useStudyItem } from '../StudyItem'
import { basics, walkthrough } from '../../content/cs231n/l6/firstRun'
import firstRun from '../../content/cs231n/l6/first_run.py?raw'
import { steps, checks } from '../../content/cs231n/l6/workshop'
import { reviewNotebook } from '../../content/cs231n/resources'
import conv from '../../content/cs231n/l5/convolution.py?raw'
import arch from '../../content/cs231n/l6/architecture.py?raw'
import training from '../../content/cs231n/l6/workshop.py?raw'
import type { Pair } from '../../content/cs231n/lessons'
import type { LessonView } from '../Reader'
import { Parallel, Resource } from '../lessonUI'
import { Hint, CodeCell, CodeDownloads, NotebookButton, makeNotebook, Title } from '../Chapter'
import { Review, Test } from '../ChapterPractice'
import { path as path5 } from '../../content/cs231n/l5/path'
import { path as path6 } from '../../content/cs231n/l6/path'
import { LectureGuide } from '../LectureGuide'
import { Features, Channels, Shapes, Transfer, Architectures, LayerOrder } from './Examples'
import { Lab, labs } from './Labs'
import { CifarPractice } from './CifarPractice'
import { ErrorAnalysis } from './ErrorAnalysis'

const codeSections = {5:[6,4,7],6:[2,6,7,8,9]}
const books = {
  5:makeNotebook('CS231n-L5-Convolution.ipynb','cs231n_l5.py',conv,i=>notes(reference5[codeSections[5][i]],true)),
  6:makeNotebook('CS231n-L6-Architecture.ipynb','cs231n_l6.py',arch,i=>notes(reference6[codeSections[6][i]],true)),
}
const workshop = makeNotebook('CS231n-PyTorch-Workshop.ipynb','cs231n_pytorch.py',training,i=>notes(steps[i],true))
const continuation=makeNotebook('CS231n-PyTorch-Resume.ipynb','resume.py',
  training.slice(0,training.indexOf('# %% Restore and compare'))+
  starter(training.slice(training.indexOf('# %% Restore and compare'))),i=>i<4?
    'Setup only · Run every cell in this step, including the checks. / 仅准备环境，按顺序运行本步所有格，包括自动检查。':notes(steps[i],true))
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
      task:['Start with the four basic steps. On CIFAR-10, establish a baseline, then change one design decision per run. Compare validation accuracy with the same split and training budget.',
        '先完成 PyTorch 基础四步。回到 CIFAR-10 后建立基线，每次只改一项设计。在相同划分和训练预算下比较验证准确率。'],
      hint:['Check BN buffers before and after validation, class-index dtype and optimizer parameters. Reserve the test split for a final estimate.',
        '检查验证前后的 BN 缓冲区、类别标签类型和优化器参数。测试集留给最后评估。']},
  ],
}

function Assignment({id,language,capture,workshop}:{id:5|6}&Pick<LessonView,'language'|'capture'|'workshop'>) {
  const [more,setMore]=useState(false)
  const extra=useDynamicExample(more?tasks[id].flatMap(t=>[t.name,...t.task]).join('\n'):undefined)
  useStudyItem('assignment',id,id===5?['Assignment 2','编程作业 2']:['Q4 · CIFAR-10','Q4 · CIFAR-10 对照实验'],
    id===5?tasks[id].flatMap(t=>[t.name,...t.task]):[
      'Implement a CNN, an update and validation. Compare A and B at minimum validation CE, changing only train-time flips.',
      '独立写小网络、训练和验证。按最低验证交叉熵比较 A、B 两组，只改变训练时的随机水平翻转。'])
  const en=language==='en'
  const assignments=<>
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
      <Hint label={en?'Debugging hint':'调试提示'}><Parallel language={language} text={t.hint}/></Hint>
    </section>)}
  </>
  if(id===5) return assignments
  return <>
    <CifarPractice language={language} capture={capture} workshop={workshop}/>
    <ErrorAnalysis language={language}/>
    <details className="l4-board" data-example={extra} onToggle={e=>setMore(e.currentTarget.open)}>
      <summary>{en?'Optional · Architecture notebook and official A2 tasks':'选学 · 架构示例与官方 A2 作业'}</summary>
      {assignments}
    </details>
  </>
}

const first = makeNotebook('CS231n-PyTorch-First-Run.ipynb','first_run.py',firstRun,i=>
  [notes(basics[i]),...walkthrough[i].map(t=>t.explain.join('\n\n'))].join('\n\n'))
const practice = makeNotebook('CS231n-PyTorch-Practice.ipynb','practice.py',starter(firstRun),i=>
  'Replace each TODO and its exception. / 替换 TODO 和对应的异常。\n\n'+notes(basics[i]))

function Trace({index,language}:{index:number;language:LessonView['language']}) {
  const [active,setActive]=useState(0)
  const lines=first.cells[index].source.split('\n').map(s=>s.trim())
  const trace=walkthrough[index]
  const code=trace.map(t=>lines.find(s=>s.startsWith(t.line)))
  const explanation=trace[active].explain
  const example=useDynamicExample(['Active line · '+code[active],...explanation,...code].join('\n'),undefined,'trace')
  return <div className="torch-trace" data-example={example}>
    {index===0 && <div className="stripe-samples" aria-hidden="true">
      {[0,1].map(label=><span key={label}>
        <svg viewBox="0 0 80 80">
          {Array.from({length:64},(_,i)=>{
            const x=i%8, y=Math.floor(i/8), pos=label?y:x
            return <rect key={i} x={x*10} y={y*10} width={9} height={9} rx={1.5}
              fill={pos===3 || pos===4?'var(--mint)':'#353d49'}/>
          })}
        </svg>y = {label}
      </span>)}
    </div>}
    <p className="eyebrow">{language==='en'?'Select a key line to trace its effect':'点一行，看看这一步改变了什么'}</p>
    {code.map((line,i)=><button key={i} aria-pressed={active===i} onClick={()=>setActive(i)}>
      <span>{i+1}</span><code>{line}</code>
    </button>)}
    <div aria-live="polite"><Parallel language={language} text={explanation}/></div>
  </div>
}

function FirstCell({index,language}:{index:number;language:LessonView['language']}) {
  const [mode,setMode]=useState(0)
  const en=language==='en', step=basics[index]
  useStudyItem('assignment',index,step.heading,[...step.intro,...step.tip])
  return <div className="cnn-demo">
    <Switch choices={en?['Key lines','Try · TODO','Full step']:['逐行读','自己写 · TODO','完整代码']} index={mode} set={setMode}/>
    {mode===0?<Trace index={index} language={language}/>:
      <CodeCell key={mode} id={index} en={en} book={mode===1?practice:first} exercise={mode===1}/>}
  </div>
}

function TorchCell({index,en}:{index:number;en:boolean}) {
  const [mode,setMode]=useState(0)
  return <>
    <Switch choices={en?['Exercise · TODO','Reference']:['练习 · TODO','参考实现']} index={mode} set={setMode}/>
    <CodeCell key={mode} id={index} en={en} book={mode?workshop:exercise} exercise={!mode}/>
  </>
}

export function TorchWorkshop(props:LessonView) {
  const {language,progress}=props
  const en=language==='en'
  const advanced=(progress.section??0)>=basics.length
  const full=advanced || !!props.position.torchExtended
  const reference=full?workshop:first
  function switchPath(i:number) {
    if(!!i===full) return
    const other=props.position.torchOther??(advanced?0:progress.section??0)
    props.patchProgress({section:!i && other>=basics.length?0:other},
      {torchExtended:!!i,torchOther:progress.section??0})
  }
  return <div className="cnn"><Workshop {...props} steps={full?steps:basics} checks={checks}
    patchProgress={(changes,position)=>props.patchProgress(changes,
      changes.section===undefined?position:{...position,torchExtended:full})}
    finish={['Ready for the CIFAR-10 comparison.','可以开始 CIFAR-10 对照实验了。']}
    activity={i=>full?<TorchCell index={i} en={en}/>:<FirstCell index={i} language={language}/>}>
    <Title language={language} text={['PyTorch · Train a stripe classifier','PyTorch 专项 · 训练条纹分类器']}/>
    <Switch choices={en?['First four steps','Optional · All seven']:['基础四步','选学 · 完整七步']} index={Number(full)} set={switchPath}/>
    {!full?<Parallel language={language} text={['Run all four steps on CPU, including folded checks. Then close the example and replace the five TODOs and their exceptions. Verify each output yourself. Both versions share these four checks. Steps 5–7 are optional.',
      '在 CPU 上顺序跑通四步。折叠的自动检查也要运行，无需手写。关掉示例，自己填练习版的 5 处 TODO，替换对应异常。核对输出再确认，两版共用前四步检查记录，第 5–7 步选学。']}/>:
    <Parallel language={language} text={['Already did the basics? Choose Continue and run 1–4 as setup. For the full exercise replace all 10 TODOs and exceptions. Run all seven steps in order, including the checks. Check the reference separately. Answer each question here and confirm the run yourself. Progress is separate from L6 assignments. No code or results are uploaded to the studio.',
      '学过基础四步可选「接着练」，前四步直接运行准备环境。完整练习版需替换 10 处 TODO 和对应异常，顺序运行七步，包括自动检查。参考版可单独运行对照。每步答对检查题，再手动确认运行结果。专项进度与 L6 作业分开记录，平台不接收运行代码或结果。']}/>}
    <div className="code-controls">
      {!full && <NotebookButton book={first} en={en} label={en?'Run first · Notebook':'先跑示例 Notebook'}/>}
      <NotebookButton book={full?exercise:practice} en={en} label={en?'Exercise Notebook':'练习版 Notebook'}/>
      {full && <NotebookButton book={continuation} en={en} label={en?'Continue · Run 1–4, practice 5–7':'接着练 · 直跑 1–4，练 5–7'}/>}
      {full && <NotebookButton book={workshop} en={en} label={en?'Reference Notebook':'参考版 Notebook'}/>}
      <button className="secondary" onClick={()=>download(reference.script,reference.python)}><Download/>{en?'Reference .py':'参考代码 .py'}</button>
    </div>
    {full && assignmentLinks(en)}
  </Workshop>
  {!full && basics.every((_,i)=>progress.known?.includes(i)) &&
    <button className="primary" onClick={()=>props.go('assignment')}>{en?'Train on CIFAR-10 →':'进入 CIFAR-10 对照实验 →'}</button>}
  </div>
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
      case 0:return <Architectures language={language}/>
      case 1:return <Cost language={language}/>
      case 2:return <Norm language={language} focus="batch"/>
      case 3:return <Norm language={language} focus="modes"/>
      case 4:return <Norm language={language} focus="layer"/>
      case 5:return <Skip language={language} focus="skip"/>
      case 7:return <Transfer language={language}/>
      case 8:return <Backward language={language}/>
      case 9:return <><Dropout language={language} focus="mask"/><LayerOrder language={language}/></>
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
    {tab==='assignment' && <Assignment id={id} language={language} capture={props.capture} workshop={props.workshop}/>}
    {tab==='quiz' && <Test {...props}/>}
    {tab==='review' && <Review {...props}/>}
  </div>
}
