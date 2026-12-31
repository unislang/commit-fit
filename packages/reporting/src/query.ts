/** @file Share an immutable repository index and lazily compute just the requested role panels. */
import { scopeCommit, type FileScope } from './file-scope.js'
import { diagnostics } from './diagnostics.js'
import { changeOutcomes, type ChangeOutcomes } from './change-outcomes.js'
import { replayOutcomes, type ReplayOutcomes } from './replay-outcomes.js'
import { reviewHistory } from './review-history.js'
import {
  defaults,
  type Commit,
  type Panel,
  type Report,
  type View,
  type TaskResult,
} from '@commit-fit/domain'
import { repositoryGrade } from './grade.js'
import { coupling, inventory } from './signals.js'
import { panels, fileEntries, type Entry } from './query-panels.js'
export type { Entry } from './query-panels.js'
/**
 * Retain a computation only within the lifetime of its owning selection.
 * @param compute - Pure projection over a fixed source.
 * @returns A reader that evaluates its source once.
 */
function memo<T>(compute: () => T) {
  let value: T | undefined
  return () => (value ??= compute())
}

/** A replay task linked to the selection, with its recomputed assessment. */
export type ExperimentRun = {
  pr: string
  model: string
  provider: string
  baselineHash: string
  candidateHash: string
  generated: string
  task: TaskResult
  outcomes: ReplayOutcomes
}
/** Panel rows keyed by panel. */
export type PanelEntries = Partial<Record<Panel, Entry[]>>

/**
 * Prepare replay results only for linked tasks within a selection.
 * @param report - Immutable snapshot.
 * @param selectedIds - Selected revision IDs.
 * @param outcomes - Deferred trial comparison settings.
 * @returns Matching trials and their recomputed assessments.
 */
function relatedExperiments(
  report: Report,
  selectedIds: ReadonlySet<string>,
  outcomes: () => ChangeOutcomes,
): ExperimentRun[] {
  return (report.experiments ?? []).flatMap((run) =>
    run.results
      .filter((task) => task.commits.some((id) => selectedIds.has(id)))
      .map((task) => {
        const result = replayOutcomes(task, outcomes().settings.minimumTrials)
        return {
          pr: run.pr,
          model: run.model,
          provider: run.provider,
          baselineHash: run.baselineHash,
          candidateHash: run.candidateHash,
          generated: run.generated,
          task: { ...task, summary: result.summary },
          outcomes: result,
        }
      }),
  )
}
/**
 * Sort actionable commits by their first occurrence in the review queue.
 * @param commits - Eligible revisions.
 * @param review - Review results for the active selection.
 * @returns Revisions with findings in priority order.
 */
function ranked(commits: Commit[], review: ReturnType<typeof reviewHistory>) {
  const ranks = new Map(
    review.queue.map((entry, index) => [entry.id, index] as const).reverse(),
  )
  return commits
    .filter((c) => c.findings.length)
    .sort((a, b) => Number(ranks.get(a.id)) - Number(ranks.get(b.id)))
}
/**
 * Build revision and path indexes without computing unused projections.
 * @param report - Immutable report.
 * @param selected - Requested history.
 * @returns Base selection with deferred file and review projections.
 */
function indexes(report: Report, selected: Commit[]) {
  const policy = report.reporting ?? defaults.reporting
  const commits = selected.filter(
    (c) => c.parents.length < 2 && !c.diffUnavailable,
  )
  const selectedIds = new Set(selected.map((c) => c.id))
  const ids = new Set(commits.map((c) => c.id))
  const files = memo(() => inventory(commits, policy))
  const connections = memo(() => coupling(commits, policy))
  const observed = memo(() => files().filter((f) => f.peak !== null))
  const review = memo(() =>
    reviewHistory(report.commits, policy.functionComplexity, selected),
  )
  const flagged = memo(() => ranked(commits, review()))
  const fileRows = memo(() => fileEntries(files()))
  return {
    policy,
    commits,
    selectedIds,
    ids,
    files,
    connections,
    observed,
    review,
    flagged,
    fileRows,
  }
}
/**
 * Bind independently memoized evidence and outcome readers.
 * @param report - Immutable report.
 * @param selected - Requested history.
 * @param lookup - Parent resolver.
 * @returns Projection inputs shared by role queries and full exports.
 */
