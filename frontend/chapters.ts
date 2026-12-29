import * as l1 from '../content/cs231n/l1/practice'
import * as l2 from '../content/cs231n/l2/practice'
import * as l3 from '../content/cs231n/l3/practice'
import * as l4 from '../content/cs231n/l4/practice'
import * as l5 from '../content/cs231n/l5/practice'
import * as l6 from '../content/cs231n/l6/practice'
import * as l7 from '../content/cs231n/l7/practice'
import * as l8 from '../content/cs231n/l8/practice'
import * as l11 from '../content/cs231n/l11/practice'
import type { Card, Question } from '../content/cs231n/chapter'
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
type Chapter = {Page:ComponentType<LessonView>; questions:Question[]; cards:Card[]; guided?:boolean}
const chapters:Record<MainKey,Chapter> = {
  l1:{...l1,guided:true,Page:deferred(()=>import('./l1/LectureOne'))},
  l2:{...l2,guided:true,Page:deferred(()=>import('./l2/LectureTwo'))},
  l3:{...l3,guided:true,Page:deferred(()=>import('./l3/LectureThree'))},
  l4:{...l4,guided:true,Page:deferred(()=>import('./l4/LectureFour'))},
  l5:{...l5,Page:VisionChapter},
  l6:{...l6,Page:VisionChapter},
  l7:{...l7,Page:deferred(()=>import('./l7/Recurrent'))},
  l8:{...l8,Page:deferred(()=>import('./l8/Attention'))},
  l11:{...l11,Page:deferred(()=>import('./l11/Distributed'))},
}

export function chapterFor(id:number) {
  const key=mainKey(id)
  return key && chapters[key]
}
