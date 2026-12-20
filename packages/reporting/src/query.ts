/** @file Share an immutable repository index and lazily compute just the requested role panels. */
import { scopeCommit, type FileScope } from './file-scope.js'
import { diagnostics } from './diagnostics.js'
import { changeOutcomes } from './change-outcomes.js'
import { replayOutcomes } from './replay-outcomes.js'
import { reviewHistory } from './review-history.js'
import {
  defaults,
  keys,
  type Commit,
  type Panel,
  type Report,
  type View,
} from '@commit-fit/domain'
import { repositoryGrade } from './grade.js'
import { coupling, inventory, dispersion } from './signals.js'
/** One panel row with supporting revision IDs. File counts distinguish located evidence from shared commits. */
export interface Entry {
  pathExamples?: string[]
  fileEvidence?: { direct: number; associatedOnly: number }
  label: string
  value: number
  detail: string
  ids: string[]
}
/**
 * Associate a displayed measure with its supporting revisions.
 * @param label - Display label.
 * @param value - Numeric measure.
 * @param detail - Supporting explanation.
 * @param ids - Associated commit IDs.
 * @returns A drill-down entry.
 */
const row = (
  label: string,
  value: number,
  detail: string,
  ids: string[],
): Entry => ({ label, value, detail, ids })
/**
 * Format report counts consistently across environments.
 * @param value - Numeric count.
 * @returns US English display string.
 */
const n = (value: number) => value.toLocaleString('en-US')
const corrective = new Set(['fix', 'regression', 'defect', 'revert'])

/**
 * Count each commit once per distinct label and rank by volume.
 * @param commits - Selected commits.
 * @param extract - Label extractor.
 * @returns Ranked entries with correction, test and review counts.
 */
function group(commits: Commit[], extract: (c: Commit) => string[]) {
  const groups = new Map<string, Commit[]>()
  for (const commit of commits)
    for (const value of new Set(extract(commit))) {
      const entries = groups.get(value) ?? []
      entries.push(commit)
      groups.set(value, entries)
    }
  return [...groups]
    .map(([label, items]) =>
      row(
        label,
        items.length,
        n(items.filter((c) => corrective.has(c.type)).length) +
          ' corrective · ' +
          n(items.filter((c) => keys(c, 'Tag').includes('Tests')).length) +
          ' touching tests · ' +
          n(items.filter((c) => c.findings.length).length) +
          ' flagged',
        items.map((c) => c.id),
      ),
    )
    .sort((a, b) => b.value - a.value)
}

/**
 * Retain a computation only within the lifetime of its owning selection.
 * @param compute - Pure projection over a fixed source.
 * @returns A reader that evaluates its source once.
 */