function selectionSource(
  report: Report,
  selected: Commit[],
  lookup: ReadonlyMap<string, Commit>,
) {
  const base = indexes(report, selected)
  const { commits, selectedIds, policy } = base
  const markers = memo(() =>
    (report.revisions ?? []).filter((t) => selectedIds.has(t.commit)),
  )
  const evidence = memo(() =>
    (report.evidence ?? []).filter((item) => selectedIds.has(item.commit)),
  )
  const outcomes = memo(() =>
    changeOutcomes(report.commits, commits, policy, lookup),
  )

  const experiments = memo(() =>
    relatedExperiments(report, selectedIds, outcomes),
  )
  const checks = memo(() =>
    diagnostics(commits, evidence(), experiments(), policy),
  )

  return {
    ...base,
    report,
    markers,
    evidence,
    outcomes,
    experiments,
    checks,
    nonMerge: commits.length,
  }
}
/**
 * Build a single selection with deferred indexes shared by overlapping roles.
 * @param report - Repository snapshot.
 * @param selected - Immutable selected revisions in report order.
 * @param lookup - Parent resolver shared by successive selections.
 * @returns Lazy panel and evidence readers.
 */
function selection(
  report: Report,
  selected: Commit[],
  lookup: ReadonlyMap<string, Commit>,
) {
  const source = selectionSource(report, selected, lookup)
  const cache = new Map<Panel, Entry[]>()
  /**
   * Reuse a rendered dimension on role changes without retaining earlier filter selections.
   * @param key - Panel identifier.
   * @returns Matching entries.
   */
  function read(key: Panel) {
    const entries = cache.get(key) ?? panels[key](source)
    cache.set(key, entries)
    return entries
  }
  return { ...source, read }
}
/**
 * Evaluate each panel once for an export, preserving the typed panel keys.
 * @param read - Cached panel reader for the selected history.
 * @returns Serializable complete set of projections.
 */
function allPanels(read: (key: Panel) => Entry[]) {
  return {
    priority: read('priority'),
    ownership: read('ownership'),
    impact: read('impact'),
    coupling: read('coupling'),
    entropy: read('entropy'),
    features: read('features'),
    activity: read('activity'),
    work: read('work'),
    tags: read('tags'),
    controls: read('controls'),
    findings: read('findings'),
    security: read('security'),
    complexity: read('complexity'),
    followups: read('followups'),
    matrix: read('matrix'),
    evidence: read('evidence'),
    releases: read('releases'),
    experiments: read('experiments'),
  }
}
/**
 * Materialize complete results for CLI consumers. Browser roles use the narrower query.
 * @param report - Complete repository report.
 * @param selected - Optional filtered history.
 * @returns Serializable complete insights and supporting records.
 */
export function insights(report: Report, selected: Commit[] = report.commits) {
  const q = selection(
    report,
    selected,
    new Map(report.commits.map((c) => [c.id, c])),
  )
  const paths = q.files()
  const { skipped, budgetSkipped, hubs } = q.connections()
  return {
    repositoryGrade: repositoryGrade(report),
    review: q.review(),
    head: report.head,
    generated: report.generated,
    policy: q.policy,
    nonMerge: q.nonMerge,
    measured: q.observed().length,
    paths: paths.length,
    skipped,
    budgetSkipped,
    hubs,
    panels: allPanels(q.read),
    diagnostics: q.checks(),
    outcomes: q.outcomes(),
    experiments: q.experiments(),
  }
}

export type Comparison = Pick<
  ReturnType<typeof insights>,
  'outcomes' | 'experiments' | 'diagnostics'
>
export type RoleResult = Pick<
  ReturnType<typeof insights>,
  'policy' | 'nonMerge' | 'measured' | 'skipped' | 'budgetSkipped' | 'hubs'
> & {
  paths: number | null
  panels: PanelEntries
  comparison: Comparison | null
}

type Selection = ReturnType<typeof selection>
type Cached = { key: string; rows: readonly Commit[]; q: Selection }
const filePanels = ['ownership', 'impact', 'matrix']

/**
 * Detect a scope that restricts at least one file dimension.
 * @param scope - File dimensions shared with the browser.
 * @returns Whether a project or language is selected.
 */
function restricts(scope: FileScope) {
  return Boolean(scope.project || scope.language)
}

/**
 * Keep parent paths and review history in the same scope as the selected file totals.
 * @param report - Immutable repository snapshot.
 * @param rows - Ordered selection to project.
 * @param lookup - Full history index for unrestricted reads.
 * @param scope - Optional file dimensions shared with the browser.
 * @returns A single selection with matching ancestor evidence.
 */
