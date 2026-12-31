/** @file Replay per-file size and complexity so the measured codebase can be read at any period. */

import type { Commit } from '@commit-fit/domain'
import {
  amount,
  commitFacts,
  emptyPulse,
  fileChange,
  tally,
  type Change,
  type ConcernKey,
  type Pulse,
} from './concern-measures.js'

export type Precision = 4 | 7 | 10

/** Chronological file revisions grouped by path and aligned to UTC periods. */
export interface CodebaseHistory {
  precision: Precision
  periods: string[]
  pulse: Pulse[]
  files: Map<string, Change[]>
}

/**
 * A folder or file as measured at one period, with that period's own movement.
 * `total` and `recent` follow the requested concern: through the period, and inside it.
 */
export interface CodebaseNode {
  name: string
  path: string
  folder: boolean
  files: number
  lines: number
  complexity: number
  added: number
  deleted: number
  growth: number
  total: number
  recent: number
  commits: string[]
}

/** Whole-selection totals at the close of one period. */
export interface CodebaseTotal {
  date: string
  files: number
  lines: number
  complexity: number
  growth: number
  reduction: number
  commits: string[]
}

const day = 86400000

/**
 * Read the commit timestamp used across time-based views.
 * @param commit - Analyzed revision.
 * @returns Epoch milliseconds or NaN for an invalid date.
 */
const time = (commit: Commit) => Date.parse(commit.committedAt ?? commit.date)

/**
 * Keep revisions with a usable diff and date, oldest first.
 * @param commits - Selected revisions in any order.
 * @returns Non-merge revisions paired with their timestamp.
 */
export function ordered(commits: readonly Commit[]) {
  return commits
    .filter((c) => c.parents.length < 2 && !c.diffUnavailable)
    .map((commit) => ({ commit, at: time(commit) }))
    .filter((row) => Number.isFinite(row.at))
    .sort((a, b) => a.at - b.at)
}

/**
 * Measure the time covered by dated revisions.
 * @param rows - Revisions paired with their timestamp, oldest first.
 * @returns Days between the oldest and the newest, or zero for an empty history.
 */
function spanDays(rows: ReturnType<typeof ordered>) {
  const first = rows.at(0)
  const last = rows.at(-1)
  return first && last ? (last.at - first.at) / day : 0
}

const scales: readonly (readonly [number, Precision])[] = [
  [92, 10],
  [3660, 7],
]

/**
 * Choose days for short histories, months for ordinary ones and years for very long ones.
 * @param commits - Selected revisions.
 * @returns Length of the UTC date prefix that yields a readable number of steps.
 */
export function timeScale(commits: readonly Commit[]): Precision {
  const span = spanDays(ordered(commits))
  return scales.find(([limit]) => span <= limit)?.[1] ?? 4
}

/**
 * Find the tally for a period, opening the period when the date is new.
 * @param history - History being built, updated in place.
 * @param date - Period label of the next revision.
 * @returns The period's tally.
 */
function openPeriod(history: CodebaseHistory, date: string) {
  const last = history.pulse.at(-1)
  if (last && history.periods.at(-1) === date) return last
  const beat = emptyPulse()
  history.periods.push(date)
  history.pulse.push(beat)
  return beat
}

/**
 * Append one file revision to its path.
 * @param files - Revisions per path, updated in place.
 * @param path - Repository-relative file path.
 * @param change - File revision to append.
 */
function pushChange(
  files: Map<string, Change[]>,
  path: string,
  change: Change,
) {
  const changes = files.get(path) ?? []
  changes.push(change)
  files.set(path, changes)
}

/**
 * Add one revision to its period and to every file it changed.
 * @param history - History being built, updated in place.
 * @param commit - Revision to index.
 * @param date - Period label of the revision.
 */
function index(history: CodebaseHistory, commit: Commit, date: string) {
  const facts = commitFacts(commit)
  tally(openPeriod(history, date), commit, facts)
  const period = history.periods.length - 1
  for (const file of commit.files)
    pushChange(
      history.files,
      file.path,
      fileChange(commit, file, period, facts),
    )
}

