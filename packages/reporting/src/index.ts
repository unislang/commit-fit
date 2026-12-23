/** @file Build role-specific insight data shared by exports and the interactive dashboard. */

export type { Outcome } from './outcome-metrics.js'

export { reviewHistory, priorities, type ReviewItem } from './review-history.js'
export * from './quality.js'
export { selectionSummary, portfolioEntry } from './summary.js'

export { locatedPaths, scopeCommit, type FileScope } from './file-scope.js'
export { sinceRevision } from './signals.js'
export { views, labels } from './views.js'

export {
  roleQuery,
  insights,
  type RoleResult,
  type Comparison,
  type Entry,
} from './query.js'
export { diagnostics, type Diagnostic } from './diagnostics.js'
export {
  repositoryGrade,
  gradeLabels,
  gradeAreas,
  type Grade,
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
} from './contributor-comparison.js'
