/** @file Present health outcomes and filterable dependency and automation evidence. */

import type { Report, Check, Sbom, Automation } from '@commit-fit/domain'
import { reviewQueue } from './review-queue.js'
import { el } from './element.js'
import { jump } from './personas.js'

const state = { review: 'Review', unknown: 'Unknown', clear: 'Clear' }
const operators = {
  equal: '=',
  notEqual: '≠',
  lessThan: '<',
  greaterThan: '>',
  greaterThanInclusive: '≥',
  lessThanInclusive: '≤',
}
/**
 * List check outcomes with their supporting observations.
 * @param root - Screening section.
 * @param checks - Evaluated checks.
 * @param open - Handler opening a commit example.
 */
function screening(
  root: HTMLElement,
  checks: Check[],
  open: (id: string) => void,
) {
  const section = el(root, 'article')
  const heading = el(section, 'div', undefined, 'row')
  el(heading, 'h2', 'Diagnostic checks')
  const select = el(el(heading, 'label', 'Show checks', 'inline'), 'select')
  select.add(new Option('All checks · ' + String(checks.length), ''))
  for (const [key, label] of Object.entries(state)) {
    select.add(
      new Option(
        label + ' · ' + String(checks.filter((c) => c.status === key).length),
        key,
      ),
    )
  }
  const rows = el(section, 'div', undefined, 'diagnostics')
  rows.setAttribute('aria-live', 'polite')
  /**
   * Refresh visible checks and status counts.
   */
  function draw() {
    rows.replaceChildren()
    for (const key of ['review', 'unknown', 'clear']) {
      if (select.value && select.value !== key) continue
      for (const check of checks.filter((c) => c.status === key)) {
        const row = el(rows, 'details')
        const summary = el(row, 'summary')
        el(summary, 'b', check.title)
        el(summary, 'span', state[check.status], 'status-' + check.status)
        const body = el(row, 'div', undefined, 'check-body')
        const terms =
          'all' in check.conditions
            ? check.conditions.all
            : check.conditions.any
        const mode =
          'all' in check.conditions ? 'All conditions' : 'Any condition'
        const meta = el(body, 'div', undefined, 'check-meta')
        el(meta, 'span', mode)
        el(meta, 'span', check.severity + ' priority')
        const criteria = el(body, 'table')
        criteria.setAttribute('aria-label', check.title + ' criteria')
        const header = criteria.createTHead().insertRow()
        for (const label of ['Measure', 'Review if', 'Observed'])
          el(header, 'th', label).scope = 'col'
        const values = criteria.createTBody()
        const evidence = el(body, 'div', undefined, 'check-evidence')
        for (const term of terms) {
          const observed = check.observations[term.fact]
          const tr = values.insertRow()
          el(tr, 'th', term.fact, 'mono').scope = 'row'
          tr.insertCell().textContent =
            operators[term.operator] + ' ' + String(term.value)
          el(tr.insertCell(), 'b', observed?.value ?? 'Unknown')
          for (const example of observed?.examples ?? []) {
            const id = example.commit
            if (id) {
              const button = el(evidence, 'button', undefined, 'link')
              el(button, 'span', example.label)
              el(button, 'span', id.slice(0, 9), 'mono')
              button.onclick = () => {
                open(id)
              }
            } else el(evidence, 'small', example.label)
          }
        }
        if (check.status === 'review') el(body, 'p', check.action)
        if (check.status === 'unknown')
          el(body, 'p', 'This scan lacks one or more required measurements.')
      }
    }
    if (!rows.childElementCount) el(rows, 'p', 'No checks to show.')
  }
  select.onchange = draw
  draw()
}

/**
 * Create a searchable paged evidence table.
 * @param root - Parent section.
 * @param name - Accessible inventory name.
 * @param entries - Available records.
 * @param headings - Column labels.
 * @param cells - Row cell projector.
 * @param filters - Named filter predicates.
 */
function inventory<T>(
  root: HTMLElement,
  name: string,
  entries: T[],
  headings: string[],
  cells: (entry: T) => string[],
  filters: Record<string, (entry: T) => boolean>,
) {
  const tools = el(root, 'div', undefined, 'row tools')
  const search = el(el(tools, 'label', 'Search ' + name), 'input')
  search.type = 'search'
  const filter = el(el(tools, 'label', 'Filter ' + name), 'select')
  filter.add(new Option('All ' + name, ''))
  for (const option of Object.keys(filters)) filter.add(new Option(option))
  const status = el(tools, 'small')
  status.setAttribute('role', 'status')
  const wrapper = el(root, 'div', undefined, 'inventory-table')
  wrapper.tabIndex = 0
  wrapper.setAttribute('role', 'region')
  wrapper.setAttribute('aria-label', name + ' table')
  const table = el(wrapper, 'table')
  const header = table.createTHead().insertRow()
  for (const h of headings) el(header, 'th', h).scope = 'col'
  const body = table.createTBody()
  const more = el(root, 'button', 'Show more ' + name)
  let limit = 20
  /**
   * Apply text and category filters before rendering the current page.
   */
  function draw() {
    const term = search.value.toLowerCase().trim()
    const include = filters[filter.value]
    const matches = entries.filter(
      (e) =>
        (!include || include(e)) &&
        (!term || cells(e).join(' ').toLowerCase().includes(term)),
    )
    body.replaceChildren()
    for (const item of matches.slice(0, limit)) {
      const row = body.insertRow()
      for (const [i, value] of cells(item).entries()) {
        if (i === 0) el(row, 'th', value).scope = 'row'
        else row.insertCell().textContent = value
      }
    }
    status.textContent =
      String(body.rows.length) +
      ' of ' +
      String(matches.length) +
      ' matching ' +
      name
    more.hidden = matches.length <= limit
    wrapper.hidden = !matches.length
  }
  more.onclick = () => {
    const start = limit
    limit += 20
    draw()
    const row = body.rows.item(start)
    if (row) jump(row)
  }
  filter.onchange = search.oninput = () => {
    limit = 20
    draw()
  }
  draw()
}
/**
 * Present package inventory and license and version indicators.
 * @param root - Evidence region.
 * @param data - Normalized SBOM.
 */
