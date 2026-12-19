/** @file Filter report history by date, revision and repository dimensions. */

import { keys, type Report } from '@commit-fit/domain'
import {
  sinceRevision,
  scopeCommit,
  type FileScope,
} from '@commit-fit/reporting'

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
    label.textContent =
      text === 'After'
        ? 'After Git tag'
        : text === 'Manager'
          ? 'Package manager'
          : text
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
  const names = new Map<string, Set<string>>()
  for (const c of data.commits)
    names.set(c.name, (names.get(c.name) ?? new Set<string>()).add(c.author))
  const authors = new Map<string, string>()
  for (const c of data.commits)
    authors.set(
      c.author,
      names.get(c.name)?.size === 1 ? c.name : c.name + ' · ' + c.author,
    )
  /**
   * Collect the values available for one repository dimension.
   * @param key - Name of a supported grouping.
   * @returns Selector populated from the entire history.
   */
  function dimension(key: string) {
    const distinct = new Set<string>()
    for (const c of data.commits)
      for (const value of keys(c, key)) distinct.add(value)
    const values = [...distinct].sort()
    const control = select(
      key,
      values.map((v) => [v, key === 'Author' ? String(authors.get(v)) : v]),
    )
    return control
  }
  const author = dimension('Author')
  const project = dimension('Project')
  const language = dimension('Language')
  const fields = [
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
  const baseline = select(
    'After',
    (data.revisions ?? []).map((tag) => [tag.commit, tag.name]),
  )
  baseline.disabled = !data.revisions?.length
  /**
   * Apply the baseline, elapsed time and dimension filters.
   * @returns Commits matching all selected conditions.
   */
  function rows() {
    const history = baseline.value
      ? sinceRevision(data.commits, baseline.value)
      : data.commits
    const active = fields.filter(({ control }) => control.value)
    const period = Number(days.value)

    const end = Date.parse(data.generated)
    const selected =
      !period && !active.length
        ? history
        : history.filter((c) => {
            const elapsed = period
              ? end - Date.parse(c.committedAt ?? c.date)
              : 0
            return (
              elapsed >= 0 &&
              elapsed <= period * 86400000 &&
              active.every(({ key, control }) =>
                keys(c, key).includes(control.value),
              )
            )
          })
    const fileFilters = fileScope()
    if (!fileFilters.project && !fileFilters.language) return selected
    return selected
      .map((c) => scopeCommit(c, fileFilters))
      .filter((c) => c.files.length)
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
