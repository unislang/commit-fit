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
type Test = (c: Commit) => boolean

/**
 * Find the focused control when it sits inside one of the movable labels.
 * @param labels - Labels wrapping the history controls.
 * @returns The focused element to restore, or nothing when focus is elsewhere.
 */
function focusedWithin(labels: readonly HTMLElement[]) {
  const active = document.activeElement
  if (!(active instanceof HTMLElement)) return undefined
  return labels.some((label) => label.contains(active)) ? active : undefined
}

/**
 * Evaluate a media query where the browser supports one.
 * @param query - Narrow-screen query, absent on unsupported browsers.
 * @returns Whether the query currently applies.
 */
function matches(query: MediaQueryList | undefined) {
  return query ? query.matches : false
}

/**
 * Move the labels into the disclosure, opening it when one of them holds focus.
 * @param extra - Group containing the additional filters.
 * @param labels - Labels wrapping the history controls.
 * @param active - Focused control inside the labels, if any.
 */
function fold(
  extra: HTMLElement,
  labels: readonly HTMLElement[],
  active: HTMLElement | undefined,
) {
  if (active) extra.hidden = false
  extra.prepend(...labels)
}

/**
 * Return keyboard focus to a control that moved between containers.
 * @param active - Previously focused control, if any.
 */
function refocus(active: HTMLElement | undefined) {
  if (active) active.focus({ preventScroll: true })
}

/**
 * Detect the flagged log opened without a review status of its own.
 * @param status - Review status selector.
 * @returns Whether the linked scope should supply the status.
 */
function unfilteredAlerts(status: HTMLSelectElement) {
  return location.hash === flaggedLog && status.selectedIndex === 0
}

/**
 * Move a selector to another option only while it rests on an expected one.
 * @param control - Native selector.
 * @param from - Option position that may be replaced.
 * @param to - Option position to select instead.
 */
function reselect(control: HTMLSelectElement, from: number, to: number) {
  if (control.selectedIndex === from) control.selectedIndex = to
}

/**
 * Read a selector's value unless it rests on its first, catch-all option.
 * @param control - Native selector.
 * @returns The chosen value, or an empty string for no choice.
 */
function chosen(control: HTMLSelectElement) {
  return control.selectedIndex ? control.value : ''
}

/**
 * Build a check only for an active filter value.
 * @param value - Captured filter value, falsy when inactive.
 * @param test - Factory for the check using that value.
 * @returns A single check, or none when the filter is inactive.
 */
function when<Value>(
  value: Value | undefined,
  test: (value: Value) => Test,
): Test[] {
  return value ? [test(value)] : []
}

/**
 * Add a removable filter tag.
 * @param chips - Region listing the active filters.
 * @param label - Visible filter description.
 * @param name - Accessible name of the removal action.
 * @param remove - Clear the filter and refresh.
 */
function chip(
  chips: HTMLElement,
  label: string,
  name: string,
  remove: () => void,
) {
  const control = el(chips, 'button')
  el(control, 'span', label)
  el(control, 'b', '×')
  control.setAttribute('aria-label', name)
  control.onclick = remove
}

/**
 * List the filter selectors that currently narrow the history.
 * @returns Selectors resting on a specific option.
 */
function activeSelects() {
  return Array.from(
    document.querySelectorAll<HTMLSelectElement>('#filters select'),
  ).filter((control) => control.selectedIndex > 0)
}

/**
 * Describe a selector filter by its capitalized identifier and value.
 * @param control - Selector with an active choice.
 * @returns Label for its removable tag.
 */
function selectLabel(control: HTMLSelectElement) {
  const name = control.id.charAt(0).toUpperCase() + control.id.slice(1)
  return name + ' · ' + control.value
}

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
    const active = focusedWithin(labels)
    if (matches(narrow) && !rolePanel) fold(extra, labels, active)
    else advanced.before(...labels)
    advanced.setAttribute('aria-expanded', String(!extra.hidden))
    refocus(active)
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
    if (temporaryAlerts) reselect(status, 1, 0)
    temporaryAlerts = unfilteredAlerts(status)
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
    activeSelects().forEach((control) => {
      const label = selectLabel(control)
      chip(chips, label, 'Remove ' + label + ' filter', () => {
        control.selectedIndex = 0
        update()
        advanced.focus()
      })
    })
    if (history.project.value || history.language.value)
      el(
        chips,
        'small',
        'File totals use matching paths. Summaries, tags, unlocated findings and linked events describe the whole commit.',
      )
    filters.forEach((v, k) => {
      chip(chips, k + ' · ' + v, 'Remove ' + k + ' filter ' + v, () => {
        filters.delete(k)
        update()
        requiredElement('#reset').focus()
      })
    })
    focusChip(chips)
  }
  /**
   * Offer to leave the drill-down when one is active.
   * @param chips - Region listing the active filters.
   */
  function focusChip(chips: HTMLElement) {
    if (!focus) return
    el(chips, 'button', focus.label + ' ×').onclick = () => {
      focus = undefined
      update()
      requiredElement('#reset').focus()
    }
  }
  /**
   * Capture filter values before asynchronous traversal and omit inactive checks.
   * @returns Active predicates, in increasing order of evaluation cost.
   */
  function predicates() {
    return [
      ...when(focus, (target) => (c) => target.ids.has(c.id)),
      ...when(chosen(type), (kind) => (c) => kind === c.type),
      ...when(chosen(tag), (label) => (c) => Boolean(c.tags?.includes(label))),
      ...when(
        status.selectedIndex,
        (severity) => (c) =>
          c.findings.some((f) => severity === 1 || f.severity === 'high'),
      ),
      ...[...filters].map(
        ([k, v]): Test =>
          (c) =>
            keys(c, k).includes(v),
      ),
      ...when(search.value.trim(), (query) => (c) => matchesSearch(c, query)),
    ]
  }
  /**
   * Refresh linked charts, counts and detail lists from active filters.
   */
  function update() {
    cancel()
    cancelFilter?.()
    cancelFilter = undefined
    window.clearTimeout(pending)

    if (unfilteredAlerts(status)) {
      location.hash = '#changes'
      return
    }
    chipsForSelection()
    publish(history.rows(), predicates())
  }
  /**
   * Present the scoped history at once, or after traversing it with active checks.
   * @param selected - Commits within the history scope.
   * @param tests - Active predicates.
   */
  function publish(selected: Commit[], tests: Test[]) {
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
  const types = new Set(['All types', ...commits.map((commit) => commit.type)])
  const tags = new Set(commits.flatMap((commit) => commit.tags ?? []))
  for (const t of types) el(type, 'option', t)
  for (const label of [...tags].sort()) el(tag, 'option', label)
}
