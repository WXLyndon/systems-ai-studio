import * as l1 from '../content/cs231n/l1/practice'
import * as l2 from '../content/cs231n/l2/practice'
import * as l3 from '../content/cs231n/l3/practice'
import * as l4 from '../content/cs231n/l4/practice'
import * as l5 from '../content/cs231n/l5/practice'
import * as l6 from '../content/cs231n/l6/practice'
import * as l7 from '../content/cs231n/l7/practice'
import * as l8 from '../content/cs231n/l8/practice'
import * as l11 from '../content/cs231n/l11/practice'
import { path as l1Path } from '../content/cs231n/l1/path'
import { path as l2Path } from '../content/cs231n/l2/path'
import { path as l3Path } from '../content/cs231n/l3/path'
import { path as l4Path } from '../content/cs231n/l4/path'
import { path as l5Path } from '../content/cs231n/l5/path'
import { path as l6Path } from '../content/cs231n/l6/path'
import { path as l7Path } from '../content/cs231n/l7/path'
import { path as l8Path } from '../content/cs231n/l8/path'
import { path as l11Path } from '../content/cs231n/l11/path'
import type { Card, GuidedSection, LecturePath, Question } from '../content/cs231n/chapter'
import type { ComponentType } from 'react'
import type { LessonView } from './Reader'
import { deferred } from './PanelBoundary'
import { mainKey, type MainKey, type WorkshopKey } from './progress'

const VisionChapter = deferred(()=>import('./cnn/VisionChapter'))

export const workshopPages:Record<WorkshopKey,ComponentType<LessonView>> = {
  foundations:deferred(()=>import('./foundations/Foundations')),
  torch:deferred(async()=>({default:(await import('./cnn/VisionChapter')).TorchWorkshop})),
  capstone:deferred(()=>import('./capstone/Capstone')),
}

// Keys come from the shared manifest. Bodies and experiments stay lazy.
export type Detail = NonNullable<GuidedSection['detail']>['level']
export const levels = {deeper:['Go deeper','深入理解'],advanced:['Extension','进阶拓展']} as const

// Published card and question numbers are one-based, independent of section numbers.
// A folded card has a destination but only explicit practice enrolls it in daily review.
type Guide = {
  core:number[]
  cardSections:number[]
  cardDetails?:Partial<Record<number,Detail>>
  checks?:LecturePath['checks']
}
type Chapter = {
  Page:ComponentType<LessonView>
  questions:Question[]
  questionSections:number[]
  questionDetails?:Partial<Record<number,Detail>>
  cards:Card[]
  guided?:Guide
}
const chapters:Record<MainKey,Chapter> = {
  l1:{...l1,questionSections:[2,1,3,4,5],questionDetails:{4:'deeper'},
    guided:{checks:l1Path.checks,core:[1,2,3,4],cardDetails:{3:'deeper'},cardSections:[1,2,3,4,5]},
    Page:deferred(()=>import('./l1/LectureOne'))},
  l2:{...l2,questionSections:[4,2,3,5,6,7,8,8,9,10],questionDetails:{5:'advanced'},
    guided:{checks:l2Path.checks,core:[1,2,3,4,5,6,7],cardDetails:{6:'advanced',7:'deeper'},cardSections:[1,2,3,4,5,6,7,8,9,10]},
    Page:deferred(()=>import('./l2/LectureTwo'))},
  l3:{...l3,questionSections:[2,2,3,4,5,6,7,8,9,10],questionDetails:{2:'deeper',3:'deeper',4:'advanced',5:'deeper',9:'advanced'},
    guided:{checks:l3Path.checks,core:[1,2,3,4,5,9],cardDetails:{2:'deeper',3:'deeper',5:'deeper',9:'advanced'},cardSections:[1,2,3,4,5,6,7,8,9,10]},
    Page:deferred(()=>import('./l3/LectureThree'))},
  l4:{...l4,questionSections:[2,2,3,4,4,5,7,8],questionDetails:{3:'deeper',6:'deeper'},
    guided:{checks:l4Path.checks,core:[1,2,3,5],cardDetails:{4:'deeper'},cardSections:[1,2,2,3,4,6,7,8]},
    Page:deferred(()=>import('./l4/LectureFour'))},
  l5:{...l5,questionSections:[4,1,2,3,5,6,7,8],questionDetails:{2:'deeper',5:'deeper'},
    guided:{checks:l5Path.checks,core:[1,2,3,4,5,6,8],cardDetails:{5:'deeper',6:'deeper'},cardSections:[1,2,3,4,5,6,7,8]},Page:VisionChapter},
  l6:{...l6,questionSections:[6,1,3,4,5,10,7,8,9,10],questionDetails:{1:'deeper',2:'deeper',4:'deeper',8:'deeper',10:'deeper'},
    guided:{checks:l6Path.checks,core:[1,3,4,6,8,10],cardDetails:{6:'deeper',8:'deeper',10:'deeper'},cardSections:[1,2,3,4,5,6,7,8,9,10]},Page:VisionChapter},
  l7:{...l7,questionSections:[1,2,3,4,5,6,7,8,9,10],
    guided:{checks:l7Path.checks,core:[1,2,3,4,5,6,7],cardDetails:{1:'deeper'},cardSections:[1,2,3,4,5,6,7,8,9,10]},
    Page:deferred(()=>import('./l7/Recurrent'))},
  l8:{...l8,questionSections:[3,2,3,4,5,6,7,8,9,10,11],questionDetails:{3:'deeper',6:'deeper'},
    guided:{checks:l8Path.checks,core:[1,2,3,4,5,6,7,8],cardSections:[1,2,3,4,5,6,7,8,9,10,11]},
    Page:deferred(()=>import('./l8/Attention'))},
  l11:{...l11,questionSections:[1,2,3,4,5,6,7,8,9,10,11,12],questionDetails:{2:'deeper',5:'deeper',6:'deeper'},
    guided:{checks:l11Path.checks,core:[1,2,5,6,12],cardDetails:{1:'deeper',2:'deeper',5:'deeper',6:'deeper',12:'deeper'},cardSections:[1,2,3,4,5,6,7,8,9,10,11,12]},
    Page:deferred(()=>import('./l11/Distributed'))},
}

export function chapterFor(id:number) {
  const key=mainKey(id)
  return key && chapters[key]
}
