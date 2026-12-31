/** @file Switch between Git and replay evidence, with drill-down to the underlying revisions. */

import type {
  ChangeOutcomes,
  Comparison as Results,
  ExperimentRun,
} from '@commit-fit/reporting'
import { el } from './element.js'
import { paginate } from './pagination.js'
import { comparisons } from './outcome-comparison.js'

type Inspect = (label: string, ids: string[]) => void

const trialCaptions = { title: 'Agent trials', toggle: 'Repository history' }
const historyCaptions = { title: 'Change outcomes', toggle: 'Agent trials' }

/**
 * Keep comparison assumptions and evidence gaps available below the results.
 * @param panel - Active evidence source.
 * @param trials - Whether the source is a replay task.
 */
function methodology(panel: HTMLElement, trials: boolean) {
  const limits = el(panel, 'details', undefined, 'outcome-gaps')
  el(limits, 'summary', 'How to read these results')
  el(
    limits,
    'p',
    trials
      ? 'The bar shows the candidate. The tick marks the baseline. Costs include failed attempts. Paired complexity savings use zero as the reference.'
      : 'The bar shows the latest change. The tick marks the median and the shaded range covers the middle half of earlier selected changes on the first-parent chain.',
  )
  el(
    limits,
    'p',
    'Each measure has its own scale. Above norm means a better result for that measure. Below norm means it merits a closer look. Expand a row for the sample size and review guidance.',
  )
  for (const [label, advice] of [
    [
      'Feature delivery',
      'Link independent acceptance checks and post-release outcomes. A feature title alone does not confirm delivery.',
    ],
    [
      'Rework',
      'Trace moved code, formatting and generated artifacts before calling a repeat edit a regression.',
    ],
    [
      'Agent loops',
      'Collect ordered, redacted action traces to distinguish repeated failed calls from intentional verification.',
    ],
    [
      'Test integrity',
      'Keep tests outside the editable workspace. Check for skipped assertions, changed fixtures and work outside the task boundary.',
    ],
    [
      'Durability',
      'Link follow-up fixes, rollbacks and incidents over the same observation period for each trial.',
    ],
  ] as const) {
    const row = el(limits, 'p')
    el(row, 'b', label + ' · ')
    row.append(advice)
  }
}

/**
 * Flag acceptance that rests on reported or unverified trial claims.
 * @param task - Region for the displayed task.
 * @param run - Matched task and its outcomes.
 */
function trialWarnings(task: HTMLElement, run: ExperimentRun) {
  if (run.outcomes.reportedOnly)
    el(
      task,
      'p',
      'Reported Docker acceptance · separate check results are missing for one or more passes.',
      'warn',
    )
  if (run.outcomes.discrepancies.length)
    el(
      task,
      'p',
      'Recomputed from trial records. Unverified claims omitted for ' +
        run.outcomes.discrepancies.join(', ') +
        '.',
      'warn',
    )
}

/**
 * Render one matched task with its pass counts, comparisons and commit link.
 * @param task - Region for the displayed task.
 * @param run - Matched task and its outcomes.
 * @param open - Show task changes in the log.
 */
function trial(task: HTMLElement, run: ExperimentRun, open: Inspect) {
  const { baseline, candidate, guard, rows } = run.outcomes
  const label = run.pr + ' / ' + run.task.id
  const meta = el(task, 'div', undefined, 'row outcome-context')
  el(meta, 'small', label + ' · ' + run.model + ' · ' + run.task.oracle)
  el(
    meta,
    'small',
    String(baseline.accepted) +
      '/' +
      String(baseline.attempts) +
      ' baseline passes → ' +
      String(candidate.accepted) +
      '/' +
      String(candidate.attempts) +
      ' candidate passes',
  )
  trialWarnings(task, run)
  comparisons(task, rows, true, guard, run.outcomes.noPasses)
  el(task, 'button', 'Inspect task changes', 'link').onclick = () => {
    open(label, run.task.commits)
  }
}

