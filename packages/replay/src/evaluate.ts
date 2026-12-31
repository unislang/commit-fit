/** @file Compare the cost and complexity of accepted task implementations. */

import { measureComplexity, analyze } from '@commit-fit/analysis'
import type { CommitComplexity, Settings } from '@commit-fit/domain'
import type { Task } from './manifest.js'

/**
 * Describe the editable files as a synthetic revision for analysis.
 * @param task - Replay task.
 * @param settings - Analysis settings.
 * @returns Analyzed revision that lists every editable path.
 */
function editablePatch(task: Task, settings: Settings) {
  return analyze(
    {
      id: task.id,
      parents: [],
      name: '',
      email: '',
      date: '',
      message: '',
      subject: '',
      diff: '',
      files: task.files.map((path) => ({
        path,
        binary: false,
        added: 0,
        deleted: 0,
      })),
    },
    null,
    settings.analysis,
  )
}
/**
 * Report complexity totals, keeping an unmeasured result distinct from zero.
 * @param complexity - Totals over measured files, absent when none were measured.
 * @returns Final complexity, its change and the number of measured files.
 */
function totals(complexity: CommitComplexity | undefined) {
  return complexity
    ? {
        complexity: complexity.after,
        complexityDelta: complexity.delta,
        measuredFiles: complexity.measured,
      }
    : { complexity: null, complexityDelta: null, measuredFiles: 0 }
}
/**
 * Measure only editable files using the same analysis policy as scans.
 * @param task - Replay task.
 * @param initial - Original file snapshot.
 * @param current - Trial result.
 * @param settings - Analysis settings.
 * @returns Complexity totals, change and measured paths.
 * @throws If the complexity configuration or measurement fails.
 */
export function evaluateComplexity(
  task: Task,
  initial: ReadonlyMap<string, string>,
  current: ReadonlyMap<string, string>,
  settings: Settings,
) {
  const measured = measureComplexity(
    editablePatch(task, settings),
    (paths) =>
      new Map(
        paths.map((path) => [
          path,
          { before: initial.get(path) ?? '', after: current.get(path) ?? '' },
        ]),
      ),
    settings.analysis.complexity,
  )
  return {
    ...totals(measured.complexity),
    measuredPaths: measured.files
      .filter((f) => f.complexity)
      .map((f) => f.path),
  }
}
export { compare, summarize } from '@commit-fit/domain'
