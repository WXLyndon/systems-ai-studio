import { ArrowRight } from 'lucide-react'
import type { Pair } from '../../content/cs231n/lessons'
import type { LessonView } from '../Reader'
import { compact } from '../lessonUI'
import { useDynamicExample } from '../StudyItem'

type Props=Pick<LessonView,'language'|'openFoundations'>
const topics:Pair[]=[
  ['Probability and likelihood','概率与似然'],['Regression losses','回归损失'],
  ['One class or many tags?','单选分类与多标签'],['Optional · entropy and KL','进阶 · 熵与 KL'],
  ['Precision, recall and thresholds','精确率、召回率与阈值'],
  ['Weight initialization','权重初始化'],['Signal flow','信号传播'],
]
export function FoundationsLink({language,openFoundations,step}:Props & {step:number}) {
  const id=useDynamicExample(undefined)
  return <button className="study-link foundation-link" data-example={id} onClick={()=>openFoundations?.(step)}>
    {language==='en'?'Explore':'选读补遗'} · {compact(topics[step],language)}<ArrowRight size={14}/>
  </button>
}
