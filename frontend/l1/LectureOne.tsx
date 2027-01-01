import { BookOpen, Code2 } from 'lucide-react'
import type { Pair } from '../../content/cs231n/lessons'
import { readings } from '../../content/cs231n/resources'
import { sections } from '../../content/cs231n/l1/sections'
import { path } from '../../content/cs231n/l1/path'
import python from '../../content/cs231n/l1/pixels.py?raw'
import type { LessonView } from '../Reader'
import { CodeCell, CodeDownloads, Title, makeNotebook } from '../Chapter'
import { LectureGuide } from '../LectureGuide'
import { PredictPixel } from './PredictPixel'
import { Review, Test } from '../ChapterPractice'
import { useStudyItem } from '../StudyItem'
import { compact, Parallel, Resource } from '../lessonUI'
import { Broadcast, Lab, Pixels, usePixelState } from './Pixels'
import './lecture.css'

const tasks:Pair[] = [
  ['Read the top left green value before and after scaling. Predict both the shape and the range before running this cell.',
    '先预测形状和取值范围，再运行第一格，比较左上角绿色分量在缩放前后的值。'],
  ['Find 48 in both printed rows. Compare transpose with a direct reshape at [0, 0, 0, 1]. Change n to 4 and check which dimensions change.',
    '在打印的两行里分别找到 48。比较换轴和直接 reshape 在 [0, 0, 0, 1] 处的值。把 n 改为 4，检查哪些维度会变。'],
  ['Predict both class scores by hand. Compare a class bias with a row bias. The final example deliberately catches a shape mismatch when a third sample is added.',
    '手算两个类别的分数，对比按类别和按样本加偏置的差别。最后加入第三个样本，代码会捕获一次预期的形状错误。'],
]
const book = makeNotebook('CS231n-L1-Pixels.ipynb','cs231n_l1.py',python,i=>tasks[i].join('\n\n'))

const outputs:Pair[] = [['Classification','图像分类'],['Detection','目标检测'],['Semantic segmentation','语义分割']]
const captions:Pair[] = [['Car present','有车'],['Two boxes','两个框'],['Car pixels','汽车像素']]

function Street({language}:Pick<LessonView,'language'>) {
  return <div className="vision-tasks">
    {outputs.map((label,i)=><figure key={i}>
      <svg viewBox="0 0 200 106" aria-hidden="true">
        <rect width="200" height="106" fill={i===2?'#101620':'#283d57'}/>
        {i!==2 && <>
          <circle cx="146" cy="31" r="17" fill="#ffd1a0"/>
          <path fill="#405972" d="M0 24H24V40H36V28H52V13H73V49H90V36H115V52H143V40H167V23H184V48H200V76H0Z"/>
          <path fill="#233247" d="M0 51H15V33H38V58H65V42H88V31H106V47H122V59H159V49H180V36H200V80H0Z"/>
          <path stroke="#ffd8aa" strokeWidth="3" strokeDasharray="3 6" d="M58 22h12M58 30h12M20 42h16M93 41h12M165 56h10"/>
          <path fill="#101620" d="M0 70H200V106H0Z"/>
          <path stroke="#8394ad" strokeWidth="2" strokeDasharray="16 12" d="M0 94h200"/>
        </>}
        {['#ff9965','#66c4ea'].map((paint,j)=><g key={paint} transform={'translate('+(j?112:15)+' 45)'}>
          <path fill={i===2?'#5fdfb4':paint} d="M2 20L12 17L23 5Q25 3 29 3H45L58 16L72 19Q76 20 76 25V31H2Z"/>
          {i!==2 && <path fill="#172538" d="M18 16L27 6H34V16ZM37 6H44L53 16H37Z"/>}
          {[17,60].map(x=><circle key={x} cx={x} cy="31" r="6" fill={i===2?'#5fdfb4':'#101620'} stroke={i===2?'none':paint}/>)}
          {i===1 && <rect x="-2" y="-1" width="82" height="42" fill="none" stroke="#71ffd7" rx="2"/>}
        </g>)}
      </svg>
      <figcaption>{compact(label,language)}<span>{compact(captions[i],language)}</span></figcaption>
    </figure>)}
  </div>
}

function Practice({language}:LessonView) {
  const en=language==='en'
  const title:Pair=['NumPy warm-up · From pixels to scores','NumPy 热身 · 从像素到分数']
  useStudyItem('assignment',0,title,tasks.flat())
  const [href,label]=readings[1][0]
  return <>
    <Title text={title} language={language}/>
    <Parallel language={language} text={['Upload the notebook to Colab and run all three cells in order on CPU. This independent exercise uses the original four pixels. Continue with k-NN in L2 for Assignment 1, Q1.',
      '将 Notebook 上传到 Colab，在 CPU 上顺序运行三格。这份独立练习使用小图最初的四个像素。官方作业 A1 Q1 的 k-NN 练习放在 L2。']}/>
    <CodeDownloads book={book} en={en}/>
    <div className="resources">
      <Resource href="https://colab.research.google.com/"><Code2/>{en?'Open Colab':'打开 Colab'}</Resource>
      <Resource href={href}><BookOpen/>{compact(label,language)}</Resource>
    </div>
    {tasks.map((text,i)=><section className="pixel-exercise" key={i}>
      <Parallel language={language} text={text}/>
      <CodeCell book={book} id={i} en={en}/>
    </section>)}
    <div className="takeaway">
      <h3>{en?'Check your results':'核对结果'}</h3>
      <Parallel language={language} text={['The red value moves from index 3 to 1. Both arrays have 16 rows of 12 values. Class scores are [[245, 138], [38, 206]]. Both bias choices give predictions [0, 1] here. Compare the scores themselves to catch the mistake.',
        '红色分量从下标 3 移到 1。两种布局都得到 16 行，每行 12 个值。正确分数为 [[245, 138], [38, 206]]。两种偏置写法在这里都预测 [0, 1]，要比较分数本身才能发现差别。']}/>
    </div>
  </>
}

export default function LectureOne(props:LessonView) {
  const {language,tab}=props
  const pixels=usePixelState()
  const en=language==='en'
  return <div className="l4 l1">
    {tab==='concepts' && <LectureGuide view={props} path={path} sections={sections} illustration={i=>{
      if (i===0) return <Street language={language}/>
      if (i===1 || i===2) return <Pixels state={pixels} mode={i-1} en={en}/>
      if (i===3) return <PredictPixel en={en}/>
      if (i===4) return <Broadcast en={en}/>
    }} extra={i=><>
      {i===0 && <Resource href="https://papers.nips.cc/paper_files/paper/2012/hash/c399862d3b9d6b76c8436e924a68c45b-Abstract.html"><BookOpen/>AlexNet · NeurIPS 2012</Resource>}
      {i===4 && <>
        <Resource href="https://numpy.org/doc/stable/user/basics.broadcasting.html"><BookOpen/>{en?'NumPy broadcasting':'NumPy 广播规则'}</Resource>
        <button className="secondary reveal" onClick={()=>props.go('assignment')}><Code2/>{en?'Try the three cells':'去运行三个单元格'}</button>
      </>}
    </>}/>}
    {tab==='visualizer' && <Lab {...props}/>}
    {tab==='assignment' && <Practice {...props}/>}
    {tab==='quiz' && <Test {...props}/>}
    {tab==='review' && <Review {...props}/>}
  </div>
}
