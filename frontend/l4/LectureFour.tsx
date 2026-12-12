import { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, Check, Code2, Copy, Download, FileText, Lightbulb, NotebookPen } from 'lucide-react'
import { sections } from '../../content/cs231n/l4/sections'
import python from '../../content/cs231n/l4/network.py?raw'
import type { Pair } from '../../content/cs231n/lessons'
import type { LessonView } from '../Reader'
import type { Language } from '../journal'
import { compact, Formula, Parallel, Resource } from '../lessonUI'
import { download } from '../Notes'
import { Activations, Network, SingleUpdate } from './Figures'
import { Graph } from './Graph'
import { Review, Test } from './Practice'
import './lecture.css'

const cells = python.trim().split(/^# %% /m).slice(1).map(part=>{
  const [title,...lines] = part.split('\n')
  return {title,source:lines.join('\n').trim()}
})

function notebook() {
  const content = cells.flatMap(({title,source},i)=>{
    const section = sections.find(s=>s.code===i)!
    return [
      {cell_type:'markdown',metadata:{},source:`## ${i+1}. ${title}\n\n${section.intro.join('\n\n')}\n\n${section.tip.join('\n\n')}`},
      {cell_type:'code',metadata:{},execution_count:null,outputs:[],source},
    ]
  })
  const doc = {nbformat:4,nbformat_minor:4,metadata:{kernelspec:{display_name:'Python 3',language:'python',name:'python3'}},cells:content}
  download('CS231n-L4-Backprop.ipynb',JSON.stringify(doc,null,2))
}

function NotebookButton({en}: {en:boolean}) {
  return <button className="secondary" onClick={notebook}><Download/>{en?'Download notebook':'下载完整 Notebook'}</button>
}

function CodeCell({id,en}: {id:number; en:boolean}) {
  const [copied,setCopied] = useState<'ok'|'manual'>()
  const {source,title} = cells[id]
  async function copy() {
    try { await navigator.clipboard.writeText(source); setCopied('ok') }
    catch { setCopied('manual') }
  }
  return <div className="code-cell">
    <div className="row"><span><Code2 size={16}/> {id+1}/3 · {title}</span>
      <button onClick={copy}>{copied==='ok'?<Check size={14}/>:<Copy size={14}/>}{copied==='ok'?(en?'Copied':'已复制'):(en?'Copy':'复制')}</button>
    </div>
    {copied==='manual' && <p role="alert">{en?'Select the code below to copy it manually.':'请选中下方代码手动复制。'}</p>}
    <pre tabIndex={0}><code>{source.split('\n').map((line,i)=><span key={i} className={line.trimStart().startsWith('#')?'comment':''}>{line}{'\n'}</span>)}</code></pre>
  </div>
}

function Title({text,language}: {text:Pair;language:Language}) {
  return <h2>{language==='zh'||language==='en'?compact(text,language):<>{text[0]}<span>{text[1]}</span></>}</h2>
}

function Guide({language,patch,entry,capture}:LessonView) {
  const idx = entry.l4Section ?? 0
  const section = sections[idx]
  const en = language==='en'
  const nav = useRef<HTMLElement>(null)
  function select(i:number) {
    patch({l4Section:i})
    nav.current?.scrollIntoView({block:'start'})
  }
  function excerpt() {
    const texts = [section.heading, section.intro, section.tip].map(pair=>
      language==='en'||language==='zh'?compact(pair,language):pair.join('\n'))
    capture(texts.join('\n\n'))
  }
  return <>
    <nav ref={nav} className="l4-index" aria-label={en?'Chapter sections':'本讲小节'}>
      {sections.map((s,i)=><button key={i} aria-current={idx===i?'step':undefined} onClick={()=>select(i)}>
        <span>0{i+1}</span>{compact(s.label,language)}
      </button>)}
    </nav>
    <section className="l4-section" key={idx}>
      <div className="row">
        <span className="eyebrow">SECTION 0{idx+1} / 0{sections.length}</span>
        <button className="excerpt" onClick={excerpt}><NotebookPen size={15}/>{en?'Save summary':'摘录本节要点'}</button>
      </div>
      <Title text={section.heading} language={language}/>
      <Parallel text={section.intro} language={language}/>
      {section.illustration==='network' && <Network english={en}/>}
      {section.illustration==='activations' && <Activations english={en}/>}
      {section.code!==undefined && <>
        <div className="code-controls">
          <NotebookButton en={en}/>
          <button className="secondary" onClick={()=>download('cs231n_l4.py',python)}><Download/>{en?'Full Python file':'完整 Python 文件'}</button>
        </div>
        {section.code>0 && <p className="guide">{en?'Run cells 1 through '+(section.code+1)+' in the same session.':'请在同一个会话中从第 1 个单元格运行到第 '+(section.code+1)+' 个。'}</p>}
        <CodeCell id={section.code} en={en}/>
      </>}
      {section.blocks.map(({text,math},i)=><div className="l4-block" key={i}>
        {math && <Formula expression={math}/>}
        <Parallel text={text} language={language}/>
      </div>)}
      <div className="takeaway"><h3><Lightbulb size={16}/>{en?'Check your understanding':'停下来想一想'}</h3>
        <Parallel text={section.tip} language={language}/>
      </div>
      {idx===6 && <Resource href="https://docs.pytorch.org/docs/2.11/notes/autograd.html"><BookOpen/>PyTorch · Autograd mechanics</Resource>}
      {idx===7 && <Resource href="https://docs.pytorch.org/docs/2.11/generated/torch.autograd.gradcheck.gradcheck.html"><BookOpen/>PyTorch · gradcheck</Resource>}
    </section>
    <div className="row section-pages">
      {idx>0 && <button className="secondary" onClick={()=>select(idx-1)}><ArrowLeft/>{en?'Previous':'上一节'}</button>}
      {idx<sections.length-1 && <button className="primary" onClick={()=>select(idx+1)}>{en?'Next':'下一节'} · {compact(sections[idx+1].label,language)}<ArrowRight/></button>}
    </div>
  </>
}

