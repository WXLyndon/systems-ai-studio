import { useState } from 'react'
import analysis from '../../content/cs231n/l6/errors.py?raw'
import type { Pair } from '../../content/cs231n/lessons'
import { CodeCell, makeNotebook, NotebookButton } from '../Chapter'
import type { Language } from '../journal'
import { Parallel } from '../lessonUI'
import { Switch } from '../StudyChapter'
import { useDynamicExample } from '../StudyItem'
import { classReport } from './model'

const counts=[[8,2,0],[1,5,2],[0,1,3]]
const {byRow,byColumn,metrics,accuracy,macroF1}=classReport(counts)
const views=[counts,byRow,byColumn]
const intro:Pair=[
  'Start with 22 simulated examples from three classes. Rows give true labels and columns give predictions. Follow the cat → dog cell as you change the denominator.',
  '先用三类共 22 个模拟样本手算。行是真实类别，列是预测类别。切换分母，看看「猫 → 狗」这一格怎么读。',
]
const readings:Pair[]=[
  ['Two cats were classified as dogs. Only one dog was classified as a cat.','有 2 张猫被判成狗，反过来有 1 张狗被判成猫。'],
  ['Of 10 cats, 2 were called dogs (20%). The diagonal gives recall.','10 张猫中有 2 张被判成狗，占 20%。此时对角线是各类召回率。'],
  ['Of 8 images called dogs, 2 were cats (25%). The diagonal gives precision.','被判成狗的 8 张图中有 2 张是猫，占 25%。此时对角线是各类精确率。'],
]
const examples:Pair[]=[
  ['Row 8 · Cat → dog at 98%. Inspect the label and the input after preprocessing. High confidence alone cannot identify the cause.',
    '第 8 号 · 猫 → 狗，置信度 98%。先核对标签和预处理后的图。仅凭高置信度还不能判断原因。'],
  ['Row 18 · Bird → dog. Dog 39%, bird 32%. Inspect the features that distinguish them. Count all errors before deciding which pair to tackle.',
    '第 18 号 · 鸟 → 狗。狗 39%，鸟 32%，先对照图中能区分两者的线索。要决定优先改哪一类，仍要统计全部错例。'],
]
const scoring:Pair=[
  'For cats, precision P = 8/9, recall R = 8/10 and F1 = 2TP/(row total + column total) = 16/19. Set undefined ratios to zero here. Macro-F1 averages class F1 scores equally.',
  '以猫为例，精确率 P = 8/9，召回率 R = 8/10，F1 = 2TP/(行和 + 列和) = 16/19。本例约定分母为零时记 0。Macro-F1 对所有类别的 F1 等权平均。',
]
const practice:Pair=[
  'On CIFAR-10, pass all validation labels and ten probability columns to error_analysis. Use most_common_confusions(counts) to find the largest off-diagonal counts. Inspect five errors from each end of the confidence ranking, or all errors if fewer than ten. This sample can miss the most frequent error. Check labels and preprocessing on confident mistakes and compare the top two classes on close calls. Change one factor, recheck both directions on the same split and freeze the plan before testing once.',
  '在 CIFAR-10 上，把全部验证标签和十列概率传入 error_analysis。用 most_common_confusions(counts) 找出完整混淆矩阵中非对角计数最大的误判方向。再从置信度高低两端各抽 5 张分析原因，不足 10 张就全看。抽样可能漏掉最常见的误判。高置信度错例先查标签和预处理，低置信度错例对比前两类的视觉线索。只改一个因素，在相同验证集上复查两个方向。固定方案后只评估一次测试集。',
]
const book=makeNotebook('CS231n-CIFAR10-Errors.ipynb','errors.py',analysis,
  ()=>[...intro,...scoring,...practice].join('\n\n'))
const percent=(n:number)=>(100*n).toFixed(1)+'%'

