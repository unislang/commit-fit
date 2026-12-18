/** @file Filter report history by date, revision and repository dimensions. */

import { keys, type Report } from '@commit-fit/domain'
import { sinceRevision } from '@commit-fit/reporting'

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
  const authors = new Map(
    data.commits.map((c) => [
      c.author,
      names.get(c.name)?.size === 1 ? c.name : c.name + ' · ' + c.author,
    ]),
  )
  const fields = ['Author', 'Project', 'Language', 'Manager'].map((key) => {
    const values = [
      ...new Set(data.commits.flatMap((c) => keys(c, key))),
    ].sort()
    const control = select(
      key,
      values.map((v) => [v, key === 'Author' ? String(authors.get(v)) : v]),
    )
    return { key, control }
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
    const end = Date.parse(data.generated)
    return history.filter((c) => {
      const elapsed = end - Date.parse(c.committedAt ?? c.date)
      return (
        (!days.value ||
          (elapsed >= 0 && elapsed <= Number(days.value) * 86400000)) &&
        fields.every(
          ({ key, control }) =>
            !control.value || keys(c, key).includes(control.value),
        )
      )
    })
  }
  return {
    rows,
    /**
     * Restore every scope selector to its unrestricted option.
     */
    reset: () => {
      for (const control of controls) control.selectedIndex = 0
    },
  }
}
