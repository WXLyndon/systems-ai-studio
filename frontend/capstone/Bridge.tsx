import { useState } from 'react'
import { topics } from '../../content/cs231n/l11/bridge'
import python from '../../content/cs231n/l11/bridge.py?raw'
import { CodeDownloads, makeNotebook, navigationColumns } from '../Chapter'
import { Slider, Switch } from '../StudyChapter'
import { useClearSelectionOnUnmount, useDynamicExample, useMaterial } from '../StudyItem'
import { notes } from '../Workshop'
import type { Language } from '../journal'
import { compact, Formula, Parallel } from '../lessonUI'
import { bpeRounds, gateComparison, normalizePair, rotation, tokenCost } from './bridgeModel'

const book=makeNotebook('CS336-Bridge.ipynb','bridge.py',python,i=>notes(topics[i],true))
if(book.cells.length!==topics.length) throw new Error('Expected one CPU cell per bridge topic')
const rounds=bpeRounds('banana')
const fmt=(x:number)=>Number(x.toFixed(5))
const vector=(a:number[])=>'['+a.map(fmt).join(', ')+']'

function Tokenizer({en}:{en:boolean}) {
  const [round,setRound]=useState(0)
  const [copies,setCopies]=useState(2)
  const [extra,setExtra]=useState(0)
  const [tied,setTied]=useState(0)
  const {tokens,next,count}=rounds[round]
  const v=256+round+extra,t=tokens.length*copies
  const {params,head,attention,cache}=tokenCost(v,t,!!tied)
  const merge=next?(en?'Next pair':'下一对')+' · '+next+' × '+count:(en?'Single token':'已合为一个词元')
  const example=useDynamicExample('banana × '+copies+', '+tokens.join(' | ')+', '+merge+', V='+v+', T='+t+', tied='+!!tied+
    ', table params='+params+', head FLOP='+head+', attention FLOP='+attention+', KV bytes='+cache)
  return <div data-example={example}>
    <Slider label={en?'Merges':'合并轮数'} min={0} max={rounds.length-1} value={round} set={setRound}/>
    <div className="bridge-pieces">{tokens.map((token,i)=><b key={i}>{token}</b>)}</div>
    <p className="guide">{merge}</p>
    <Slider label={en?'Copies':'重复片段数'} min={1} max={64} value={copies} set={setCopies}/>
    <Slider label={en?'Extra IDs':'其他词条'} min={0} max={4096} step={256} value={extra} set={setExtra}/>
    <Switch choices={en?['Separate','Tied']:['独立权重','共享权重']} index={tied} set={setTied}/>
    <output>V = {v} · T = {t}<br/>{en?'Table parameters':'词表参数'} = {params}<br/>
      {en?'Output':'输出投影'} = {head} FLOP<br/>{en?'Attention':'注意力'} = {attention} FLOP<br/>KV = {cache} B</output>
  </div>
}

function Norm({en}:{en:boolean}) {
  const [offset,setOffset]=useState(2)
  const [scale,setScale]=useState(1)
  const {x,ln,rms}=normalizePair(offset,scale)
  const example=useDynamicExample('x='+vector(x)+', LayerNorm='+vector(ln)+', RMSNorm='+vector(rms))
  return <div data-example={example}>
    <Slider label={en?'Shift':'平移'} min={-5} max={5} value={offset} set={setOffset}/>
    <Slider label={en?'Scale':'尺度'} min={0} max={4} value={scale} set={setScale}/>
    <output>x = {vector(x)}<br/>LayerNorm = {vector(ln)}<br/>RMSNorm = {vector(rms)}</output>
  </div>
}

function Rope({en}:{en:boolean}) {
  const [m,setM]=useState(4)
  const [n,setN]=useState(2)
  const [band,setBand]=useState(0)
  const omega=band===0?1:.01
  const {q,k,dot}=rotation(m,n,omega)
  const result='n − m = '+(n-m)+' · Q′ · K′ = '+fmt(dot)
  const example=useDynamicExample('RoPE, m='+m+', n='+n+', ω='+omega+', Q′='+vector(q)+', K′='+vector(k)+', '+result)
  return <div data-example={example}>
    <Switch choices={['ω = 1','ω = 0.01']} index={band} set={setBand}/>
    <Slider label="Q · m" min={0} max={16} value={m} set={setM}/>
    <Slider label="K · n" min={0} max={16} value={n} set={setN}/>
    <svg className="study-chart" viewBox="-124 -88 248 176" role="img" aria-label={en?'Rotated query and key':'旋转后的查询和键'}>
      <circle r="70" fill="none" stroke="#3c4656"/>
      <path d="M-80 0H80 M0 -80V80" stroke="#3c4656"/>
      {[q,k].map(([x,y],i)=><g key={i} fill={i?'#ffad79':'#57c6ab'}>
        <text x="-114" y={i?-40:-60} fontSize="13">{i?'K′':'Q′'}</text>
        <path d={'M0 0L'+70*x+' '+(-70*y)} stroke={i?'#ffad79':'#57c6ab'} strokeWidth={i?2:4}/>
        <circle cx={70*x} cy={-70*y} r={i?3:5}/>
      </g>)}
    </svg>
    <output>Q′ = {vector(q)}<br/>K′ = {vector(k)}<br/>{result}</output>
  </div>
}

