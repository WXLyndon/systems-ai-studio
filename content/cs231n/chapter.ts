import type { Pair } from './lessons'

export interface ChapterSection {
  label: Pair
  codeCells?: true
  heading: Pair
  intro: Pair
  // Optional one-based theory section for a notebook cell.
  blocks: { math?: string; mathFirst?: true; text: Pair; reading?: number }[]
  tip: Pair
}

export type Question = { ask: Pair; options: [string, string, string]; correct: number; why: Pair }
export type Card = { front: Pair; back: Pair }

type Extension = { level:'deeper'|'advanced'; title:Pair }

export interface GuidedSection extends ChapterSection {
  comparison?: {label:Pair; text:Pair}[]
  reflection?: {question:Pair; answer:Pair}
  // A whole section can be optional without changing its saved index.
  optional?: Extension
  detail?: Extension & { blocks:ChapterSection['blocks'] }
}

export interface LecturePath {
  duration?:string
  goal:Pair
  flow:Pair[]
  checks:{question:Pair; answer:Pair; section:number}[]
  recall:Pair
  summary:{term:Pair; text:Pair}[]
  next:Pair
}
