/** @file Guide reviewers from a breakdown of historical evidence to the revisions that need attention. */

import { defaults, type Report } from '@commit-fit/domain'
import {
  priorities,
  reviewHistory,
  type ReviewItem,
  type Reduction,
  type Priority,
} from '@commit-fit/reporting'
import { el } from './element.js'
import { reviewEvidence } from './review-evidence.js'

type Entry = ReviewItem | Reduction
type Tone = Priority | 'Above' | 'Below'
type Group = {
  name: string
  tone: Tone
  action: string
  items: Entry[]
}
type View = { items: Entry[]; name: string; prompt: string; groups: Group[] }
type History = ReturnType<typeof reviewHistory>
const labels = {
  High: 'Verify impact first',
  Elevated: 'Inspect the change next',
  Review: 'Check during routine review',
  Context: 'Read for background',
}
const symbols: Record<Tone, string> = {
  High: 'M8 2h8l6 6v8l-6 6H8l-6-6V8Z M12 7v6m0 4h.01',
  Elevated: 'M12 3 1.75 21h20.5Z M12 9v5m0 3h.01',
  Review: 'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M16 16l6 6',
  Context: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M12 11v6m0-10h.01',
  Above: 'M5 4l14 6-14 6M5 20h14',
  Below: 'M19 5 5 12l14 7',
}

/**
 * Group review events by urgency and reductions by what remains at the changed revision.
 * @param queue - Historical observations in priority order.
 * @param improved - Confirmed score reductions.
 * @param threshold - Inclusive complexity review threshold.
 * @returns The two independent filter sets, with zero counts preserved.
 */
function breakdown(
  queue: ReviewItem[],
  improved: Reduction[],
  threshold: number,
) {
  const findings: Group[] = priorities.map((level) => ({
    name: level,
    tone: level,
    action: labels[level],
    items: queue.filter((entry) => entry.priority === level),
  }))
  const watch = improved.filter((entry) => entry.after >= threshold)
  const reductions: Group[] = [
    {
      name: 'Still needs review',
      tone: 'Above',
      action: 'At or above ' + String(threshold) + ' after the change',
      items: watch,
    },
    {
      name: 'Below threshold',
      tone: 'Below',
      action: 'Under ' + String(threshold) + ' after the change',
      items: improved.filter((entry) => entry.after < threshold),
    },
  ]
  return { findings, reductions, remaining: watch.length }
}

/**
 * Draw a decorative outline symbol alongside its explicit text equivalent.
 * @param parent - Filter button containing the visible label.
 * @param tone - Semantic group name.
 */
