import { sections } from '../../content/cs231n/l11/sections'
import python from '../../content/cs231n/l11/distributed.py?raw'
import type { LessonView } from '../Reader'
import { makeNotebook } from '../Chapter'
import { StudyChapter } from '../StudyChapter'
import type { Pair } from '../../content/cs231n/lessons'
import { labs } from './Labs'

const tasks=sections[sections.length-1].blocks.map(block=>block.text)
const assignment:Pair=['Independent CPU lab · Distributed training','分布式训练 · 独立 CPU 练习']
const next:Pair=['For a final check, sketch two data replicas each split over four tensor-parallel ranks. Label the gradient reduction group and calculate the global batch with b = 4 and A = 3. You should get 24.',
  '最后画出两个数据副本，每个副本用四路张量并行。标出相应梯度的归约组，取 b = 4、A = 3，核对全局批大小为 24。']
const book=makeNotebook('CS231n-L11-Distributed.ipynb','cs231n_l11.py',python,i=>tasks[i].join('\n\n'))
const link:[string,string]=["https://docs.pytorch.org/docs/2.11/generated/torch.nn.parallel.DistributedDataParallel.html","PyTorch · DDP"]

export default function Distributed(props:LessonView) {
  return <StudyChapter {...props} chapter={{sections,labs,book,assignment,tasks,link,next}}/>
}
