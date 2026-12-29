import { path } from '../../content/cs231n/l7/path'
import { sections } from '../../content/cs231n/l7/sections'
import python from '../../content/cs231n/l7/sequence.py?raw'
import type { LessonView } from '../Reader'
import { chapterNotebook, StudyChapter } from '../StudyChapter'
import type { Pair } from '../../content/cs231n/lessons'
import { labs } from './Labs'

const practice=chapterNotebook(sections,'CS231n-L7-Recurrent.ipynb','cs231n_l7.py',python)
const assignment:Pair=['RNN captioning · Optional A2 Q5','图像描述与时间反传 · A2 Q5 选做']
const next:Pair=['For optional A2 Q5, open RNN_Captioning_pytorch.ipynb via the 2026 handout. Trace the image projection into h₀, check the shifted labels and loss denominator, and test the recurrent backward pass before training.',
  '选做 A2 Q5 时，从 2026 作业说明进入 RNN_Captioning_pytorch.ipynb。追踪图像特征如何投影成 h₀，核对错位标签和损失分母，先验证循环单元的反向传播，再训练。']
const link:[string,string]=["https://cs231n.github.io/assignments2026/assignment2/","2026 · A2 Q5"]

export default function Recurrent(props:LessonView) {
  return <StudyChapter {...props} chapter={{...practice,path,labs,assignment,link,next}}/>
}