function Lab({language}:LessonView) {
  const en=language==='en'
  const [mode,setMode] = useState(0)
  return <>
    <div className="lab-modes">
      {(en?['Graph','Activations','SGD step']:['计算图','激活函数','更新权重']).map((s,i)=>
        <button key={i} aria-pressed={mode===i} onClick={()=>setMode(i)}>{s}</button>)}
    </div>
    {mode===0 && <Graph language={language}/>}
    {mode===1 && <>
      <Activations english={en}/>
      <Parallel language={language} text={['The mint curve shows the output. The orange line is its tangent. Move x to zero, switch functions and compare slopes. At the ReLU corner there is no unique tangent.',
        '绿色曲线表示输出，橙色线是切线。将 x 调为零，切换函数比较斜率。ReLU 的拐点没有唯一的切线。']}/>
    </>}
    {mode===2 && <SingleUpdate language={language}/>}
  </>
}

function Practice({language}:LessonView) {
  const en=language==='en'
  return <>
    <Title text={['Assignment 1 · Q3 & Q5','从两层网络到多层网络']} language={language}/>
    <Parallel language={language} text={['First download this independent 17-parameter example and upload it to Colab. Run the three cells in order on CPU. Then apply the checks to your own Stanford assignment copy.',
      '先下载本站独立编写的 17 参数示例，在 Colab 中上传笔记本。使用 CPU 顺序运行三个单元格，再把检查方法用到自己的 Stanford 作业副本。']}/>
    <div className="code-controls">
      <NotebookButton en={en}/>
      <Resource href="https://colab.research.google.com/"><Code2/>{en?'Open Colab':'打开 Colab'}</Resource>
    </div>
    <section className="l4-board">
      <h3>Q3 · two_layer_net.ipynb</h3>
      <Parallel language={language} text={['Check the score shape (N, C), the initial loss, then the gradients of W2, b2, W1 and b1. Set regularization to zero first. Compare against log C only when the scores are nearly equal.',
        '依次检查分数形状 (N, C)、初始损失和 W2、b2、W1、b1 的梯度。先关闭正则项。只有当各类别分数近乎相等时，才用 log C 估计初始损失。']}/>
      <details><summary>{en?'Hint for a gradient mismatch':'提示 · 梯度不匹配时'}</summary>
        <Parallel language={language} text={['If the discrepancy is a constant factor N, inspect the reduction. If only the first layer fails, check your ReLU mask and the cached activations.',
          '若梯度总是相差 N 倍，先检查平均操作。若只有第一层不对，检查 ReLU 掩码和前向缓存。']}/>
      </details>
    </section>
    <section className="l4-board">
      <h3>Q5 · FullyConnectedNets.ipynb</h3>
      <Parallel language={language} text={['Add hidden layers one at a time. Check the caches in reverse order. Fit a tiny fixed training batch before tuning on the validation set.',
        '逐层增加隐藏层，按相反顺序检查缓存。先在固定的小批样本上尝试过拟合，再用验证集调参。']}/>
      <details><summary>{en?'Hint for regularization':'提示 · 正则项的系数'}</summary>
        <Parallel language={language} text={['Read the specified loss carefully. A penalty λ‖W‖² gives 2λW, whereas ½λ‖W‖² gives λW. Keep the loss and gradient conventions consistent.',
          '先核对题目给出的损失。λ‖W‖² 的导数是 2λW，½λ‖W‖² 的导数是 λW。损失和梯度必须采用同一约定。']}/>
      </details>
    </section>
    <div className="resources">
      <Resource href="https://cs231n.github.io/assignments2026/assignment1/"><FileText/>{en?'2026 handout & starter code':'2026 作业说明与代码包'}</Resource>
      <Resource href="https://cs231n.github.io/setup-instructions/"><BookOpen/>{en?'Setup guide':'环境指南'}</Resource>
    </div>
  </>
}

export default function LectureFour(props: LessonView) {
  const Page = {concepts:Guide,visualizer:Lab,assignment:Practice,quiz:Test,review:Review,lecture:null}[props.tab]
  return Page && <div className="l4"><Page {...props}/></div>
}
