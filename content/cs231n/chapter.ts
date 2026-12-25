import type { Pair } from './lessons'

export interface ChapterSection {
  label: Pair
  codeCells?: true
  heading: Pair
  intro: Pair
  blocks: { math?: string; text: Pair }[]
  tip: Pair
}

export type Question = { ask: Pair; options: [string, string, string]; correct: number; why: Pair }
export type Card = { front: Pair; back: Pair }
