/** @file Build role-specific insight data shared by exports and the interactive dashboard. */

import { reviewHistory } from './review-history.js'
export { reviewHistory, priorities, type ReviewItem } from './review-history.js'
export * from './quality.js'
export { selectionSummary, portfolioEntry } from './summary.js'
import {
  defaults,
  keys,
  type Report,
  type Commit,
  type Panel,
} from '@commit-fit/domain'
import { signals } from './signals.js'
export { sinceRevision } from './signals.js'
export { views, labels } from './views.js'

export interface Entry {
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
 * Compute role panels over a selection while retaining report context.
 * @param report - Complete repository report.
 * @param selected - Optional filtered history.
 * @returns Panel entries, supporting records and replay summaries.
 */
export function insights(report: Report, selected: Commit[] = report.commits) {
  const policy = report.reporting ?? defaults.reporting
  const commits = selected.filter((c) => c.parents.length < 2)
  const selectedIds = new Set(selected.map((c) => c.id))
  const ids = new Set(commits.map((c) => c.id))
  const { inventory, coupled, spread, skipped, hubs } = signals(commits, policy)
  const observed = inventory.filter((f) => f.peak !== null)
  const review = reviewHistory(
    report.commits,
    policy.functionComplexity,
    selected,
  )
  const ranks = new Map(
    review.queue.map((entry, index) => [entry.id, index] as const).reverse(),
  )
  const flagged = commits
    .filter((c) => c.findings.length)
    .sort((a, b) => Number(ranks.get(a.id)) - Number(ranks.get(b.id)))
  const markers = (report.revisions ?? []).filter((t) =>
    selectedIds.has(t.commit),
  )
  const evidence = (report.evidence ?? []).filter((item) =>
    selectedIds.has(item.commit),
  )
  const experiments = (report.experiments ?? []).flatMap((run) =>
    run.results
      .filter((task) => task.commits.some((id) => selectedIds.has(id)))
      .map((task) => ({
        pr: run.pr,
        model: run.model,
        provider: run.provider,
        baselineHash: run.baselineHash,
        candidateHash: run.candidateHash,
        generated: run.generated,
        task,
      })),
  )
  const fileRows = inventory.map((f) =>
    row(
      f.path,
      f.ids.length,
      n(f.churn) +
        ' lines · ' +
        n(f.flags) +
        ' flagged · ' +
        f.authors.join(', '),
      f.ids,
    ),
  )
  const panels: Record<Panel, Entry[]> = {
    priority: flagged.map((c) =>
      row(
        c.title,
        c.findings.length,
        c.id.slice(0, 9) +
          ' · ' +
          [...new Set(c.findings.map((f) => f.rule))].join(', '),
        [c.id],
      ),
    ),
    ownership: fileRows.filter(
      (_, i) => inventory[i]?.frequent && inventory[i].authors.length === 1,
    ),
    impact: fileRows,
    coupling: coupled.map((pair) =>
      row(pair.a, pair.ids.length, 'With ' + pair.b, pair.ids),
    ),
    entropy: spread.map((s) =>
      row(
        s.title,
        Math.round(s.share * 100),
        s.bits.toFixed(2) + ' bits · ' + n(s.files) + ' paths with churn',
        [s.id],
      ),
    ),
    features: group(commits, (c) => [c.feature]),
    activity: group(commits, (c) => keys(c, 'Month')).sort((a, b) =>
      b.label.localeCompare(a.label),
    ),
    work: group(commits, (c) => [c.type]),
    tags: group(commits, (c) => keys(c, 'Tag')),
    controls: group(commits, (c) =>
      keys(c, 'Tag').filter((tag) => policy.riskTags.includes(tag)),
    ),
    findings: group(commits, (c) => c.findings.map((f) => f.rule)),
    security: group(commits, (c) =>
      c.findings
        .filter(
          (f) =>
            f.severity === 'high' ||
            f.rule === 'Disabled checks' ||
            f.rule === 'Dynamic execution',
        )
        .map((f) => f.rule),
    ),
    complexity: commits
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
      .sort((a, b) => b.value - a.value),
    followups: report.profiles.flatMap((p) =>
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
    ),
    matrix: [true, false].flatMap((complex) =>
      [true, false].map((frequent) => {
        const matches = observed.filter(
          (f) => f.complex === complex && f.frequent === frequent,
        )
        return row(
          (complex ? 'Higher' : 'Lower') +
            ' complexity · ' +
            (frequent ? 'frequent' : 'occasional'),
          matches.length,
          matches
            .slice(0, 3)
            .map((f) => f.path)
            .join(', '),
          [...new Set(matches.flatMap((f) => f.ids))],
        )
      }),
    ),
    evidence: evidence.map((event) =>
      row(
        event.kind + ' · ' + event.label,
        1,
        [event.source, event.status, event.date.slice(0, 10)].join(' · '),
        [event.commit],
      ),
    ),
    releases: [
      ...markers.map((t) =>
        row(t.name, 1, 'Git tag · ' + t.commit.slice(0, 9), [t.commit]),
      ),
      ...evidence
        .filter((e) => e.kind === 'release')
        .map((e) => row(e.label, 1, e.status, [e.commit])),
    ],
    experiments: experiments.map(({ pr, model, task }) =>
      row(
        pr + ' / ' + task.id,
        task.trials.length,
        model + ' · ' + task.oracle,
        task.commits,
      ),
    ),
  }
  return {
    review,
    head: report.head,
    generated: report.generated,
    policy,
    nonMerge: commits.length,
    measured: observed.length,
    paths: inventory.length,
    skipped,
    hubs,
    panels,
    experiments,
  }
}