/**
 * Index every file revision once so later reads avoid rescanning commits.
 * Inventory baselines set a starting level and never count as growth.
 * @param commits - Selected revisions in any order.
 * @param precision - UTC date prefix length, chosen from the span when omitted.
 * @returns Period labels, per-period tallies and per-file changes in chronological order.
 */
export function codebaseHistory(
  commits: readonly Commit[],
  precision: Precision = timeScale(commits),
): CodebaseHistory {
  const history: CodebaseHistory = {
    precision,
    periods: [],
    pulse: [],
    files: new Map(),
  }
  for (const { commit, at } of ordered(commits))
    index(history, commit, new Date(at).toISOString().slice(0, precision))
  return history
}

/**
 * Create an empty measurement for a path.
 * @param name - Display name within the current folder.
 * @param path - Repository-relative path, ending in a slash for folders.
 * @returns A node with zero totals.
 */
export function emptyNode(name: string, path: string): CodebaseNode {
  return {
    name,
    path,
    folder: name.endsWith('/'),
    files: 0,
    lines: 0,
    complexity: 0,
    added: 0,
    deleted: 0,
    growth: 0,
    total: 0,
    recent: 0,
    commits: [],
  }
}

/** Where to read the codebase: a period, and the concern that fills `total` and `recent`. */
interface Moment {
  index: number
  concern: ConcernKey
}

/**
 * Carry one revision into a file's standing state.
 * @param node - File accumulator, updated in place.
 * @param change - Revision at or before the selected period.
 * @param concern - Concern to total.
 * @returns Net lines the revision added.
 */
function settle(node: CodebaseNode, change: Change, concern: ConcernKey) {
  node.complexity = change.after ?? node.complexity
  node.total += amount(change, concern)
  return change.added - change.deleted
}

/**
 * Record one revision as movement inside the selected period.
 * @param node - File accumulator, updated in place.
 * @param change - Revision inside the selected period.
 * @param concern - Concern to total.
 */
function move(node: CodebaseNode, change: Change, concern: ConcernKey) {
  node.recent += amount(change, concern)
  node.added += change.added
  node.deleted += change.deleted
  node.growth += change.delta
  node.commits.push(change.id)
}

/**
 * Set a file's size and whether it still has measurable content.
 * @param node - File accumulator, updated in place.
 * @param net - Net lines across the included revisions.
 */
function size(node: CodebaseNode, net: number) {
  node.lines = Math.max(0, net)
  node.files = Number(node.lines > 0 || node.complexity > 0)
}

/**
 * Keep a file that has content or changed in the period, reading complexity as a level.
 * @param node - File state at the selected period.
 * @param concern - Concern being totaled.
 * @returns The node, or undefined when there is nothing to show.
 */
function finish(node: CodebaseNode, concern: ConcernKey) {
  if (concern === 'complexity') node.total = node.complexity
  return node.files + node.commits.length > 0 ? node : undefined
}

/**
 * Fold one file's revisions up to a period, keeping that period's movement separate.
 * @param path - Repository-relative file path.
 * @param changes - Chronological revisions of the file.
 * @param moment - Last period to include and the concern to total.
 * @returns The file's state, or undefined when it has no content and did not change.
 */
function fileAt(path: string, changes: readonly Change[], moment: Moment) {
  const { index, concern } = moment
  const node = emptyNode(path.slice(path.lastIndexOf('/') + 1), path)
  const past = changes.filter((change) => change.period <= index)
  let net = 0
  for (const change of past) net += settle(node, change, concern)
  for (const change of past.filter((c) => c.period === index))
    move(node, change, concern)
  size(node, net)
  return finish(node, concern)
}

/**
 * Add a file's measurements to its containing node.
 * @param target - Folder or file accumulator.
 * @param file - File state at the selected period.
 */
function absorb(target: CodebaseNode, file: CodebaseNode) {
  target.files += file.files
  target.lines += file.lines
  target.complexity += file.complexity
  target.added += file.added
  target.deleted += file.deleted
  target.growth += file.growth
  target.total += file.total
  target.recent += file.recent
  target.commits.push(...file.commits)
}