function scopedSelection(
  report: Report,
  rows: Commit[],
  lookup: ReadonlyMap<string, Commit>,
  scope?: FileScope,
) {
  if (!scope || !restricts(scope)) return selection(report, rows, lookup)
  const commits = report.commits.map((c) => scopeCommit(c, scope))
  const index = new Map(commits.map((c) => [c.id, c]))
  const selected = rows.flatMap((c) => {
    const row = index.get(c.id)
    return row?.files.length ? [row] : []
  })
  return selection({ ...report, commits }, selected, index)
}

/**
 * Compare two selections by commit identity and order.
 * @param previous - Rows of the cached selection.
 * @param rows - Rows of the incoming request.
 * @returns Whether both hold the same commit objects in the same order.
 */
function sameRows(previous: readonly Commit[], rows: readonly Commit[]) {
  return (
    previous.length === rows.length &&
    rows.every((row, i) => previous[i] === row)
  )
}

/**
 * Decide whether the cached selection still answers a request.
 * @param current - Cached selection, if any.
 * @param key - Serialized scope of the request.
 * @param rows - Rows of the request.
 * @returns Whether scope, membership and order are unchanged.
 */
function reusable(
  current: Cached | undefined,
  key: string,
  rows: readonly Commit[],
): current is Cached {
  return (
    current !== undefined && current.key === key && sameRows(current.rows, rows)
  )
}

/**
 * Resolve a role against one immutable snapshot. Commit identity preserves order and
 * invalidates the entire selection cache whenever membership or content changes.
 * @param report - Repository in parent-first order.
 * @param lookup - Complete immutable revision index populated incrementally by the worker when supplied.
 * @returns A bounded query service that shares indexes across panel requests.
 */
export function roleQuery(
  report: Report,
  lookup: ReadonlyMap<string, Commit> = new Map(
    report.commits.map((c) => [c.id, c]),
  ),
) {
  let current: Cached | undefined
  /**
   * Read only panels required by this view.
   * @param rows - Selected revisions from this report.
   * @param view - Role and requested panel list.
   * @param scope - Active project and language restrictions.
   * @returns Materialized role data safe for structured cloning.
   */
  return (rows: Commit[], view: View, scope?: FileScope): RoleResult => {
    const key = JSON.stringify(scope)
    if (!reusable(current, key, rows)) {
      const snapshot = rows.slice()
      current = {
        key,
        rows: snapshot,
        q: scopedSelection(report, snapshot, lookup, scope),
      }
    }
    return project(current.q, view)
  }
}

/**
 * Read each requested panel once.
 * @param q - Current selection readers.
 * @param view - Requested panels.
 * @returns Panel data keyed by panel name.
 */
function panelEntries(q: Selection, view: View) {
  const panels: PanelEntries = {}
  for (const key of new Set(view.panels)) panels[key] = q.read(key)
  return panels
}

/**
 * Count changed and measured paths only for views with file panels.
 * @param q - Current selection readers.
 * @param view - Requested panels.
 * @returns Path counts, with a null path total when no file panel was requested.
 */
function fileCounts(q: Selection, view: View) {
  if (!view.panels.some((k) => filePanels.includes(k)))
    return { paths: null, measured: 0 }
  return { paths: q.files().length, measured: q.observed().length }
}

/**
 * Read co-change limits and hubs only for views with the coupling panel.
 * @param q - Current selection readers.
 * @param view - Requested panels.
 * @returns Connection statistics, empty when coupling was not requested.
 */
function connectionCounts(q: Selection, view: View) {
  return view.panels.includes('coupling')
    ? q.connections()
    : { skipped: 0, budgetSkipped: 0, hubs: [] }
}

/**
 * Build outcome comparisons for the Engineering role or an experiments panel.
 * @param q - Current selection readers.
 * @param view - Role name and requested panels.
 * @returns Outcomes, experiments and diagnostics, or null when not requested.
 */
function comparisonFor(q: Selection, view: View) {
  return view.name === 'Engineering' || view.panels.includes('experiments')
    ? {
        outcomes: q.outcomes(),
        experiments: q.experiments(),
        diagnostics: q.checks(),
      }
    : null
}

/**
 * Materialize an explicitly requested subset without exposing the caches.
 * @param q - Current selection readers.
 * @param view - Requested panels and outcome preferences.
 * @returns Independent serializable role output.
 */
function project(q: Selection, view: View): RoleResult {
  const panels = panelEntries(q, view)
  const { paths, measured } = fileCounts(q, view)
  const { skipped, budgetSkipped, hubs } = connectionCounts(q, view)
  return {
    policy: q.policy,
    nonMerge: q.nonMerge,
    paths,
    measured,
    skipped,
    budgetSkipped,
    hubs,
    panels,
    comparison: comparisonFor(q, view),
  }
}
