/** @file Explore one period’s changed paths with a navigable treemap and text controls. */

import type { Commit } from '@commit-fit/domain'
import type { TreemapSeriesOption } from 'echarts'
import { init, use } from 'echarts/core'
import { TreemapChart } from 'echarts/charts'
import { CanvasRenderer } from 'echarts/renderers'
import { el } from './element.js'
import { colors } from './palette.js'
import { number, type OpenCommits } from './time-inspector.js'
import { treemapFrame } from './treemap-frame.js'

use([TreemapChart, CanvasRenderer])

interface Tile {
  name: string
  added: number
  deleted: number
  commits: Set<string>
}
/**
 * Measure the area assigned to a file or folder.
 * @param t - Aggregated tile.
 * @returns Total changed lines.
 */
const size = (t: Tile) => t.added + t.deleted
/**
 * Describe both sides of a tile’s diff.
 * @param t - Aggregated tile.
 * @returns Formatted additions and deletions.
 */
const totals = (t: Tile) => '+' + number(t.added) + '   −' + number(t.deleted)
const pageSize = 24

/**
 * Name the immediate child of a folder that contains a path.
 * @param path - Repository-relative file path inside the folder.
 * @param folder - Current directory prefix.
 * @returns File name, or subfolder name with a trailing slash.
 */
function childName(path: string, folder: string) {
  const rest = path.slice(folder.length)
  return rest.slice(0, rest.indexOf('/') + 1) || rest
}
/**
 * Find a child tile, creating an empty one on first use.
 * @param entries - Tiles by child name in first-seen order.
 * @param name - Child file or folder name.
 * @returns Tile accumulating the child’s changes.
 */
function tileFor(entries: Map<string, Tile>, name: string) {
  const known = entries.get(name)
  if (known) return known
  const tile = { name, added: 0, deleted: 0, commits: new Set<string>() }
  entries.set(name, tile)
  return tile
}
/**
 * Describe the visible slice of a folder’s changed paths.
 * @param page - Zero-based index of the first visible path.
 * @param shown - Visible path count.
 * @param total - Changed path count in the folder.
 * @returns Status text.
 */
function pageStatus(page: number, shown: number, total: number) {
  return shown
    ? number(page + 1) + '–' + number(page + shown) + ' of ' + number(total)
    : 'No changes here in this period'
}
/**
 * Aggregate immediate descendants without expanding deeper folders.
 * @param rows - Period commits.
 * @param folder - Current directory prefix.
 * @returns Ranked child tiles with supporting revision IDs.
 */
function children(rows: Commit[], folder: string) {
  const entries = new Map<string, Tile>()
  for (const c of rows)
    for (const file of c.files.filter((f) => f.path.startsWith(folder))) {
      const tile = tileFor(entries, childName(file.path, folder))
      tile.added += file.added
      tile.deleted += file.deleted
      tile.commits.add(c.id)
    }
  return [...entries.values()].sort(
    (a, b) => size(b) - size(a) || a.name.localeCompare(b.name),
  )
}
/**
 * Prepare a bounded treemap with readable labels.
 * @param tiles - Tiles on this page.
 * @returns ECharts treemap series.
 */
function seriesFor(tiles: Tile[]): TreemapSeriesOption {
  return {
    ...treemapFrame,
    animation: false,
    label: {
      show: true,
      color: '#fff',
      fontWeight: 600,
      fontSize: 15,
      lineHeight: 22,
      align: 'left',
      position: 'insideTopLeft',
      distance: 10,
      overflow: 'truncate',
    },
    emphasis: { itemStyle: { borderWidth: 3, borderColor: colors.ink } },
    data: tiles.map((t) => ({
      name: t.name,
      id: t.name,
      value: Math.max(1, size(t)),
      label: {
        /**
         * Label the tile with its name and line changes.
         * @returns Multiline tile text.
         */
        formatter: () => t.name + '\n' + totals(t),
      },
      tooltip: {
        /**
         * Describe the hovered file or folder.
         * @returns Detailed tooltip text.
         */
        formatter: () =>
          t.name + '\n' + totals(t) + '\nCommits · ' + number(t.commits.size),
      },
      itemStyle: {
        color:
          t.added > t.deleted
            ? colors.positive
            : t.added < t.deleted
              ? colors.warning
              : colors.cobalt,
      },
    })),
  }
}

/**
 * Build the hidden navigator with its breadcrumb, pager, plot and path list.
 * @param frame - Timeline frame.
 * @returns Elements refreshed on each drawing.
 */
