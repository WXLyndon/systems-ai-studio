import { sections } from '../../content/cs231n/l7/sections'
import python from '../../content/cs231n/l7/sequence.py?raw'
import type { LessonView } from '../Reader'
import { makeNotebook } from '../Chapter'
import { StudyChapter } from '../StudyChapter'
import type { Pair } from '../../content/cs231n/lessons'
import { labs } from './Labs'

const tasks=sections[sections.length-1].blocks.map(block=>block.text)
const assignment:Pair=['RNN captioning · A2 Q5','图像描述与时间反传 · A2 Q5']
const next:Pair=['Next, open RNN_Captioning_pytorch.ipynb via the 2026 handout. Trace the image projection into h₀, check the shifted labels and test the recurrent backward pass before training.',
  '再从 2026 作业说明进入 RNN_Captioning_pytorch.ipynb。追踪图像特征如何投影成 h₀，检查错位标签，先验证循环单元的反向传播，再训练。']
const book=makeNotebook('CS231n-L7-Recurrent.ipynb','cs231n_l7.py',python,i=>tasks[i].join('\n\n'))
const link:[string,string]=["https://cs231n.github.io/assignments2026/assignment2/","2026 · A2 Q5"]

export default function Recurrent(props:LessonView) {
  return <StudyChapter {...props} chapter={{sections,labs,book,assignment,tasks,link,next}}/>
}
