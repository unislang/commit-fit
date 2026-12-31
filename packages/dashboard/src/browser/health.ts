/** @file Present health outcomes and filterable dependency and automation evidence. */

import type {
  Report,
  Check,
  Sbom,
  Automation,
  HealthObservation,
  HealthChange,
} from '@commit-fit/domain'
import { reviewQueue } from './review-queue.js'
import { el } from './element.js'
import { paginate, pages } from './pagination.js'

const state = { review: 'Review', unknown: 'Unknown', clear: 'Clear' }
const operators = {
  equal: '=',
  notEqual: '≠',
  lessThan: '<',
  greaterThan: '>',
  greaterThanInclusive: '≥',
  lessThanInclusive: '≤',
}
type Open = (id: string) => void
type Example = { label: string; commit?: string | undefined }
const unobserved: HealthObservation = { value: null, examples: [] }
/**
 * Add one expandable check with its criteria and follow-up.
 * @param rows - Visible check list.
 * @param check - Evaluated check.
 * @param open - Handler opening a commit example.
 */
function checkRow(rows: HTMLElement, check: Check, open: Open) {
  const row = el(rows, 'details')
  const summary = el(row, 'summary')
  el(summary, 'b', check.title)
  el(summary, 'span', state[check.status], 'status-' + check.status)
  const body = el(row, 'div', undefined, 'check-body')
  criteriaTable(body, check, open)
  if (check.status === 'review') el(body, 'p', check.action)
  if (check.status === 'unknown')
    el(body, 'p', 'This scan lacks one or more required measurements.')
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
  const controls = el(section, 'div')
  const rows = el(section, 'div', undefined, 'diagnostics')
  rows.setAttribute('aria-live', 'polite')
  /**
   * Refresh visible checks and status counts.
   */
  function draw() {
    const matches = ['review', 'unknown', 'clear'].flatMap((key) =>
      checks.filter(
        (c) => c.status === key && (!select.value || select.value === key),
      ),
    )
    paginate(controls, matches, 'checks', { size: 20 }, (visible) => {
      rows.replaceChildren()
      for (const check of visible) checkRow(rows, check, open)
      if (!rows.childElementCount)
        el(
          rows,
          'p',
          'No checks to show. Choose All checks or scan with repository checks enabled.',
          'empty-state',
        )
    })
  }
  select.onchange = draw
  draw()
}

/**
 * Search the displayed cells of one record without regard to case.
 * @param values - Cell text.
 * @param term - Lowercase search text, possibly empty.
 * @returns Whether the record matches.
 */
function mentions(values: string[], term: string) {
  return !term || values.join(' ').toLowerCase().includes(term)
}
/**
 * Add one record with its first cell as the row header.
 * @param body - Table body.
 * @param values - Cell text.
 */
function inventoryRow(body: HTMLTableSectionElement, values: string[]) {
  const row = body.insertRow()
  for (const [i, value] of values.entries()) {
    if (i === 0) el(row, 'th', value).scope = 'row'
    else row.insertCell().textContent = value
  }
}
/**
 * Create a searchable paged evidence table.
 * @param root - Parent section.
 * @param dataset - Accessible inventory name and records to display.
 * @param headings - Column labels.
 * @param cells - Row cell projector.
 * @param filters - Named filter predicates.
 */
function inventory<T>(
  root: HTMLElement,
  dataset: { name: string; entries: T[] },
  headings: string[],
  cells: (entry: T) => string[],
  filters: Record<string, (entry: T) => boolean>,
) {
  const { name, entries } = dataset
  const tools = el(root, 'div', undefined, 'row tools')
  const search = el(el(tools, 'label', 'Search ' + name), 'input')
  search.type = 'search'
  const filter = el(el(tools, 'label', 'Filter ' + name), 'select')
  filter.add(new Option('All ' + name, ''))
  for (const option of Object.keys(filters)) filter.add(new Option(option))
  const status = el(tools, 'small')
  status.setAttribute('role', 'status')
  const controls = el(root, 'div')
  const wrapper = el(root, 'div', undefined, 'inventory-table')
  wrapper.tabIndex = 0
  wrapper.setAttribute('role', 'region')
  wrapper.setAttribute('aria-label', name + ' table')
  const table = el(wrapper, 'table')
  const header = table.createTHead().insertRow()
  for (const h of headings) el(header, 'th', h).scope = 'col'
  const body = table.createTBody()
  /**
   * Apply text and category filters before rendering the current page.
   */
  function draw() {
    const term = search.value.toLowerCase().trim()
    const include = filters[filter.value]
    const matches = entries.filter(
      (e) => (!include || include(e)) && mentions(cells(e), term),
    )
    paginate(controls, matches, name, { size: 20 }, (rows) => {
      body.replaceChildren()
      for (const item of rows) inventoryRow(body, cells(item))
      status.textContent =
        String(body.rows.length) +
        ' of ' +
        String(matches.length) +
        ' matching ' +
        name
      wrapper.hidden = !matches.length
    })
  }
  filter.onchange = search.oninput = draw
  draw()
}
/**
 * Label absent package metadata.
 * @param value - Recorded metadata, when any.
 * @returns Recorded value or an explicit placeholder.
 */
