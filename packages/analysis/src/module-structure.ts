/** @file Identify cyclic dependency groups, fan-in and folder coupling in a resolved module graph. */
import { posix } from 'node:path'

/** Imports keyed by module path. */
export type ModuleLinks = ReadonlyMap<string, ReadonlySet<string>>
/** Inbound, outbound and cross-folder import counts of one module. */
export type ModuleCoupling = {
  fanIn: number
  fanOut: number
  crossFolder: number
}
/** Production import topology at one revision. */
export type ModuleStructure = {
  files: Record<string, ModuleCoupling>
  edges: number
  crossFolderEdges: number
  cycles: string[][]
  folderLocality: number | null
}
type Frame = { name: string; targets: Iterator<string> }

/**
 * Visit every resolved module once in postorder without using the call stack.
 * @param links - Distinct outgoing production imports.
 * @returns Module names in reverse finish order for the transpose traversal.
 */
function finishOrder(links: ModuleLinks) {
  const seen = new Set<string>()
  const order: string[] = []
  const stack: Frame[] = []
  /**
   * Enter an unvisited module and remember the next edge to inspect.
   * @param name - Candidate production module.
   */
  function enter(name: string) {
    const targets = links.get(name)
    if (seen.has(name) || !targets) return
    seen.add(name)
    stack.push({ name, targets: targets.values() })
  }
  for (const name of links.keys()) {
    enter(name)
    for (let frame = stack.at(-1); frame; frame = stack.at(-1)) {
      const next = frame.targets.next()
      if (next.done) {
        stack.pop()
        order.push(frame.name)
      } else enter(next.value)
    }
  }
  return order.reverse()
}

/**
 * Collect a strongly connected group by following transpose edges.
 * @param start - First unassigned node in reverse finish order.
 * @param incoming - Importers for each module.
 * @param assigned - Traversal-local set of modules already grouped.
 * @returns Members of a single component, without implying a particular cycle path.
 */
function component(
  start: string,
  incoming: ModuleLinks,
  assigned: Set<string>,
) {
  const group = [start]
  assigned.add(start)
  for (const name of group) {
    for (const source of incoming.get(name) ?? []) {
      if (assigned.has(source)) continue
      assigned.add(source)
      group.push(source)
    }
  }
  return group
}

/**
 * Detect self imports and multi-file cycles in linear time.
 * @param links - Production dependency adjacency by module.
 * @returns Disjoint strongly connected groups containing at least one cycle.
 */
export function cyclicComponents(links: ModuleLinks) {
  const incoming = new Map<string, Set<string>>()
  for (const [source, targets] of links) {
    for (const name of targets) {
      const sources = incoming.get(name) ?? new Set<string>()
      sources.add(source)
      incoming.set(name, sources)
    }
  }
  const assigned = new Set<string>()
  const cycles: string[][] = []
  for (const name of finishOrder(links)) {
    if (assigned.has(name)) continue
    const members = component(name, incoming, assigned)
    if (members.length > 1 || links.get(name)?.has(name)) cycles.push(members)
  }
  return cycles
}

/**
 * Count resolved inbound and outbound neighbors in the same production graph.
 * @param links - Production imports, excluding unresolved targets and tests.
 * @returns Per-file coupling, total edges and outgoing folder crossings.
 */
function coupling(links: ModuleLinks) {
  const counts = new Map(
    Array.from(links, ([path, targets]) => [
      path,
      { targets, metrics: { fanIn: 0, fanOut: 0, crossFolder: 0 } },
    ]),
  )
  let edges = 0
  let crossFolderEdges = 0
  for (const [path, { metrics, targets }] of counts) {
    const folder = posix.dirname(path)
    for (const target of targets) {
      const consumer = counts.get(target)
      if (!consumer) continue
      consumer.metrics.fanIn++
      metrics.fanOut++
      edges++
      if (posix.dirname(target) !== folder) {
        metrics.crossFolder++
        crossFolderEdges++
      }
    }
  }
  return {
    files: Object.fromEntries(
      Array.from(counts, ([path, { metrics }]) => [path, metrics]),
    ),
    edges,
    crossFolderEdges,
  }
}

/**
 * Describe production topology at one revision. Folder locality is a proxy for grouping only.
 * @param dependencies - Parsed module imports keyed by repository-relative path.
 * @param tests - Test modules to exclude from both ends of every edge.
 * @returns Cyclic groups, structural coupling and the fraction of edges staying within a folder.
 */
export function moduleStructure(
  dependencies: ModuleLinks,
  tests: ReadonlySet<string>,
): ModuleStructure {
  const links = new Map<string, Set<string>>()
  for (const [source, targets] of dependencies) {
    if (tests.has(source)) continue
    const resolved = new Set<string>()
    for (const target of targets)
      if (dependencies.has(target) && !tests.has(target)) resolved.add(target)
    links.set(source, resolved)
  }
  const { files, edges, crossFolderEdges } = coupling(links)
  return {
    files,
    edges,
    crossFolderEdges,
    cycles: cyclicComponents(links),
    folderLocality: edges ? (edges - crossFolderEdges) / edges : null,
  }
}