function icon(parent: HTMLElement, tone: Tone) {
  const namespace = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(namespace, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(namespace, 'path')
  path.setAttribute('d', symbols[tone])
  svg.append(path)
  parent.append(svg)
}

/**
 * Build a labeled set of related native controls.
 * @param parent - Panel containing the grouping.
 * @param name - Accessible group name.
 * @param cls - Component class.
 * @returns A group that keeps the controls in the normal keyboard order.
 */
function controls(parent: HTMLElement, name: string, cls: string) {
  const group = el(parent, 'div', undefined, cls)
  group.setAttribute('role', 'group')
  group.setAttribute('aria-label', name)
  return group
}

/**
 * Create a row of selectable evidence counts. A second press clears the selection.
 * @param root - Persistent filter group.
 * @param groups - Outcome or priority breakdown.
 * @param show - Page-reset action receiving the active subset, or no filter.
 */
function filters(
  root: HTMLElement,
  groups: Group[],
  show: (group?: Group) => void,
) {
  root.replaceChildren()
  const total = groups.reduce((sum, g) => sum + g.items.length, 0)
  for (const group of groups) {
    const button = el(root, 'button', undefined, 'tone-' + group.tone)
    button.setAttribute('aria-pressed', 'false')
    button.disabled = !group.items.length
    button.style.setProperty(
      '--portion',
      String((group.items.length / Math.max(total, 1)) * 100) + '%',
    )
    icon(button, group.tone)
    el(button, 'b', group.name)
    el(button, 'span', group.items.length)
    el(button, 'small', group.action)
    button.onclick = () => {
      const active = button.getAttribute('aria-pressed') === 'true'
      press(root, active ? undefined : button)
      show(active ? undefined : group)
    }
  }
}

/**
 * Mark at most one filter as pressed and release every other one.
 * @param root - Persistent filter group.
 * @param chosen - Filter to press, or nothing to clear the selection.
 */
function press(root: HTMLElement, chosen: HTMLButtonElement | undefined) {
  for (const other of root.querySelectorAll('button'))
    other.setAttribute('aria-pressed', String(other === chosen))
}

/**
 * Keep pagination and focus consistent for both comparison modes.
 * @param panel - Review panel.
 * @param report - Parent-first history for source references.
 * @param threshold - Inclusive function review score.
 * @param open - Action opening a linked revision.
 * @returns An action to replace the visible selection at page one.
 */
function pager(
  panel: HTMLElement,
  report: Report,
  threshold: number,
  open: (id: string) => void,
) {
  const commits = new Map(report.commits.map((commit) => [commit.id, commit]))
  const bar = el(panel, 'div', undefined, 'review-pages')
  const status = el(bar, 'b')
  status.setAttribute('role', 'status')
  const prev = el(bar, 'button', 'Previous')
  const next = el(bar, 'button', 'Next')
  const list = el(panel, 'ol')
  const size = 5
  let offset = 0
  let items: Entry[] = []
  let label = ''
  /** Render at most five complete observations, retaining native navigation and readable range labels. */
  function draw() {
    const end = Math.min(offset + size, items.length)
    prev.disabled = offset === 0
    next.disabled = end === items.length
    status.textContent = items.length
      ? label +
        ' · ' +
        String(offset + 1) +
        '–' +
        String(end) +
        ' of ' +
        String(items.length)
      : 'No matching evidence'
    list.replaceChildren()
    list.start = offset + 1
    for (const entry of items.slice(offset, end))
      reviewEvidence(list, entry, commits.get(entry.id), threshold, open)
  }
  prev.onclick = () => {
    offset -= size
    draw()
    if (prev.disabled) next.focus()
  }
  next.onclick = () => {
    offset += size
    draw()
    if (next.disabled) prev.focus()
  }
  return (rows: Entry[], name: string) => {
    items = rows
    label = name
    offset = 0
    draw()
  }
}

/**
 * Use the actual mix of findings to identify where to start, even in a quiet history.
 * @param queue - Observations in priority order.
 * @returns Scan-specific first action.
 */
function firstAction(queue: ReviewItem[]) {
  const count = queue.filter(
    (item) => item.priority === 'High' || item.priority === 'Elevated',
  ).length
  if (!queue.length) return 'No findings in the scanned history.'
  if (!count)
    return 'No high or elevated findings. Review routine changes and their tests.'
  return (
    'Start with ' +
    counted(count, ' priority finding') +
    ' out of ' +
    String(queue.length) +
    '.'
  )
}

/**
 * Join a count to its noun, adding a plural ending unless the count is one.
 * @param count - Number of items.
 * @param noun - Singular noun with its leading space.
 * @returns Count followed by the noun in the matching form.
 */
function counted(count: number, noun: string) {
  return String(count) + noun + (count === 1 ? '' : 's')
}

/**
 * Summarise how many reductions still leave a function at the review threshold.
 * @param remaining - Reductions that ended at or above the threshold.
 * @param total - All measured reductions.
 * @param threshold - Inclusive function review score.
 * @returns Prompt for the reductions view.
 */
function outcome(remaining: number, total: number, threshold: number) {
  return (
    String(remaining) +
    ' of ' +
    counted(total, ' reduction') +
    ' left a score of ' +
    String(threshold) +
    ' or more.'
  )
}

/**
 * Read the configured function review score, falling back to the product default.
 * @param report - Scanned history with optional reporting settings.
 * @returns Inclusive complexity review threshold.
 */
function reviewThreshold(report: Report) {
  return (
    report.reporting?.functionComplexity ??
    defaults.reporting.functionComplexity
  )
}

/**
 * Recognise a history with nothing to review, so the panel can be omitted.
 * @param history - Ranked findings, initial inventory and reductions.
 * @returns Whether every evidence source is empty.
 */
function quiet(history: History) {
  const { queue, inventory, improved } = history
  return !queue.length && !inventory && !improved.length
}

/**
 * Mention initial observations that the change log lists separately.
 * @param inventory - Number of baseline observations.
 * @returns A trailing sentence, or nothing without an inventory.
 */
function inventoryNote(inventory: number) {
  return inventory
    ? ' The change log lists ' +
        String(inventory) +
        ' initial observations separately.'
    : ''
}

/**
 * Pair each evidence mode with its full result set, prompt and filters.
 * @param history - Ranked findings and measured reductions.
 * @param threshold - Inclusive function review score.
 * @returns The findings view followed by the reductions view.
 */
function views(history: History, threshold: number): [View, View] {
  const { queue, improved } = history
  const { findings, reductions, remaining } = breakdown(
    queue,
    improved,
    threshold,
  )
  return [
    {
      items: queue,
      name: 'All findings',
      prompt: firstAction(queue),
      groups: findings,
    },
    {
      items: improved,
      name: 'All reductions',
      prompt: outcome(remaining, improved.length, threshold),
      groups: reductions,
    },
  ]
}

/**
 * Explain the active row indicators separately from the function-only threshold controls.
 * @param guide - Persistent reading guide above the rows.
 * @param reduced - Whether function and file outcomes are being compared.
 * @param threshold - Configured function complexity threshold.
 */
function explainBars(guide: HTMLElement, reduced: boolean, threshold: number) {
  guide.replaceChildren()
  if (!reduced) {
    guide.textContent =
      'The left bar matches the finding’s priority above. Check the latest code before acting. Review functions with ' +
      String(threshold) +
      ' or more independent paths.'
    return
  }
  el(guide, 'b', 'Left bar')
  el(
    guide,
    'span',
    'Function score ≥ ' + String(threshold) + ' or file complexity rose',
    'tone-Caution',
  )
  el(
    guide,
    'span',
    'Function score < ' +
      String(threshold) +
      ' and file complexity held or fell',
    'tone-Improved',
  )
}

/**
 * Render ranked observations and reductions with a filterable, labeled guide to each interpretation.
 * @param root - Repository health panel.
 * @param report - Complete scanned history, in parent-first order.
 * @param open - Handler opening a commit in the change log.
 */
export function reviewQueue(
  root: HTMLElement,
  report: Report,
  open: (id: string) => void,
) {
  const threshold = reviewThreshold(report)
  const history = reviewHistory(report.commits, threshold)
  if (quiet(history)) return
  const { queue, inventory, improved } = history
  const [findingView, reductionView] = views(history, threshold)
  const panel = el(root, 'article', undefined, 'review-queue')
  const heading = el(panel, 'div', undefined, 'row')
  el(heading, 'h2', 'Review priorities')
  const modes = controls(heading, 'Evidence view', 'review-modes')
  const all = el(modes, 'button', 'Findings ' + String(queue.length))
  const changes = el(
    modes,
    'button',
    'Complexity reductions ' + String(improved.length),
  )
  changes.disabled = !improved.length
  const prompt = el(panel, 'div', undefined, 'review-prompt')
  const groups = controls(panel, 'Filter evidence', 'review-filters')
  const help = el(panel, 'details', undefined, 'reading-guide')
  el(help, 'summary', 'How to read priorities')
  const guide = el(help, 'div', undefined, 'review-guide')
  const show = pager(panel, report, threshold, open)
  el(
    help,
    'small',
    'Based on ' +
      String(report.commits.length) +
      ' scanned commits. Each chart starts at zero and has its own scale.' +
      inventoryNote(inventory),
  )
  /**
   * Switch the breakdown, reading guide and result set together.
   * @param reduced - Whether to display measured improvements.
   */
  function display(reduced: boolean) {
    const view = reduced ? reductionView : findingView
    all.setAttribute('aria-pressed', String(!reduced))
    changes.setAttribute('aria-pressed', String(reduced))
    prompt.replaceChildren()
    el(prompt, 'b', view.prompt)
    prompt.append(' Select a group to filter.')
    explainBars(guide, reduced, threshold)
    filters(groups, view.groups, (group) => {
      const chosen = group ?? view
      show(chosen.items, chosen.name)
    })
    show(view.items, view.name)
  }
  all.onclick = () => {
    display(false)
  }
  changes.onclick = () => {
    display(true)
  }
  display(!queue.length && improved.length > 0)
}
