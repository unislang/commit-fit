/** @file Render bounded Mermaid diagrams with a text alternative and paging. */

import type * as Mermaid from 'mermaid'
import { patterns, type ChangedFile, type Commit } from '@commit-fit/domain'
// Treat every label as untrusted data. No directives, markup, interpolation or links.
/**
 * Normalize untrusted display text for a Mermaid node.
 * @param text - Original label.
 * @returns Diagram-safe label.
 */
function label(text: string) {
  return (
    text
      .replace(/[^\p{L}\p{N} .,_+/:()×²−→–-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100) || 'Change'
  )
}
/**
 * Localize diagram counts.
 * @param x - Numeric value.
 * @returns Formatted number.
 */
const n = (x: number) => String(x)
/**
 * Compute inclusive line endpoints for a diff side.
 * @param start - First line.
 * @param count - Changed line count.
 * @returns Range label or an explicit empty side.
 */
function span(start: number, count: number) {
  return count ? n(start) + '–' + n(start + count - 1) : 'none'
}
/**
 * Generate diagram source for one page of a commit’s changes.
 * @param c - Analyzed change.
 * @param start - First file index.
 * @returns Mermaid graph text.
 */
export function diagram(c: Commit, start: number) {
  const lines = [
    'flowchart LR',
    'C["' + label(c.summary || c.title) + '"]:::commit',
  ]
  const files = c.files.slice(start, start + 4).flatMap(fileNodes)
  const rules = [...new Set(c.findings.map((f) => f.rule))].slice(0, 3)
  const reviews = rules.map(
    (rule, i) => 'C -.-> A' + n(i) + '["Review · ' + label(rule) + '"]:::flag',
  )
  return lines
    .concat(
      files,
      reviews,
      'classDef commit fill:#081d38,color:#fff,stroke:#081d38',
      'classDef file fill:#e1edff,color:#081d38,stroke:#144ec9',
      'classDef flag fill:#fff0db,color:#7c3606,stroke:#b65416',
    )
    .join('\n')
}
/**
 * Describe one changed file with its ranges and complexity.
 * @param f - Changed file on the current page.
 * @param i - Position of the file on the page.
 * @returns Graph lines for the file and its details.
 */
function fileNodes(f: ChangedFile, i: number) {
  const id = 'F' + n(i)
  const path = f.path.length > 48 ? '…' + f.path.slice(-47) : f.path
  const size = f.binary ? 'binary' : '+' + n(f.added) + ' −' + n(f.deleted)
  return [
    'C --> ' + id + '["' + label(path) + ' · ' + size + '"]:::file',
    ...rangeNodes(id, f),
    ...scoreNodes(id, f),
  ]
}
/**
 * Describe the first two changed ranges of a file and count the rest.
 * @param id - Graph identifier of the file.
 * @param f - Changed file.
 * @returns Graph lines for the ranges.
 */
function rangeNodes(id: string, f: ChangedFile) {
  const link = id + ' --> ' + id
  const shown = f.ranges
    .slice(0, 2)
    .map(
      (r, j) =>
        `${link}R${n(j)}["Old ${span(r.oldStart, r.deleted)} → New ${span(r.newStart, r.added)}"]`,
    )
  if (f.ranges.length > 2)
    shown.push(link + 'More["+' + n(f.ranges.length - 2) + ' other ranges"]')
  return shown
}
/**
 * Describe the complexity change of a file with up to two structural hints.
 * @param id - Graph identifier of the file.
 * @param f - Changed file.
 * @returns Graph lines for the score, or none for an unmeasured file.
 */
function scoreNodes(id: string, f: ChangedFile) {
  const score = f.complexity
  if (!score) return []
  const link = id + ' --> ' + id
  const observations = score.observations ?? []
  return [
    `${link}CC["Cyclomatic ${n(score.before)} → ${n(score.after)}"]`,
    ...observations.slice(0, 2).map((o, j) => {
      const { hint } = patterns[o.kind].remediation
      const change = `${o.kind} ${n(o.before)} → ${n(o.after)}`
      return `${link}S${n(j)}["${label(o.name)} L${n(o.line)} · ${change}"]:::flag --> ${id}H${n(j)}["${hint}"]:::file`
    }),
  ]
}

type Page = { total: number; size: number; unit: string }

let api: Promise<typeof Mermaid> | undefined
let serial = 0
/**
 * Attach the paged file relationship diagram.
 * @param parent - Destination section.
 * @param c - Analyzed commit.
 */
export function showDiagram(parent: HTMLElement, c: Commit) {
  mapPages(
    parent,
    { total: c.files.length, size: 4, unit: 'files' },
    'Summary, file changes, line ranges and review hints. Full details follow.',
    (start) => diagram(c, start),
    'Up to two ranges and structural hints per path. Full details below.',
  )
}
/**
 * Attach the paged co-change diagram.
 * @param parent - Destination panel.
 * @param hubs - Ranked files and their neighbors.
 */
export function showCoupling(
  parent: HTMLElement,
  hubs: { path: string; edges: { path: string; count: number }[] }[],
) {
  const text = document.createElement('p')
  parent.append(text)
  mapPages(
    parent,
    { total: hubs.length, size: 1, unit: 'hub' },
    'Frequently co-changing paths. Edge labels show shared commit counts.',
    (start) => {
      const hub = hubs[start]
      if (!hub) throw Error('Invalid graph page')
      const edges = hub.edges.slice(0, 5)
      text.textContent =
        hub.path +
        ' · ' +
        n(hub.edges.length) +
        ' neighbors. Check for Shotgun Surgery. If one responsibility is spread across these paths, consider Fowler’s Move Function. Exclude generated files and routine test updates first.'
      return [
        'flowchart LR',
        'H["' + label(hub.path.slice(-40)) + '"]',
        ...edges.map(
          (edge, i) =>
            'H ---|' +
            n(edge.count) +
            '| P' +
            n(i) +
            '["' +
            label(edge.path.slice(-40)) +
            '"]',
        ),
        'style H fill:#081d38,color:#fff',
      ].join('\n')
    },
    'Up to five strongest connections by shared commit count.',
  )
}
/**
 * Load Mermaid once and apply the strict, static rendering settings.
 * @returns The configured Mermaid API.
 * @throws If the Mermaid module cannot be loaded.
 */
async function loadMermaid() {
  api ??= import('mermaid')
  const { default: mermaid } = await api
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    htmlLabels: false,
    theme: 'neutral',
    flowchart: {
      useMaxWidth: false,
      curve: 'linear',
      nodeSpacing: 14,
      rankSpacing: 38,
    },
    suppressErrorRendering: true,
  })
  return mermaid
}
/**
 * Describe which items the current diagram page shows.
 * @param page - Total item count, items per page and unit label.
 * @param start - First item index on the page.
 * @param note - Interpretation guidance.
 * @returns Status text, or an empty-state label without items.
 */