function controls(frame: HTMLElement) {
  const root = el(frame, 'div', undefined, 'file-map')
  root.hidden = true
  const bar = el(root, 'div', undefined, 'file-tools')
  const parent = el(bar, 'button', 'Up a folder')
  const location = el(bar, 'b', undefined, 'mono')
  location.tabIndex = -1
  const prev = el(bar, 'button', '‹')
  prev.setAttribute('aria-label', 'Previous paths')
  const status = el(bar, 'small')
  status.setAttribute('role', 'status')
  const next = el(bar, 'button', '›')
  next.setAttribute('aria-label', 'Next paths')
  const plot = el(root, 'div', undefined, 'file-plot')
  plot.setAttribute('aria-hidden', 'true')
  const key = el(root, 'div', undefined, 'quality-key')
  el(key, 'span', 'More added', 'key-added')
  el(key, 'span', 'More deleted', 'key-deleted')
  el(key, 'span', 'Balanced')
  const detail = el(root, 'details')
  el(detail, 'summary', 'Browse paths and line counts')
  const list = el(detail, 'div', undefined, 'file-list')
  return { root, parent, location, prev, status, next, plot, key, detail, list }
}

/**
 * Create a time-aware file navigator that can pause playback.
 * @param frame - Timeline frame.
 * @param open - Callback opening matching commits.
 * @param pause - Playback pause handler.
 * @returns An updater accepting a period’s commits.
 */
export function fileMap(
  frame: HTMLElement,
  open: OpenCommits,
  pause: () => void,
) {
  const {
    root,
    parent,
    location,
    prev,
    status,
    next,
    plot,
    key,
    detail,
    list,
  } = controls(frame)
  let chart: ReturnType<typeof init> | undefined
  let folder = ''
  let rows: Commit[] = []
  let page = 0
  let entries: Tile[] = []
  let tiles: Tile[] = []
  /**
   * Drill into a folder or open a file’s revisions.
   * @param t - Selected tile.
   */
  function choose(t: Tile) {
    pause()
    const path = folder + t.name
    if (t.name.endsWith('/')) navigate(path)
    else open(path, [...t.commits])
  }
  /**
   * Switch directory scope and return to its first page.
   * @param path - Repository-relative directory prefix.
   */
  function navigate(path: string) {
    folder = path
    entries = children(rows, folder)
    draw(0)
    location.focus({ preventScroll: true })
  }
  /**
   * Add the text control equivalent to one treemap tile.
   * @param t - Visible tile.
   */
  function listTile(t: Tile) {
    const btn = el(list, 'button')
    el(btn, 'span', t.name)
    el(btn, 'b', totals(t))
    btn.onclick = () => {
      choose(t)
    }
  }
  /**
   * Create the treemap on first use and keep it sized to its plot.
   * @returns Mounted chart.
   */
  function mounted() {
    if (chart) return chart
    const created = init(plot, undefined, { renderer: 'canvas' })
    chart = created
    created.on('click', (p) => {
      const t = tiles.find((item) => item.name === p.name)
      if (t) choose(t)
    })
    new ResizeObserver(() => {
      created.resize()
    }).observe(plot)
    return created
  }
  /**
   * Refresh treemap tiles, breadcrumbs and equivalent text controls.
   * @param offset - First tile to display.
   */
  function draw(offset: number) {
    page = offset
    tiles = entries.slice(page, page + pageSize)
    location.textContent = folder || 'Repository root'
    parent.disabled = !folder
    prev.hidden = next.hidden = entries.length <= pageSize
    prev.disabled = page === 0
    next.disabled = page + pageSize >= entries.length
    status.textContent = pageStatus(page, tiles.length, entries.length)
    plot.hidden = key.hidden = detail.hidden = !tiles.length
    list.replaceChildren()
    if (!tiles.length) return
    tiles.forEach(listTile)
    const view = mounted()
    view.clear()
    view.resize()
    view.setOption(
      {
        animation: false,
        tooltip: { renderMode: 'richText', confine: true },
        series: [seriesFor(tiles)],
      },
      true,
    )
  }
  parent.onclick = () => {
    pause()
    navigate(folder.slice(0, folder.lastIndexOf('/', folder.length - 2) + 1))
  }
  prev.onclick = () => {
    pause()
    draw(page - pageSize)
  }
  next.onclick = () => {
    pause()
    draw(page + pageSize)
  }
  detail.ontoggle = () => {
    pause()
  }
  return {
    root,
    /**
     * Refresh the map when the active period changes.
     * @param items - New period commits.
     */
    update(items: Commit[]) {
      if (items !== rows) {
        rows = items
        entries = children(rows, folder)
        page = 0
      }
      draw(page)
    },
  }
}
