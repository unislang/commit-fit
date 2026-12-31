/** @file Project immutable selection indexes into drill-down rows on demand. */
import {
  keys,
  type Report,
  type Commit,
  type Panel,
  type RevisionMarker,
  type TaskResult,
  type Reporting,
  type Evidence,
} from '@commit-fit/domain'
import { dispersion, type inventory, type coupling } from './signals.js'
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
 * Add a commit to the list kept for one label.
 * @param groups - Commits by label, updated in place.
 * @param label - Distinct label of the commit.
 * @param commit - Commit carrying the label.
 */
function collect(groups: Map<string, Commit[]>, label: string, commit: Commit) {
  const entries = groups.get(label) ?? []
  entries.push(commit)
  groups.set(label, entries)
}

/**
 * Count each commit once per distinct label and rank by volume.
 * @param commits - Selected commits.
 * @param extract - Label extractor.
 * @returns Ranked entries with correction, test and review counts.
 */
function group(commits: Commit[], extract: (c: Commit) => string[]) {
  const groups = new Map<string, Commit[]>()
  for (const commit of commits)
    for (const value of new Set(extract(commit))) collect(groups, value, commit)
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

type Source = {
  report: Report
  commits: Commit[]
  policy: Reporting
  ids: ReadonlySet<string>
  flagged: () => Commit[]
  files: () => ReturnType<typeof inventory>
  fileRows: () => Entry[]
  connections: () => ReturnType<typeof coupling>
  observed: () => ReturnType<typeof inventory>
  evidence: () => Evidence[]
  markers: () => RevisionMarker[]
  experiments: () => {
    pr: string
    model: string
    task: TaskResult
  }[]
}
/**
 * Preserve the file evidence counts independently of display labels.
 * @param files - Ranked file index.
 * @returns Drill-down rows for impact and ownership.
 */
export function fileEntries(files: ReturnType<typeof inventory>) {
  return files.map((f) => ({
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
  }))
}
export const panels: Record<Panel, (source: Source) => Entry[]> = {
  /** Read this panel on demand.
   * @param source - Selected history and memoized indexes.
   * @returns Selected revisions with findings in review order.
   */
  priority({ flagged }) {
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
   * @param source - Selected history and memoized indexes.
   * @returns Frequently touched paths with exactly one observed contributor.
   */
  ownership({ files, fileRows }) {
    const paths = files()
    return fileRows().filter(
      (_, i) => paths[i]?.frequent && paths[i].authors.length === 1,
    )
  },
  /** Read this panel on demand.
   * @param source - Selected history and memoized indexes.
   * @returns All touched paths with direct and association-only commit counts.
   */
  impact({ fileRows }) {
    return fileRows()
  },
  /** Read this panel on demand.
   * @param source - Selected history and memoized indexes.
   * @returns Qualifying pairs and their shared commit IDs within the work budget.
   */
  coupling({ connections }) {
    return connections().coupled.map((pair) =>
      row(pair.a, pair.ids.length, 'With ' + pair.b, pair.ids),
    )
  },
  /** Read this panel on demand.
   * @param source - Selected history and memoized indexes.
   * @returns Dispersed changes ranked by entropy of line churn.
   */
  entropy({ commits, policy }) {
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
   * @param source - Selected history and memoized indexes.
   * @returns Change counts by inferred feature.
   */
  features({ commits }) {
    return group(commits, (c) => [c.feature])
  },
  /** Read this panel on demand.
   * @param source - Selected history and memoized indexes.
   * @returns Change counts by author month, newest first.
   */
  activity({ commits }) {
    return group(commits, (c) => keys(c, 'Month')).sort((a, b) =>
      b.label.localeCompare(a.label),
    )
  },
  /** Read this panel on demand.
   * @param source - Selected history and memoized indexes.
   * @returns Change counts by conventional commit type.
   */
  work({ commits }) {
    return group(commits, (c) => [c.type])
  },
  /** Read this panel on demand.
   * @param source - Selected history and memoized indexes.
   * @returns Overlapping category counts with one vote per tag per commit.
   */
  tags({ commits }) {
    return group(commits, (c) => keys(c, 'Tag'))
  },
  /** Read this panel on demand.
   * @param source - Selected history and memoized indexes.
   * @returns Changes touching policy-defined risk tags.
   */
  controls({ commits, policy }) {
    return group(commits, (c) =>
      keys(c, 'Tag').filter((tag) => policy.riskTags.includes(tag)),
    )
  },
  /** Read this panel on demand.
   * @param source - Selected history and memoized indexes.
   * @returns Commit counts by review rule, deduplicated within each change.
   */
  findings({ commits }) {
    return group(commits, (c) => c.findings.map((f) => f.rule))
  },
  /** Read this panel on demand.
   * @param source - Selected history and memoized indexes.
   * @returns Changes with high severity or execution and disabled-check warnings.
   */
  security({ commits }) {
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
   * @param source - Selected history and memoized indexes.
   * @returns Positive per-function deltas outside baseline inventory.
   */
  complexity({ commits }) {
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
   * @param source - Selected history and memoized indexes.
   * @returns Linked fix and revert evidence for selected originals.
   */
  followups({ report, ids }) {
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
   * @param source - Selected history and memoized indexes.
   * @returns Classified paths by frequency and peak measured function complexity.
   */
  matrix({ observed }) {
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
   * @param source - Selected history and memoized indexes.
   * @returns Linked events including records ineligible for quality comparisons.
   */
  evidence({ evidence }) {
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
   * @param source - Selected history and memoized indexes.
   * @returns Git tags and imported release events in the selection.
   */
  releases({ markers, evidence }) {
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
   * @param source - Selected history and memoized indexes.
   * @returns Replay trial counts for tasks linked to selected commits.
   */
  experiments({ experiments }) {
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
