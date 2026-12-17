import { sections } from '../../content/cs231n/l8/sections'
import python from '../../content/cs231n/l8/attention.py?raw'
import type { LessonView } from '../Reader'
import { makeNotebook } from '../Chapter'
import { StudyChapter } from '../StudyChapter'
import type { Pair } from '../../content/cs231n/lessons'
import { labs } from './Labs'

const tasks=sections[sections.length-1].blocks.map(block=>block.text)
const assignment:Pair=['Transformer captioning · A3 Q1','多头注意力与图像描述 · A3 Q1']
const next:Pair=['Next, open Transformer_Captioning.ipynb via the 2026 handout. Check the head axes, mask convention and output shape. With dropout off, perturb a future input and repeat the prefix test.',
  '再从 2026 作业说明进入 Transformer_Captioning.ipynb。核对多头维度、掩码语义与输出形状。关闭 dropout 后扰动未来输入，复做前缀检验。']
const book=makeNotebook('CS231n-L8-Attention.ipynb','cs231n_l8.py',python,i=>tasks[i].join('\n\n'))
const link:[string,string]=["https://cs231n.github.io/assignments2026/assignment3/","2026 · A3 Q1"]

export default function Attention(props:LessonView) {
  return <StudyChapter {...props} chapter={{sections,labs,book,assignment,tasks,link,next}}/>
}