/**
 * Count a revision once when it touched several files under the same node.
 * @param node - Accumulated folder, file or total.
 * @returns The same node with distinct revision identifiers.
 */
function distinct(node: CodebaseNode) {
  node.commits = [...new Set(node.commits)]
  return node
}

/**
 * Order files by the followed total, then size, then path.
 * @param a - First file.
 * @param b - Second file.
 * @returns Sort order placing the most affected file first.
 */
function byTotal(a: CodebaseNode, b: CodebaseNode) {
  return b.total - a.total || b.lines - a.lines || a.path.localeCompare(b.path)
}

/**
 * List every measured file under a folder at one period, the most affected first.
 * @param history - Indexed file revisions.
 * @param index - Period position.
 * @param folder - Directory prefix ending in a slash, or empty for the root.
 * @param concern - Concern that fills each file's total, complexity when omitted.
 * @returns File states ordered by the concern's total, then size, then path.
 */
export function filesAt(
  history: CodebaseHistory,
  index: number,
  folder = '',
  concern: ConcernKey = 'complexity',
) {
  return [...history.files]
    .filter(([path]) => path.startsWith(folder))
    .flatMap(
      ([path, changes]) => fileAt(path, changes, { index, concern }) ?? [],
    )
    .sort(byTotal)
}

/**
 * Name the immediate child of a folder that contains a path.
 * @param rest - Path relative to the folder.
 * @returns A file name, or a folder name ending in a slash.
 */
function childName(rest: string) {
  const cut = rest.indexOf('/')
  return cut < 0 ? rest : rest.slice(0, cut + 1)
}

/**
 * Find a child accumulator, creating it on first use.
 * @param nodes - Children by name, updated in place.
 * @param folder - Directory prefix of the open folder.
 * @param name - Child name within the folder.
 * @returns The child's accumulator.
 */
function childOf(
  nodes: Map<string, CodebaseNode>,
  folder: string,
  name: string,
) {
  const found = nodes.get(name)
  if (found) return found
  const node = emptyNode(name, folder + name)
  nodes.set(name, node)
  return node
}

/**
 * Order children by size, then name.
 * @param a - First child.
 * @param b - Second child.
 * @returns Sort order placing the largest child first.
 */
function bySize(a: CodebaseNode, b: CodebaseNode) {
  return b.lines - a.lines || a.name.localeCompare(b.name)
}

/**
 * Aggregate the immediate children of a folder at one period.
 * @param history - Indexed file revisions.
 * @param index - Period position.
 * @param folder - Directory prefix ending in a slash, or empty for the root.
 * @param concern - Concern that fills each node's total, complexity when omitted.
 * @returns Child folders and files ordered by size, then name.
 */
export function codebaseAt(
  history: CodebaseHistory,
  index: number,
  folder = '',
  concern: ConcernKey = 'complexity',
) {
  const nodes = new Map<string, CodebaseNode>()
  filesAt(history, index, folder, concern).forEach((file) => {
    const name = childName(file.path.slice(folder.length))
    absorb(childOf(nodes, folder, name), file)
  })
  return [...nodes.values()].map(distinct).sort(bySize)
}

/** Running size of one file while periods are replayed in order. */
interface Running {
  net: number
  complexity: number
}

/**
 * Group every file revision by the period that contains it.
 * @param history - Indexed file revisions.
 * @returns One list of path and change pairs per period.
 */
function byPeriod(history: CodebaseHistory) {
  const groups = history.periods.map((): [string, Change][] => [])
  const pairs = [...history.files].flatMap(([path, changes]) =>
    changes.map((change): [string, Change] => [path, change]),
  )
  pairs.forEach((pair) => groups[pair[1].period]?.push(pair))
  return groups
}

/**
 * Decide whether a file still has measurable content.
 * @param file - Running file state.
 * @returns One for a present file and zero otherwise.
 */
