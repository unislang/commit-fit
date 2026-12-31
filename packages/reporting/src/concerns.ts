/** @file Trace one health concern across the periods of a replayed codebase history. */

import { codebaseTotals, type CodebaseHistory } from './codebase.js'
import type { ConcernKey } from './concern-measures.js'

/** What one period added to, and removed from, a concern. */
export interface ConcernTotal {
  date: string
  added: number
  removed: number
  level: number | null
  commits: string[]
}

/**
 * List each period's movement for one concern on the history's own period axis.
 * Complexity reports growth, reduction and the measured level. Every other concern reports a count.
 * @param history - Indexed file revisions.
 * @param key - Concern to trace.
 * @returns One row per period with the revisions behind it.
 */
export function concernTotals(
  history: CodebaseHistory,
  key: ConcernKey,
): ConcernTotal[] {
  if (key === 'complexity')
    return codebaseTotals(history).map((total) => ({
      date: total.date,
      added: total.growth,
      removed: total.reduction,
      level: total.complexity,
      commits: total.commits,
    }))
  return history.pulse.map((pulse, index) => ({
    date: String(history.periods[index]),
    added: pulse[key].amount,
    removed: 0,
    level: null,
    commits: pulse[key].commits,
  }))
}
