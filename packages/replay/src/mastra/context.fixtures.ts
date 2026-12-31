/** @file Share a minimal replay context between runtime and workflow suites. */

import { defaults } from '@commit-fit/domain'
import type { ReplayContext } from './workflows/pr-replay/workflow.js'

/**
 * Describe a one-file task with empty snapshots and a local provider.
 * @returns A new context limited to two implementation steps.
 */
export function replayContext(): ReplayContext {
  return {
    task: { id: 'task', files: ['app'], context: [], prompt: 'fix' },
    initial: new Map(),
    reference: new Map(),
    guidance: { baseline: 'A', candidate: 'B' },
    settings: defaults,
    options: { provider: 'local' },
    maxSteps: 2,
  }
}