function pageStatus(page: Page, start: number, note: string) {
  const { total, size, unit } = page
  if (!total) return 'No changed paths'
  const kind = unit === 'files' ? 'Files ' : 'Hub '
  const range = n(start + 1) + lastItem(total, start + size, size)
  return kind + range + ' of ' + n(total) + ' · ' + note
}
/**
 * Close the item range of a page holding several items.
 * @param total - Total item count.
 * @param end - Index after the last item a full page would hold.
 * @param size - Items per page.
 * @returns The last item number with a dash, or nothing for single-item pages.
 */
function lastItem(total: number, end: number, size: number) {
  return size > 1 ? '–' + n(Math.min(total, end)) : ''
}
/**
 * Coordinate asynchronous diagram rendering, alternatives and navigation.
 * @param parent - Diagram destination.
 * @param page - Total item count, items per page and unit label.
 * @param alt - Accessible description.
 * @param build - Graph builder accepting a start index.
 * @param note - Interpretation guidance.
 */
function mapPages(
  parent: HTMLElement,
  page: Page,
  alt: string,
  build: (start: number) => string,
  note: string,
) {
  const { total, size, unit } = page
  const box = document.createElement('section')
  box.className = 'diagram'
  const bar = document.createElement('div')
  bar.className = 'inline'
  const image = document.createElement('img')
  image.alt = alt
  const pre = document.createElement('pre')
  const status = document.createElement('small')
  status.setAttribute('role', 'status')
  const pane = document.createElement('div')
  pane.className = 'diagram-viewport'
  pane.tabIndex = 0
  pane.setAttribute('role', 'group')
  pane.setAttribute('aria-label', 'Change map')
  pane.append(image)
  box.append(bar, pane, pre)
  parent.append(box)
  let start = 0
  /**
   * Create a navigation control for the diagram.
   * @param text - Visible button name.
   * @param action - Page change handler.
   * @returns Button element.
   */
  function button(text: string, action: () => void) {
    const b = document.createElement('button')
    b.textContent = text
    b.onclick = action
    bar.append(b)
    return b
  }
  const prev = button('Previous ' + unit, () => {
    start -= size
    void render()
  })
  const next = button('Next ' + unit, () => {
    start += size
    void render()
  })
  const toggle = button('Mermaid source', () => {
    pre.hidden = !pre.hidden
    toggle.setAttribute('aria-expanded', String(!pre.hidden))
  })
  toggle.setAttribute('aria-expanded', 'false')
  const zoom = button('Enlarge', () => {
    const expanded = image.classList.toggle('enlarged')
    zoom.textContent = expanded ? 'Fit width' : 'Enlarge'
    pane.setAttribute(
      'aria-label',
      expanded ? 'Enlarged change map. Scroll with arrow keys.' : 'Change map',
    )
  })
  if (total <= size) prev.hidden = next.hidden = true
  pre.hidden = true
  bar.append(status)
  let current = 0
  /**
   * Render the active page while ignoring stale asynchronous results.
   * @returns A promise resolving once the diagram or fallback is displayed.
   */
  async function render() {
    current = ++serial
    const id = current
    prev.disabled = !start
    next.disabled = start + size >= total
    const source = build(start)
    pre.textContent = source
    zoom.hidden = image.hidden = true
    status.textContent = 'Drawing change map…'
    try {
      const mermaid = await loadMermaid()
      const { svg } = await mermaid.render('changeMap' + String(id), source)
      if (id !== current) return
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
      zoom.hidden = image.hidden = false
      status.textContent = pageStatus(page, start, note)
    } catch {
      status.textContent =
        'Diagram unavailable. See the Mermaid source and changes below.'
    }
  }
  void render()
}
