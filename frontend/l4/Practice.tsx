import { questions, cards } from '../../content/cs231n/l4/practice'
import { Test as ChapterTest, Review as ChapterReview } from '../ChapterPractice'
import type { LessonView } from '../Reader'

export function Test(props: LessonView) {
  return <ChapterTest {...props} questions={questions} field="l4Answers"/>
}

export function Review(props: LessonView) {
  return <ChapterReview {...props} cards={cards} field="l4Known"/>
}
