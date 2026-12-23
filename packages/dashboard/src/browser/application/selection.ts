/** @file Capture one immutable filter snapshot and cancel superseded searches before publishing. */
import {
  type Commit,
  type Report,
  keys as dimensionKeys,
  defaults,
  matchesSearch,
} from '@commit-fit/domain'
import { flaggedLog } from '../personas.js'
import { scope } from '../scope.js'
import { filterHistory } from '../history-filter.js'
import {
  controls,
  el,
  requiredElement,
  button,
  input,
  clear,
} from '../element.js'
/**
 * Move the same controls into the disclosure on narrow screens so their values survive rotation.
 * @param extra - Group containing the additional filters.
 * @param advanced - Disclosure button immediately after the desktop controls.
 * @returns A route hook that keeps primary controls visible in the role filter panel.
 * @throws If a required history control is missing.
 */
function arrangeFilters(extra: HTMLElement, advanced: HTMLButtonElement) {
  const labels = ['#author', '#period', '#after']
    .map((name) => requiredElement(name).closest('label'))
    .filter((label) => label !== null)
  const narrow =
    typeof globalThis.matchMedia === 'function'
      ? globalThis.matchMedia('(max-width: 720px)')
      : undefined
  let rolePanel = false
  /** Preserve keyboard focus when the active control moves between containers. */
  function layout() {
    const active = document.activeElement
    const restore =
      active instanceof HTMLElement &&
      labels.some((label) => label.contains(active))
    if (narrow?.matches && !rolePanel) {
      if (restore) extra.hidden = false
      extra.prepend(...labels)
    } else advanced.before(...labels)
    advanced.setAttribute('aria-expanded', String(!extra.hidden))
    if (restore) active.focus({ preventScroll: true })
  }
  layout()
  narrow?.addEventListener('change', layout)
  return (reporting: boolean) => {
    if (reporting === rolePanel) return
    rolePanel = reporting
    layout()
  }
}

/**
 * Bind a single history selection to search, scope and drill-down controls.
 * @param data - Repository snapshot.
 * @param present - Publish a completed selection.
 * @param cancel - Invalidate any outstanding role computation.
 * @returns Commands used by routing and the overview.
 */
