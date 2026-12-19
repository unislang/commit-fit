/** @file Compare the cost and complexity of accepted task implementations. */

import { measureComplexity, analyze } from '@commit-fit/analysis'
import type { Settings } from '@commit-fit/domain'
import type { Task } from './manifest.js'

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
  const patch = analyze(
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
  const measured = measureComplexity(
    patch,
    (paths) =>
      new Map(
        paths.map((path) => [
          path,
          { before: initial.get(path) ?? '', after: current.get(path) ?? '' },
        ]),
      ),
    settings.analysis.complexity,
  )
  const cc = measured.complexity
  return {
    complexity: cc?.after ?? null,
    complexityDelta: cc?.delta ?? null,
    measuredFiles: cc?.measured ?? 0,
    measuredPaths: measured.files
      .filter((f) => f.complexity)
      .map((f) => f.path),
  }
}
export { compare, summarize } from '@commit-fit/domain'
