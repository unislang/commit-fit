/** @file Build role-specific insight data shared by exports and the interactive dashboard. */

export type { Outcome } from './outcome-metrics.js'

export {
  reviewHistory,
  priorities,
  type Reduction,
  type Priority,
  type ReviewItem,
} from './review-history.js'
export * from './quality.js'
export {
  selectionSummary,
  portfolioEntry,
  type GroupCounts,
} from './summary.js'

export { locatedPaths, scopeCommit, type FileScope } from './file-scope.js'
export { sinceRevision } from './signals.js'
export { views, labels } from './views.js'

export {
  roleQuery,
  insights,
  type RoleResult,
  type Comparison,
  type Entry,
  type ExperimentRun,
  type PanelEntries,
} from './query.js'
export type { ChangeOutcomes } from './change-outcomes.js'
export type { ReplayOutcomes } from './replay-outcomes.js'
export { diagnostics, type Diagnostic } from './diagnostics.js'
export {
  repositoryGrade,
  gradeLabels,
  gradeAreas,
  type Grade,
  type GradePeriod,
  type RepositoryGrade,
  type Area,
} from './grade.js'
export { fileEvidenceCsv, findingsCsv, gradeCsv } from './exports.js'
export {
  measures,
  measureLabels,
  type Measure,
} from './contributor-evidence.js'
export {
  compareContributors,
  contributorQuery,
  comparisonNote,
  type ContributorRow,
  type Example,
} from './contributor-comparison.js'
export {
  codebaseAt,
  codebaseHistory,
  codebaseTotals,
  emptyNode,
  filesAt,
  pathTrajectory,
  timeScale,
  type CodebaseHistory,
  type CodebaseNode,
  type CodebaseTotal,
  type Precision,
} from './codebase.js'
export { concernKeys, type ConcernKey } from './concern-measures.js'
export { concernTotals, type ConcernTotal } from './concerns.js'
export {
  vitals,
  vitalKeys,
  type Vital,
  type VitalKey,
  type Vitals,
} from './vitals.js'
