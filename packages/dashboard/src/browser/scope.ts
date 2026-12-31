/** @file Filter report history by date, revision and repository dimensions. */

import { keys, type Commit, type Report } from '@commit-fit/domain'
import {
  sinceRevision,
  scopeCommit,
  type FileScope,
} from '@commit-fit/reporting'

/** Selector paired with the repository dimension it restricts. */
interface Field {
  readonly key: string
  readonly control: HTMLSelectElement
}

/** Visible captions for filters whose identifier is abbreviated. */
const CAPTIONS = new Map([
  ['After', 'After Git tag'],
  ['Manager', 'Package manager'],
])

/**
 * Word the visible caption of one filter.
 * @param text - Filter identifier.
 * @returns Expanded caption, or the identifier itself.
 */
function caption(text: string) {
  return CAPTIONS.get(text) ?? text
}

/**
 * Name each author address, adding the address where a name is shared.
 * @param commits - Entire report history.
 * @returns Display label for each author address.
 */
function authorLabels(commits: readonly Commit[]) {
  const names = new Map<string, Set<string>>()
  for (const c of commits)
    names.set(c.name, (names.get(c.name) ?? new Set<string>()).add(c.author))
  return new Map(
    commits.map((c) => [
      c.author,
      names.get(c.name)?.size === 1 ? c.name : c.name + ' · ' + c.author,
    ]),
  )
}

/**
 * Collect the sorted values one repository dimension takes across history.
 * @param commits - Entire report history.
 * @param key - Name of a supported grouping.
 * @returns Distinct values in ascending order.
 */
function distinct(commits: readonly Commit[], key: string) {
  return [...new Set(commits.flatMap((c) => keys(c, key)))].sort()
}

/**
 * Measure how long before the report a commit was made.
 * @param c - Commit under test.
 * @param period - Selected number of days, or zero when unrestricted.
 * @param end - Report generation time in milliseconds.
 * @returns Elapsed milliseconds, or zero when no period is selected.
 */
function elapsed(c: Commit, period: number, end: number) {
  return period ? end - Date.parse(c.committedAt ?? c.date) : 0
}

/**
 * Test a commit against the selected period and dimension filters.
 * @param c - Commit under test.
 * @param span - Elapsed milliseconds before the report.
 * @param period - Selected number of days.
 * @param active - Selectors holding a restricting value.
 * @returns Whether the commit satisfies every condition.
 */
function matches(
  c: Commit,
  span: number,
  period: number,
  active: readonly Field[],
) {
  return (
    span >= 0 &&
    span <= period * 86400000 &&
    active.every((field) => keys(c, field.key).includes(field.control.value))
  )
}

/**
 * Narrow each commit to the selected project and language paths.
 * @param selected - Commits matching the whole-commit filters.
 * @param filters - Active path filters.
 * @returns Commits that still change a matching file.
 */
function scoped(selected: Commit[], filters: FileScope) {
  if (!filters.project && !filters.language) return selected
  return selected
    .map((c) => scopeCommit(c, filters))
    .filter((c) => c.files.length)
}

/**
 * Bind history filters to the dashboard selection.
 * @param root - Controls container.
 * @param data - Repository report.
 * @param change - Callback invoked after selection changes.
 * @returns Filtered history reader and reset operation.
 */
export function scope(root: HTMLElement, data: Report, change: () => void) {
  const controls: HTMLSelectElement[] = []
  /**
   * Create a labeled filter with an unrestricted choice.
   * @param text - Visible label.
   * @param options - Value and display label pairs.
   * @returns Native selector.
   */
  function select(text: string, options: [string, string][]) {
    const label = document.createElement('label')
    label.textContent = caption(text)
    const control = document.createElement('select')
    control.id = text.toLowerCase()
    control.add(new Option('All', ''))
    for (const [value, name] of options) control.add(new Option(name, value))
    control.oninput = change
    label.append(control)
    root.append(label)
    controls.push(control)
    return control
  }
  const authors = authorLabels(data.commits)
  /**
   * Collect the values available for one repository dimension.
   * @param key - Name of a supported grouping.
   * @returns Selector populated from the entire history.
   */
  function dimension(key: string) {
    return select(
      key,
      distinct(data.commits, key).map((v) => [
        v,
        key === 'Author' ? String(authors.get(v)) : v,
      ]),
    )
  }
  const author = dimension('Author')
  const project = dimension('Project')
  const language = dimension('Language')
  const fields: Field[] = [
    { key: 'Author', control: author },
    { key: 'Manager', control: dimension('Manager') },
  ]
  /**
   * Capture the file constraints independently of whole-commit selectors.
   * @returns Active path filters.
   */
  const fileScope = (): FileScope => ({
    project: project.value,
    language: language.value,
  })
  const days = select(
    'Period',
    [30, 90, 365].map((n) => [String(n), String(n) + ' days to scan']),
  )
  const revisions = data.revisions ?? []
  const baseline = select(
    'After',
    revisions.map((tag) => [tag.commit, tag.name]),
  )
  baseline.disabled = !revisions.length
  /**
   * Read the history that follows the selected baseline revision.
   * @returns Commits after the baseline, or the entire history.
   */
  function history() {
    return baseline.value
      ? sinceRevision(data.commits, baseline.value)
      : data.commits
  }
  /**
   * Apply the baseline, elapsed time and whole-commit dimension filters.
   * @returns Commits matching the selected conditions.
   */
  function selected() {
    const active = fields.filter((field) => field.control.value)
    const period = Number(days.value)
    if (!period && !active.length) return history()
    const end = Date.parse(data.generated)
    return history().filter((c) =>
      matches(c, elapsed(c, period, end), period, active),
    )
  }
  /**
   * Apply the baseline, elapsed time and dimension filters.
   * @returns Commits matching all selected conditions.
   */
  function rows() {
    return scoped(selected(), fileScope())
  }
  return {
    rows,
    fileScope,
    project,
    language,
    /**
     * Restore every scope selector to its unrestricted option.
     */
    reset: () => {
      for (const control of controls) control.selectedIndex = 0
    },
  }
}
