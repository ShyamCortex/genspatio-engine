/**
 * The written questions, asked after a Test attempt. Four questions, one
 * concept each: classification, selection, technique, priority.
 */

import type { QuizQuestion } from '@engine/types/module'
import { T } from './ids'

const q = (id: string, options: Array<[string, boolean]>): QuizQuestion => ({
  id,
  promptKey: `${T}.quiz.${id}`,
  options: options.map(([key, correct]) => ({
    id: key,
    labelKey: `${T}.quiz.${id}.${key}`,
    correct,
    feedbackKey: `${T}.quiz.${id}.${key}.fb`,
  })),
})

export const QUIZ: QuizQuestion[] = [
  q('class', [
    ['a', false],
    ['b', true],
    ['c', false],
  ]),
  q('choose', [
    ['a', false],
    ['b', true],
    ['c', false],
  ]),
  q('aim', [
    ['a', true],
    ['b', false],
    ['c', false],
  ]),
  q('first', [
    ['a', false],
    ['b', false],
    ['c', true],
  ]),
]