const present = (file: Running) => Number(file.net > 0 || file.complexity > 0)

/**
 * Apply one revision to a running file and report what moved.
 * @param files - Running state per path, updated in place.
 * @param path - Repository-relative file path.
 * @param change - Revision to apply.
 * @returns Movement in files, lines and complexity.
 */
function step(files: Map<string, Running>, path: string, change: Change) {
  const file = files.get(path) ?? { net: 0, complexity: 0 }
  const before = { ...file }
  file.net += change.added - change.deleted
  file.complexity = change.after ?? file.complexity
  files.set(path, file)
  return {
    files: present(file) - present(before),
    lines: Math.max(0, file.net) - Math.max(0, before.net),
    complexity: file.complexity - before.complexity,
  }
}

/**
 * Net each file's measured complexity change inside a period.
 * @param changes - Revisions inside the period.
 * @returns One net change per changed path.
 */
function netByPath(changes: [string, Change][]) {
  const deltas = new Map<string, number>()
  for (const [path, change] of changes)
    deltas.set(path, (deltas.get(path) ?? 0) + change.delta)
  return [...deltas.values()]
}

/**
 * Apply one period's revisions to the running files and report what moved.
 * @param files - Running state per path, updated in place.
 * @param changes - Revisions inside the period.
 * @returns Net movement in files, lines and complexity, with growth kept apart from reduction.
 */
function advance(files: Map<string, Running>, changes: [string, Change][]) {
  const moved = { files: 0, lines: 0, complexity: 0, growth: 0, reduction: 0 }
  for (const [path, change] of changes) {
    const part = step(files, path, change)
    moved.files += part.files
    moved.lines += part.lines
    moved.complexity += part.complexity
  }
  for (const delta of netByPath(changes)) {
    moved.growth += Math.max(0, delta)
    moved.reduction += Math.max(0, -delta)
  }
  return moved
}

/**
 * Total the measured codebase at the close of every period in one pass over the revisions.
 * @param history - Indexed file revisions.
 * @returns One row per period with size, complexity and that period's movement.
 */
export function codebaseTotals(history: CodebaseHistory): CodebaseTotal[] {
  const files = new Map<string, Running>()
  const level = { files: 0, lines: 0, complexity: 0 }
  return byPeriod(history).map((changes, index) => {
    const moved = advance(files, changes)
    level.files += moved.files
    level.lines += moved.lines
    level.complexity += moved.complexity
    return {
      date: String(history.periods[index]),
      ...level,
      growth: moved.growth,
      reduction: moved.reduction,
      commits: [...new Set(changes.map(([, change]) => change.id))],
    }
  })
}

/** A path to follow, the folder that lists it and the concern to total. */
interface Trace {
  path: string
  parent: string
  concern: ConcernKey
}

/**
 * Read one path's state at one period.
 * @param history - Indexed file revisions.
 * @param trace - Path to follow, its parent folder and the concern to total.
 * @param index - Period position.
 * @returns The folder or file state, or undefined when it is absent.
 */
function stateAt(history: CodebaseHistory, trace: Trace, index: number) {
  const { path, parent, concern } = trace
  const nodes = path.endsWith('/')
    ? codebaseAt(history, index, parent, concern)
    : filesAt(history, index, path, concern)
  return nodes.find((node) => node.path === path)
}

/**
 * Follow one path through every period in which it changed.
 * @param history - Indexed file revisions.
 * @param path - File path, or a folder prefix ending in a slash.
 * @param concern - Concern that fills each state's total, complexity when omitted.
 * @returns Chronological states for the periods that touched the path.
 */
export function pathTrajectory(
  history: CodebaseHistory,
  path: string,
  concern: ConcernKey = 'complexity',
) {
  const tail = path.endsWith('/') ? 2 : 1
  const parent = path.slice(0, path.lastIndexOf('/', path.length - tail) + 1)
  return history.periods.flatMap((date, index) => {
    const node = stateAt(history, { path, parent, concern }, index)
    return node?.commits.length ? [{ ...node, date }] : []
  })
}
