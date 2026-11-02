/**
 * End-of-test knowledge check.
 *
 * Four questions, each aimed at the misconception behind one of the violation
 * rules — so a trainee who failed on the panel is asked, in words, the thing
 * they got wrong with their hands.
 */

import type { QuizQuestion } from '@engine/types/module'
import { T } from './ids'

export const QUIZ: QuizQuestion[] = [
  {
    id: 'q-lock',
    promptKey: `${T}.quiz.lock.prompt`,
    options: [
      { id: 'a', labelKey: `${T}.quiz.lock.a`, correct: false, feedbackKey: `${T}.quiz.lock.fa` },
      { id: 'b', labelKey: `${T}.quiz.lock.b`, correct: true, feedbackKey: `${T}.quiz.lock.fb` },
      { id: 'c', labelKey: `${T}.quiz.lock.c`, correct: false, feedbackKey: `${T}.quiz.lock.fc` },
    ],
  },
  {
    id: 'q-prove',
    promptKey: `${T}.quiz.prove.prompt`,
    options: [
      { id: 'a', labelKey: `${T}.quiz.prove.a`, correct: false, feedbackKey: `${T}.quiz.prove.fa` },
      { id: 'b', labelKey: `${T}.quiz.prove.b`, correct: false, feedbackKey: `${T}.quiz.prove.fb` },
      { id: 'c', labelKey: `${T}.quiz.prove.c`, correct: true, feedbackKey: `${T}.quiz.prove.fc` },
    ],
  },
  {
    id: 'q-open',
    promptKey: `${T}.quiz.open.prompt`,
    options: [
      { id: 'a', labelKey: `${T}.quiz.open.a`, correct: false, feedbackKey: `${T}.quiz.open.fa` },
      { id: 'b', labelKey: `${T}.quiz.open.b`, correct: true, feedbackKey: `${T}.quiz.open.fb` },
    ],
  },
  {
    id: 'q-remove',
    promptKey: `${T}.quiz.remove.prompt`,
    options: [
      { id: 'a', labelKey: `${T}.quiz.remove.a`, correct: true, feedbackKey: `${T}.quiz.remove.fa` },
      { id: 'b', labelKey: `${T}.quiz.remove.b`, correct: false, feedbackKey: `${T}.quiz.remove.fb` },
      { id: 'c', labelKey: `${T}.quiz.remove.c`, correct: false, feedbackKey: `${T}.quiz.remove.fc` },
    ],
  },
]