function dependencies(root: HTMLElement, data: Sbom) {
  const section = el(root, 'article')
  el(section, 'h2', 'Software bill of materials')
  el(
    section,
    'small',
    [
      data.source,
      data.format,
      'Captured ' + data.captured,
      data.created && 'Created ' + data.created,
    ]
      .filter(Boolean)
      .join(' · '),
  )
  el(
    section,
    'p',
    [
      String(data.packages.length) + ' packages',
      String(data.direct) + ' direct',
      String(data.relationships) + ' dependency links',
      'License gaps ' + String(data.unknownLicenses),
      'Multi-version packages ' + String(data.multipleVersions),
    ].join(' · '),
  )
  el(
    section,
    'small',
    'Snapshot only. Direct means an explicit link from a described root. Required by counts incoming package links. Missing metadata does not establish a vulnerability.',
  )
  inventory(
    section,
    'packages',
    data.packages,
    [
      'Package',
      'Ecosystem',
      'Version',
      'License',
      'Direct link',
      'Required by',
      'Requires',
    ],
    (p) => [
      p.name,
      p.ecosystem,
      p.version ?? 'Unknown',
      p.license ?? 'Unknown',
      p.direct ? 'Yes' : 'Unconfirmed',
      String(p.requiredBy),
      String(p.requires),
    ],
    {
      /**
       * Test whether a license is missing.
       * @param p - Package row.
       * @returns True for an absent license.
       */
      'Missing license': (p) => !p.license,
      /**
       * Check for overlapping package versions.
       * @param p - Package row.
       * @returns True when several versions appear.
       */
      'Multiple versions': (p) => p.versions > 1,
      /**
       * Identify a direct dependency edge.
       * @param p - Package row.
       * @returns Direct relationship flag.
       */
      'Direct link': (p) => p.direct,
      /**
       * Identify packages with multiple dependents.
       * @param p - Package row.
       * @returns True when more than one package depends on it.
       */
      'Shared dependency': (p) => p.requiredBy > 1,
    },
  )
}
/**
 * Show automation files and optional secret date comparisons.
 * @param root - Evidence region.
 * @param data - Automation inventory.
 */
function automation(root: HTMLElement, data: Automation) {
  const section = el(root, 'article')
  el(section, 'h2', 'Actions and Dependabot')
  for (const [name, paths] of [
    ['Workflow files', data.workflows],
    ['Dependabot configuration', data.dependabot],
  ] as const) {
    el(section, 'p', name + ' · ' + String(paths.length))
    for (const path of paths) el(section, 'small', path, 'mono')
  }
  const comparison = data.comparison
  if (!comparison) {
    el(section, 'p', 'Secret metadata comparison was not requested.')
    return
  }
  if (!comparison.keys) {
    el(
      section,
      'p',
      'Secret metadata unavailable. Check permissions or API availability.',
    )
    return
  }
  el(
    section,
    'p',
    'Repository secret names and update times · ' + comparison.captured,
  )
  el(
    section,
    'small',
    'An older Dependabot entry warrants review when the credentials should rotate together. Dates cannot confirm a broken job or matching values. Organization and environment secrets are excluded.',
  )
  inventory(
    section,
    'keys',
    comparison.keys,
    ['Key name', 'Actions updated', 'Dependabot updated', 'Comparison'],
    (k) => [k.name, k.actions ?? '—', k.dependabot ?? '—', k.state],
    {
      /**
       * Identify keys with an earlier Dependabot timestamp.
       * @param k - Compared key.
       * @returns Whether the key needs a freshness review.
       */
      'Dependabot older': (k) => k.state === 'Dependabot older',
      /**
       * Find keys missing from one namespace.
       * @param k - Compared key.
       * @returns Whether one service lacks the key.
       */
      'One side only': (k) => !k.actions || !k.dependabot,
    },
  )
}
/**
 * Mount available repository diagnostics and evidence.
 * @param root - Health section.
 * @param report - Repository report.
 * @param open - Callback opening supporting commits.
 */
export function showHealth(
  root: HTMLElement,
  report: Report,
  open: (id: string) => void,
) {
  el(
    root,
    'p',
    'Repository snapshot · ' +
      report.head.slice(0, 9) +
      ' · Includes the full scan regardless of history filters. Expand a check to inspect its rule and evidence.',
  )
  if (report.healthChange) {
    const change = report.healthChange
    const panel = el(root, 'article', undefined, 'health-changes')
    el(panel, 'h2', 'Since the previous scan')
    el(
      panel,
      'small',
      change.previousScan + ' · ' + change.previousHead.slice(0, 9),
    )
    if (!change.changes.length) el(panel, 'p', 'No changes in check status.')
    for (const item of change.changes) {
      const row = el(panel, 'div', undefined, 'row')
      el(row, 'b', item.title)
      el(row, 'span', state[item.from] + ' → ' + state[item.to])
    }
  }
  reviewQueue(root, report, open)
  screening(root, report.health ?? [], open)
  if (report.automation) automation(root, report.automation)
  if (report.sbom) dependencies(root, report.sbom)
  else
    el(
      root,
      'p',
      'No dependency snapshot attached. Use github scan --sbom or scan --sbom-file to supply one.',
    )
}