export function selection(
  data: Report,
  present: (rows: Commit[]) => void,
  cancel: () => void,
) {
  const ranges = data.ranges ?? defaults.ranges
  /**
   * Apply the report’s range settings to a dimension.
   * @param c - Commit to group.
   * @param key - Dimension label.
   * @returns Labels used by both charts and filters.
   * @throws For unsupported dimensions.
   */
  const keys = (c: Commit, key: string) => dimensionKeys(c, key, ranges)
  const { search, type, status, tag, dim } = controls()
  const areaSearch = input('#findArea')
  let temporaryAlerts = false
  /** Apply the linked review scope without widening a high-priority selection. */
  function syncReviewScope() {
    if (temporaryAlerts && status.selectedIndex === 1) status.selectedIndex = 0
    temporaryAlerts = location.hash === flaggedLog && status.selectedIndex === 0
    if (temporaryAlerts) status.selectedIndex = 1
  }
  populateMenus(data.commits, type, tag)
  const filters = new Map<string, string>()
  let focus: { label: string; ids: Set<string> } | undefined
  /**
   * Restrict the change log to a labeled selection.
   * @param label - Selection label.
   * @param ids - Matching revision IDs.
   */
  function drill(label: string, ids: string[]) {
    focus = { label, ids: new Set(ids) }
    location.hash = '#changes'
  }
  const history = scope(requiredElement('#scope'), data, update)
  const extra = requiredElement('#scope')
  const advanced = button('#advanced')
  const showRoleFilters = arrangeFilters(extra, advanced)
  advanced.onclick = () => {
    extra.hidden = !extra.hidden
    advanced.setAttribute('aria-expanded', String(!extra.hidden))
  }
  /**
   * Apply a dimension selection and refresh dependent views.
   * @param k - Dimension.
   * @param v - Selected label.
   */
  function filter(k: string, v: string) {
    if (k === 'Project') history.project.value = v
    else if (k === 'Language') history.language.value = v
    else filters.set(k, v)
    areaSearch.value = ''
    update()
    requiredElement('#viewLog').focus()
  }
  /**
   * Restore the default filters and paging state.
   */
  function reset() {
    filters.clear()
    focus = undefined
    history.reset()
    search.value = ''
    areaSearch.value = ''
    type.selectedIndex = status.selectedIndex = tag.selectedIndex = 0
    update()
  }
  requiredElement('#reset').onclick = reset
  let pending: number | undefined
  let cancelFilter: (() => void) | undefined
  search.oninput = () => {
    cancel()
    cancelFilter?.()
    window.clearTimeout(pending)
    if (data.commits.length < 500) update()
    else pending = window.setTimeout(update, 150)
  }
  for (const control of [type, status, tag]) control.oninput = update
  dim.oninput = () => {
    areaSearch.value = ''
    update()
  }

  /** Rebuild removable filter tags without changing the active query. */
  function chipsForSelection() {
    const chips = clear('#chips')
    for (const control of document.querySelectorAll<HTMLSelectElement>(
      '#filters select',
    )) {
      if (control.selectedIndex <= 0) continue
      const chip = el(chips, 'button')
      const label =
        control.id.charAt(0).toUpperCase() +
        control.id.slice(1) +
        ' · ' +
        control.value
      el(chip, 'span', label)
      el(chip, 'b', '×')
      chip.setAttribute('aria-label', 'Remove ' + label + ' filter')
      chip.onclick = () => {
        control.selectedIndex = 0
        update()
        advanced.focus()
      }
    }
    if (history.project.value || history.language.value)
      el(
        chips,
        'small',
        'File totals use matching paths. Summaries, tags, unlocated findings and linked events describe the whole commit.',
      )
    for (const [k, v] of filters) {
      const chip = el(chips, 'button')
      el(chip, 'span', k + ' · ' + v)
      el(chip, 'b', '×')
      chip.setAttribute('aria-label', 'Remove ' + k + ' filter ' + v)
      chip.onclick = () => {
        filters.delete(k)
        update()
        requiredElement('#reset').focus()
      }
    }
    if (focus)
      el(chips, 'button', focus.label + ' ×').onclick = () => {
        focus = undefined
        update()
        requiredElement('#reset').focus()
      }
  }
  /**
   * Capture filter values before asynchronous traversal and omit inactive checks.
   * @param ids - Optional drill-down membership.
   * @returns Active predicates, in increasing order of evaluation cost.
   */
  function predicates(ids: ReadonlySet<string> | undefined) {
    const query = search.value.trim()
    const conditions = [...filters]
    const kind = type.selectedIndex ? type.value : ''
    const label = tag.selectedIndex ? tag.value : ''
    const severity = status.selectedIndex
    const tests: ((c: Commit) => boolean)[] = []
    if (ids) tests.push((c) => ids.has(c.id))
    if (kind) tests.push((c) => kind === c.type)
    if (label) tests.push((c) => Boolean(c.tags?.includes(label)))
    if (severity)
      tests.push((c) =>
        c.findings.some((f) => severity === 1 || f.severity === 'high'),
      )
    for (const [k, v] of conditions) tests.push((c) => keys(c, k).includes(v))
    if (query) tests.push((c) => matchesSearch(c, query))
    return tests
  }
  /**
   * Refresh linked charts, counts and detail lists from active filters.
   */
  function update() {
    cancel()
    cancelFilter?.()
    cancelFilter = undefined
    window.clearTimeout(pending)

    if (location.hash === flaggedLog && status.selectedIndex === 0) {
      location.hash = '#changes'
      return
    }
    chipsForSelection()
    const selected = history.rows()
    const tests = predicates(focus?.ids)
    if (!tests.length) {
      present(selected)
      return
    }
    requiredElement('#results').textContent = 'Filtering commits…'
    cancelFilter = filterHistory(
      selected,
      (c) => tests.every((test) => test(c)),
      present,
    )
  }

  /**
   * Reveal a specific contributor revision in the log.
   * @param id - Commit identifier.
   */
  function find(id: string) {
    reset()
    drill('Commit ' + id.slice(0, 9), [id])
  }
  return {
    showRoleFilters,
    syncReviewScope,
    /** Show all file groups in the current selection, clearing only the hotspot search. */
    browseFiles: () => {
      dim.value = 'File'
      areaSearch.value = ''
      update()
    },
    fileScope: history.fileScope,
    filter,
    find,
    reset,
    drill,
    update,
    /** Clear the single drill-down when leaving the change log. */
    clearFocus: () => {
      focus = undefined
    },
    /** Read the active focus state.
     * @returns Whether the log targets selected revision IDs.
     */
    focused: () => {
      return Boolean(focus)
    },
  }
}
/**
 * Populate type and tag filters once from the immutable repository snapshot.
 * @param commits - Complete history.
 * @param type - Conventional type selector.
 * @param tag - Change category selector.
 */
function populateMenus(
  commits: Commit[],
  type: HTMLSelectElement,
  tag: HTMLSelectElement,
) {
  const types = new Set(['All types'])
  const tags = new Set<string>()
  for (const commit of commits) {
    types.add(commit.type)
    for (const label of commit.tags ?? []) tags.add(label)
  }
  for (const t of types) el(type, 'option', t)
  for (const label of [...tags].sort()) el(tag, 'option', label)
}