function Gate({en}:{en:boolean}) {
  const [g,setG]=useState(-1)
  const [u,setU]=useState(2)
  const [width,setWidth]=useState(64)
  const {silu,product,geluParams,gatedParams}=gateComparison(g,u,width)
  const result='SiLU('+g+') × '+u+' = '+fmt(silu)+' × '+u+' ≈ '+fmt(product)
  const example=useDynamicExample(result+' · h='+width+', parameters GELU='+geluParams+', SwiGLU='+gatedParams)
  return <div data-example={example}>
    <Slider label={en?'Gate g':'门投影 g'} min={-4} max={4} step={.25} value={g} set={setG}/>
    <Slider label={en?'Up u':'上投影 u'} min={-4} max={4} value={u} set={setU}/>
    <Slider label={en?'Width h':'宽度 h'} min={16} max={96} value={width} set={setWidth}/>
    <output>{result}<br/>{en?'Parameters':'参数量'} · GELU {geluParams} · SwiGLU {gatedParams}</output>
  </div>
}

const figures=[Tokenizer,Norm,Rope,Gate]

function Topic({language,index}:{language:Language;index:number}) {
  const item=topics[index], Figure=figures[index]
  const en=language==='en'
  const [version,reset]=useState(0)
  useClearSelectionOnUnmount()
  useMaterial('CS336 · '+notes(item,true),'example',index)
  return <section className="l4-board study-lab">
    <div className="row"><strong>{compact(item.heading,language)}</strong>
      <button className="secondary" onClick={()=>reset(v=>v+1)}>{en?'Reset':'重置'}</button></div>
    <Parallel text={item.intro} language={language}/>
    {item.blocks.map(({math,text},i)=><div key={i} className="l4-block">
      {math && <Formula expression={math}/>}<Parallel text={text} language={language}/>
    </div>)}
    <Figure key={version} en={en}/>
    <Parallel text={item.tip} language={language}/>
    <details><summary>{en?'Check reasoning':'核对思路'}</summary>
      <Parallel text={item.answer} language={language}/>
    </details>
  </section>
}

export function Bridge({language}:{language:Language}) {
  const [open,toggle]=useState(false)
  const [index,setIndex]=useState(0)
  const en=language==='en'
  return <section className="l4 bridge">
    <Parallel language={language} text={['Optional after Tiny. Pick one change to investigate. BPE changes token boundaries, RoPE adds relative position to matching, RMSNorm rescales features and SwiGLU gates the feed-forward branch.',
      'Tiny 之后选做，每次只改一个环节。BPE 改变分词边界，RoPE 让匹配用上相对位置，RMSNorm 调整特征尺度，SwiGLU 给前馈分支加门控。']}/>
    <button className="secondary" aria-expanded={open} onClick={()=>toggle(!open)}>
      {open?(en?'Collapse':'收起'):(en?'Explore':'展开')} · CS336 {en?'bridge':'衔接实验'}</button>
    {open && <>
      <Parallel language={language} text={['Optional comparison with Tiny. Run the four NumPy cells in order in a fresh CPU session. These experiments do not affect Tiny progress.',
        '选做。与 Tiny 逐项比较。下载后在新的 CPU 会话中依次运行四格 NumPy 代码。实验不计入 Tiny 进度。']}/>
      <div className="lab-modes" style={navigationColumns(topics.length,4,2)}>
        {topics.map(({label},i)=><button key={i} aria-pressed={index===i} onClick={()=>setIndex(i)}>{compact(label,language)}</button>)}
      </div>
      <Topic key={index} language={language} index={index}/>
      <CodeDownloads book={book} en={en} id={index}/>
    </>}
  </section>
}