/**
 * Present one matched task at a time and preserve its commit links.
 * @param content - Destination region.
 * @param experiments - Matched tasks.
 * @param open - Show task changes in the log.
 */
function trialsView(
  content: HTMLElement,
  experiments: ExperimentRun[],
  open: Inspect,
) {
  if (!experiments.length) {
    el(
      content,
      'p',
      'No linked agent trials. Import a matched replay with --replay-report to measure acceptance and costs.',
    )
    return
  }
  const controls = el(content, 'div')
  const task = el(content, 'div')
  paginate(controls, experiments, 'tasks', { size: 1 }, (items) => {
    task.replaceChildren()
    for (const run of items) trial(task, run, open)
  })
}

/**
 * Summarize the latest revision and how much history it is compared with.
 * @param content - Destination region.
 * @param summary - Latest revision and its size.
 * @param priorCount - Number of earlier selected changes.
 */
function historyContext(
  content: HTMLElement,
  summary: string,
  priorCount: number,
) {
  const meta = el(content, 'div', undefined, 'row outcome-context')
  el(meta, 'small', summary)
  el(
    meta,
    'small',
    'Compared with ' +
      String(priorCount) +
      (priorCount === 1 ? ' prior change' : ' prior changes'),
  )
}

/**
 * Report generated lines only where the settings name generated paths.
 * @param outcomes - Historical readings and their settings.
 * @param generated - Generated lines in the latest change.
 * @returns A suffix for the size summary, or nothing.
 */
function generatedNote(outcomes: ChangeOutcomes, generated: number) {
  return outcomes.settings.artifactPaths.length
    ? ' · ' + generated.toLocaleString() + ' in generated files'
    : ''
}

/**
 * Show the latest eligible revision with links to its selected ancestors.
 * @param content - Destination region.
 * @param outcomes - Historical readings in reverse chronological order.
 * @param open - Show the selected revisions in the log.
 */
function historyView(
  content: HTMLElement,
  outcomes: ChangeOutcomes,
  open: Inspect,
) {
  const latest = outcomes.samples[0]
  if (!latest) {
    el(
      content,
      'p',
      'No single-parent revisions in this selection. Include more history to compare changes.',
    )
    return
  }
  const short = latest.id.slice(0, 9)
  const prior = outcomes.samples.slice(1).map((row) => row.id)
  const lines = latest.volume.toLocaleString() + ' lines changed'
  const note = generatedNote(outcomes, latest.generated)
  historyContext(content, short + ' · ' + lines + note, prior.length)
  comparisons(content, outcomes.rows, false)
  el(content, 'button', 'Inspect ' + short, 'link').onclick = () => {
    open('Commit ' + short, [latest.id])
  }
  if (prior.length)
    el(content, 'button', 'Inspect prior changes', 'link').onclick = () => {
      open('Comparison history', prior)
    }
}

/**
 * Show one comparison at a time without changing the report scope or active role.
 * @param root - Report region.
 * @param results - Shared report and export projection.
 * @param preferTrials - Start with trial evidence.
 * @param open - Drill into supporting changes.
 */
export function outcomeView(
  root: HTMLElement,
  results: Results,
  preferTrials: boolean,
  open: Inspect,
) {
  const panel = el(root, 'article', undefined, 'outcomes')
  const header = el(panel, 'div', undefined, 'row')
  const title = el(header, 'h2')
  const toggle = el(header, 'button', undefined, 'link')
  const content = el(panel, 'div')
  let trials = preferTrials
  /**
   * Keep the source switch mounted to retain keyboard focus when switching.
   */
  function show() {
    const captions = trials ? trialCaptions : historyCaptions
    title.textContent = captions.title
    toggle.textContent = captions.toggle
    content.replaceChildren()
    if (trials) trialsView(content, results.experiments, open)
    else historyView(content, results.outcomes, open)
    methodology(content, trials)
  }
  toggle.onclick = () => {
    trials = !trials
    show()
  }
  show()
}
