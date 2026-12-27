import type { Pair } from './lessons'

export interface ChapterSection {
  label: Pair
  codeCells?: true
  heading: Pair
  intro: Pair
  // Optional one-based theory section for a notebook cell.
  blocks: { math?: string; text: Pair; reading?: number }[]
  tip: Pair
}

export type Question = { ask: Pair; options: [string, string, string]; correct: number; why: Pair }
export type Card = { front: Pair; back: Pair }