function known(value: string | null | undefined) {
  return value ?? 'Unknown'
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
    { name: 'packages', entries: data.packages },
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
      known(p.version),
      known(p.license),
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
 * Count and list one kind of automation file.
 * @param section - Automation panel.
 * @param name - Visible name of the file kind.
 * @param paths - Repository-relative file paths.
 */
function automationFiles(
  section: HTMLElement,
  name: string,
  paths: readonly string[],
) {
  el(section, 'p', name + ' · ' + String(paths.length))
  pages(section, paths, name, (node, path) => {
    el(node, 'small', path, 'mono')
  })
}
/**
 * Show automation files and optional secret date comparisons.
 * @param root - Evidence region.
 * @param data - Automation inventory.
 */
function automation(root: HTMLElement, data: Automation) {
  const section = el(root, 'article')
  el(section, 'h2', 'Actions and Dependabot')
  automationFiles(section, 'Workflow files', data.workflows)
  automationFiles(section, 'Dependabot configuration', data.dependabot)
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
    { name: 'keys', entries: comparison.keys },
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
 * List checks whose status moved since the previous scan.
 * @param root - Health section.
 * @param change - Comparison with the previous scan.
 */
function healthChanges(root: HTMLElement, change: HealthChange) {
  const panel = el(root, 'article', undefined, 'health-changes')
  el(panel, 'h2', 'Since the previous scan')
  el(
    panel,
    'small',
    change.previousScan + ' · ' + change.previousHead.slice(0, 9),
  )
  if (!change.changes.length) el(panel, 'p', 'No changes in check status.')
  pages(panel, change.changes, 'changed checks', (node, item) => {
    const row = el(node, 'div', undefined, 'row')
    el(row, 'b', item.title)
    el(row, 'span', state[item.from] + ' → ' + state[item.to])
  })
}
/**
 * Show attached automation and dependency inventories.
 * @param root - Health section.
 * @param report - Repository report.
 */
function evidence(root: HTMLElement, report: Report) {
  if (report.automation) automation(root, report.automation)
  if (report.sbom) dependencies(root, report.sbom)
  else
    el(
      root,
      'p',
      'No dependency snapshot attached. Use github scan --sbom or scan --sbom-file to supply one.',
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
      ' · Full scan, independent of history filters.',
  )
  if (report.healthChange) healthChanges(root, report.healthChange)
  reviewQueue(root, report, open)
  screening(root, report.health ?? [], open)
  evidence(root, report)
}
/**
 * Pair each policy condition with its observed value and revision evidence.
 * @param body - Expanded diagnostic area.
 * @param check - Selected policy and observations.
 * @param open - Drill-down to a revision.
 */
function criteriaTable(body: HTMLElement, check: Check, open: Open) {
  const { mode, terms } = conditions(check)
  const values = criteriaHead(body, check, mode)
  const evidence = el(body, 'div', undefined, 'check-evidence')
  for (const term of terms) {
    const observed = observation(check, term.fact)
    const tr = values.insertRow()
    el(tr, 'th', term.fact, 'mono').scope = 'row'
    tr.insertCell().textContent =
      operators[term.operator] + ' ' + String(term.value)
    el(tr.insertCell(), 'b', observed.value ?? 'Unknown')
    pages(evidence, observed.examples, 'examples', (node, example) => {
      exampleLink(node, example, open)
    })
  }
}
/**
 * Read the measurement for a condition, treating a missing one as unknown.
 * @param check - Selected policy and observations.
 * @param fact - Diagnostic identifier.
 * @returns Observed value and examples.
 */
function observation(check: Check, fact: string) {
  return check.observations[fact] ?? unobserved
}
/**
 * Read how a check combines its conditions.
 * @param check - Selected policy.
 * @returns Combination caption and the conditions it applies to.
 */
function conditions(check: Check) {
  return 'all' in check.conditions
    ? { mode: 'All conditions', terms: check.conditions.all }
    : { mode: 'Any condition', terms: check.conditions.any }
}
/**
 * Describe a check and start its criteria table.
 * @param body - Expanded diagnostic area.
 * @param check - Selected policy.
 * @param mode - Caption for how conditions combine.
 * @returns Table body receiving one row per condition.
 */
function criteriaHead(body: HTMLElement, check: Check, mode: string) {
  const meta = el(body, 'div', undefined, 'check-meta')
  el(meta, 'span', mode)
  el(meta, 'span', check.severity + ' priority')
  const criteria = el(body, 'table')
  criteria.setAttribute('aria-label', check.title + ' criteria')
  const header = criteria.createTHead().insertRow()
  for (const label of ['Measure', 'Review if', 'Observed'])
    el(header, 'th', label).scope = 'col'
  return criteria.createTBody()
}
/**
 * Link an example to its revision, or show it as text when it has none.
 * @param node - Example list.
 * @param example - Supporting observation.
 * @param open - Drill-down to a revision.
 */
function exampleLink(node: HTMLElement, example: Example, open: Open) {
  const id = example.commit
  if (!id) {
    el(node, 'small', example.label)
    return
  }
  const button = el(node, 'button', undefined, 'link')
  el(button, 'span', example.label)
  el(button, 'span', id.slice(0, 9), 'mono')
  button.onclick = () => {
    open(id)
  }
}