function memo<T>(compute: () => T) {
  let value: T | undefined
  return () => (value ??= compute())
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
  const flagged = memo(() => {
    const ranks = new Map(
      review()
        .queue.map((entry, index) => [entry.id, index] as const)
        .reverse(),
    )
    return commits
      .filter((c) => c.findings.length)
      .sort((a, b) => Number(ranks.get(a.id)) - Number(ranks.get(b.id)))
  })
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
    (report.experiments ?? []).flatMap((run) =>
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
    ),
  )
  const checks = memo(() =>
    diagnostics(commits, evidence(), experiments(), policy),
  )
  const fileRows = memo(() =>
    files().map((f) => ({
      ...row(
        f.path,
        f.ids.length,
        n(f.churn) +
          ' lines · ' +
          n(f.flags) +
          ' direct · ' +
          n(f.associatedOnly) +
          ' associated only · ' +
          f.authors.join(', '),
        f.ids,
      ),
      fileEvidence: { direct: f.flags, associatedOnly: f.associatedOnly },
    })),
  )
  const panels: Record<Panel, Entry[]> = {
    /** Read this panel on demand.
     * @returns Selected revisions with findings in review order.
     */
    get priority() {
      return flagged().map((c) =>
        row(
          c.title,
          c.findings.length,
          c.id.slice(0, 9) +
            ' · ' +
            [...new Set(c.findings.map((f) => f.rule))].join(', '),
          [c.id],
        ),
      )
    },
    /** Read this panel on demand.
     * @returns Frequently touched paths with exactly one observed contributor.
     */
    get ownership() {
      const paths = files()
      return fileRows().filter(
        (_, i) => paths[i]?.frequent && paths[i].authors.length === 1,
      )
    },
    /** Read this panel on demand.
     * @returns All touched paths with direct and association-only commit counts.
     */
    get impact() {
      return fileRows()
    },
    /** Read this panel on demand.
     * @returns Qualifying pairs and their shared commit IDs within the work budget.
     */
    get coupling() {
      return connections().coupled.map((pair) =>
        row(pair.a, pair.ids.length, 'With ' + pair.b, pair.ids),
      )
    },
    /** Read this panel on demand.
     * @returns Dispersed changes ranked by entropy of line churn.
     */
    get entropy() {
      return dispersion(commits, policy).map((s) =>
        row(
          s.title,
          Math.round(s.share * 100),
          s.bits.toFixed(2) + ' bits · ' + n(s.files) + ' paths with churn',
          [s.id],
        ),
      )
    },
    /** Read this panel on demand.
     * @returns Change counts by inferred feature.
     */
    get features() {
      return group(commits, (c) => [c.feature])
    },
    /** Read this panel on demand.
     * @returns Change counts by author month, newest first.
     */
    get activity() {
      return group(commits, (c) => keys(c, 'Month')).sort((a, b) =>
        b.label.localeCompare(a.label),
      )
    },
    /** Read this panel on demand.
     * @returns Change counts by conventional commit type.
     */
    get work() {
      return group(commits, (c) => [c.type])
    },
    /** Read this panel on demand.
     * @returns Overlapping category counts with one vote per tag per commit.
     */
    get tags() {
      return group(commits, (c) => keys(c, 'Tag'))
    },
    /** Read this panel on demand.
     * @returns Changes touching policy-defined risk tags.
     */
    get controls() {
      return group(commits, (c) =>
        keys(c, 'Tag').filter((tag) => policy.riskTags.includes(tag)),
      )
    },
    /** Read this panel on demand.
     * @returns Commit counts by review rule, deduplicated within each change.
     */
    get findings() {
      return group(commits, (c) => c.findings.map((f) => f.rule))
    },
    /** Read this panel on demand.
     * @returns Changes with high severity or execution and disabled-check warnings.
     */
    get security() {
      return group(commits, (c) =>
        c.findings
          .filter(
            (f) =>
              f.severity === 'high' ||
              f.rule === 'Disabled checks' ||
              f.rule === 'Dynamic execution',
          )
          .map((f) => f.rule),
      )
    },
    /** Read this panel on demand.
     * @returns Positive per-function deltas outside baseline inventory.
     */
    get complexity() {
      return commits
        .filter((c) => !c.baseline)
        .flatMap((c) =>
          c.files.flatMap((f) =>
            (f.complexity?.functions ?? [])
              .filter((fn) => fn.delta > 0)
              .map((fn) =>
                row(
                  fn.name,
                  fn.delta,
                  f.path + ' · ' + n(fn.before) + ' → ' + n(fn.after),
                  [c.id],
                ),
              ),
          ),
        )
        .sort((a, b) => b.value - a.value)
    },
    /** Read this panel on demand.
     * @returns Linked fix and revert evidence for selected originals.
     */
    get followups() {
      return report.profiles.flatMap((p) =>
        p.signals
          .filter((s) => ids.has(s.id))
          .map((s) =>
            row(
              s.kind + ' · ' + s.id.slice(0, 9),
              1,
              s.date.slice(0, 10) + ' · follow-up ' + s.source.slice(0, 9),
              [s.id, s.source],
            ),
          ),
      )
    },
    /** Read this panel on demand.
     * @returns Classified paths by frequency and peak measured function complexity.
     */
    get matrix() {
      return [true, false].flatMap((complex) =>
        [true, false].map((frequent) => {
          const matches = observed().filter(
            (f) => f.complex === complex && f.frequent === frequent,
          )
          const pathExamples = matches.slice(0, 3).map((f) => f.path)
          return {
            pathExamples,
            ...row(
              (complex ? 'Higher' : 'Lower') +
                ' complexity · ' +
                (frequent ? 'frequent' : 'occasional'),
              matches.length,
              pathExamples.join(', '),
              [...new Set(matches.flatMap((f) => f.ids))],
            ),
          }
        }),
      )
    },
    /** Read this panel on demand.
     * @returns Linked events including records ineligible for quality comparisons.
     */
    get evidence() {
      return evidence().map((event) =>
        row(
          event.kind + ' · ' + event.label,
          1,
          [event.source, event.status, event.date.slice(0, 10)].join(' · '),
          [event.commit],
        ),
      )
    },
    /** Read this panel on demand.
     * @returns Git tags and imported release events in the selection.
     */
    get releases() {
      return [
        ...markers().map((t) =>
          row(t.name, 1, 'Git tag · ' + t.commit.slice(0, 9), [t.commit]),
        ),
        ...evidence()
          .filter((e) => e.kind === 'release')
          .map((e) => row(e.label, 1, e.status, [e.commit])),
      ]
    },
    /** Read this panel on demand.
     * @returns Replay trial counts for tasks linked to selected commits.
     */
    get experiments() {
      return experiments().map(({ pr, model, task }) =>
        row(
          pr + ' / ' + task.id,
          task.trials.length,
          model + ' · ' + task.oracle,
          task.commits,
        ),
      )
    },
  }
  const cache = new Map<Panel, Entry[]>()
  /**
   * Reuse a rendered dimension on role changes without retaining earlier filter selections.
   * @param key - Panel identifier.
   * @returns Matching entries.
   */
  function read(key: Panel) {
    const entries = cache.get(key) ?? panels[key]
    cache.set(key, entries)
    return entries
  }
  return {
    read,
    panels,
    review,
    files,
    connections,
    observed,
    outcomes,
    checks,
    experiments,
    policy,
    nonMerge: commits.length,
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
    panels: { ...q.panels },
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
  panels: Partial<Record<Panel, Entry[]>>
  comparison: Comparison | null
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
  if (!scope || (!scope.project && !scope.language))
    return selection(report, rows, lookup)
  const commits = report.commits.map((c) => scopeCommit(c, scope))
  const index = new Map(commits.map((c) => [c.id, c]))
  const selected = rows.flatMap((c) => {
    const row = index.get(c.id)
    return row?.files.length ? [row] : []
  })
  return selection({ ...report, commits }, selected, index)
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
  let current:
    | { key: string; rows: readonly Commit[]; q: ReturnType<typeof selection> }
    | undefined
  /**
   * Read only panels required by this view.
   * @param rows - Selected revisions from this report.
   * @param view - Role and requested panel list.
   * @param scope - Active project and language restrictions.
   * @returns Materialized role data safe for structured cloning.
   */
  return (rows: Commit[], view: View, scope?: FileScope): RoleResult => {
    const key = JSON.stringify(scope)
    const previous = current?.rows ?? []
    if (
      !current ||
      current.key !== key ||
      previous.length !== rows.length ||
      rows.some((row, i) => previous[i] !== row)
    ) {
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
 * Materialize an explicitly requested subset without exposing the caches.
 * @param q - Current selection readers.
 * @param view - Requested panels and outcome preferences.
 * @returns Independent serializable role output.
 */
function project(q: ReturnType<typeof selection>, view: View): RoleResult {
  const panels: RoleResult['panels'] = {}
  for (const key of new Set(view.panels)) panels[key] = q.read(key)
  const files = view.panels.some((k) =>
    ['ownership', 'impact', 'matrix'].includes(k),
  )
    ? q.files()
    : null
  const { skipped, budgetSkipped, hubs } = view.panels.includes('coupling')
    ? q.connections()
    : { skipped: 0, budgetSkipped: 0, hubs: [] }
  const comparison =
    view.name === 'Engineering' || view.panels.includes('experiments')
      ? {
          outcomes: q.outcomes(),
          experiments: q.experiments(),
          diagnostics: q.checks(),
        }
      : null
  return {
    policy: q.policy,
    nonMerge: q.nonMerge,
    paths: files ? files.length : null,
    measured: files ? q.observed().length : 0,
    skipped,
    budgetSkipped,
    hubs,
    panels,
    comparison,
  }
}