export function ErrorAnalysis({language}:{language:Language}) {
  const en=language==='en'
  const names=en?['Cat','Dog','Bird']:['猫','狗','鸟']
  const [mode,setMode]=useState(0)
  const [open,setOpen]=useState(false)
  const [details,setDetails]=useState(false)
  const [example,setExample]=useState(0)
  const errorId=useDynamicExample(examples[example].join('\n'))
  const summary=`Accuracy ${percent(accuracy)} · Macro-F1 ${percent(macroF1)}`
  const detailId=useDynamicExample(details?[...scoring,...practice,summary,
    'P, R, F1 · '+metrics.map(row=>row.map(percent).join(', ')).join(' / ')].join('\n'):undefined)
  const matrix=views[mode].map(row=>row.map(n=>mode?percent(n):n))
  const matrixId=useDynamicExample([...intro,'Cat, dog, bird · counts '+JSON.stringify(counts),
    ['Counts','Row percentages','Column percentages'][mode]+' · '+JSON.stringify(matrix),...readings[mode],'Accuracy '+percent(accuracy)].join('\n'))
  return <section className="l4-board cnn-demo error-analysis">
    <h3>{en?'Q4 · CIFAR-10 error analysis':'Q4 · CIFAR-10 多分类错误分析'}</h3>
    <Parallel language={language} text={intro}/>
    <div data-example={matrixId}>
      <Switch choices={en?['Counts','By row','By column']:['计数','按行','按列']} index={mode}
        set={setMode}/>
      <div className="error-tables">
        <table>
          <caption>{en?'True ↓ · Predicted →':'真实 ↓ · 预测 →'}</caption>
          <thead><tr><th scope="col">{en?'Class':'类别'}</th>{names.map(n=><th key={n} scope="col">{n}</th>)}</tr></thead>
          <tbody>{matrix.map((row,i)=><tr key={i}>
            <th scope="row">{names[i]}</th>{row.map((v,j)=>
              <td key={j} className={i===j?'hit':counts[i][j]?'miss':''}>{v}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <div aria-live="polite"><Parallel language={language} text={readings[mode]}/></div>
    </div>
    <div className="cnn-readout"><b>Accuracy {percent(accuracy)}</b></div>
    <Parallel language={language} text={['The count has two leaders. Cat → dog and dog → bird each occur twice. Within each true class that is 20% vs 25%.',
      '猫 → 狗和狗 → 鸟都错了 2 次，并列最多。按各自真实类别算，误判比例分别为 20% 和 25%。']}/>
    <div data-example={errorId}>
      <Switch choices={en?['High confidence','Close call']:['高置信错例','难分的错例']} index={example} set={setExample}/>
      <div aria-live="polite"><Parallel text={examples[example]} language={language}/></div>
    </div>
    <details onToggle={e=>setDetails(e.currentTarget.open)} data-example={detailId}>
      <summary>{en?'Optional · Precision, F1 and reporting on real images':'选学 · 精确率、F1 和真实错例分析步骤'}</summary>
      <div className="error-tables">
        <table>
          <caption>{en?'One class vs the rest':'逐类与其余类别对比'}</caption>
          <thead><tr>{[en?'Class':'类别','P','R','F1'].map(n=><th key={n} scope="col">{n}</th>)}</tr></thead>
          <tbody>{metrics.map((row,i)=><tr key={i}>
            <th scope="row">{names[i]}</th>{row.map((v,j)=><td key={j}>{percent(v)}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <div className="cnn-readout"><b>{summary}</b></div>
      <Parallel language={language} text={scoring}/>
      <Parallel language={language} text={practice}/>
    </details>
    <div className="code-controls">
      <button className="secondary" aria-expanded={open} onClick={()=>setOpen(!open)}>
        {open?(en?'Hide NumPy':'收起 NumPy'):(en?'Show NumPy':'展开 NumPy')}
      </button>
      <NotebookButton book={book} en={en} label={en?'Error analysis notebook':'下载错例分析 Notebook'}/>
    </div>
    {open && <CodeCell book={book} id={0} en={en}/>}
  </section>
}
