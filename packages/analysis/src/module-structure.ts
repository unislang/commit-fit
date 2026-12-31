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
type Edge = { readonly source: string; readonly target: string }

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
  /**
   * Follow the next edge of the current module, or finish it when none remain.
   * @param frame - Module on top of the stack.
   */
  function advance(frame: Frame) {
    const next = frame.targets.next()
    if (next.done) {
      stack.pop()
      order.push(frame.name)
    } else enter(next.value)
  }
  for (const name of links.keys()) {
    enter(name)
    for (let frame = stack.at(-1); frame; frame = stack.at(-1)) advance(frame)
  }
  return order.reverse()
}

/**
 * Claim the importers of one module that no component holds yet.
 * @param sources - Importers of the module, when it has any.
 * @param assigned - Traversal-local set of modules already grouped, extended in place.
 * @returns Newly claimed importers.
 */
function claim(
  sources: ReadonlySet<string> | undefined,
  assigned: Set<string>,
) {
  const fresh = [...(sources ?? [])].filter((source) => !assigned.has(source))
  for (const source of fresh) assigned.add(source)
  return fresh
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
  for (const name of group) group.push(...claim(incoming.get(name), assigned))
  return group
}

/**
 * Find or start the importer set of one module.
 * @param incoming - Importers for each module, extended in place.
 * @param name - Imported module.
 * @returns The mutable importer set.
 */
function importersOf(incoming: Map<string, Set<string>>, name: string) {
  const sources = incoming.get(name) ?? new Set<string>()
  incoming.set(name, sources)
  return sources
}

/**
 * Reverse every edge of the dependency graph.
 * @param links - Production dependency adjacency by module.
 * @returns Importers for each imported module.
 */
function transpose(links: ModuleLinks) {
  const incoming = new Map<string, Set<string>>()
  for (const [source, targets] of links)
    for (const name of targets) importersOf(incoming, name).add(source)
  return incoming
}

/**
 * Tell a cyclic component from a single module that does not import itself.
 * @param members - Modules of one strongly connected component.
 * @param start - Module the component was collected from.
 * @param links - Production dependency adjacency by module.
 * @returns Whether the component contains at least one cycle.
 */
function cyclic(members: readonly string[], start: string, links: ModuleLinks) {
  return members.length > 1 || Boolean(links.get(start)?.has(start))
}

/**
 * Detect self imports and multi-file cycles in linear time.
 * @param links - Production dependency adjacency by module.
 * @returns Disjoint strongly connected groups containing at least one cycle.
 */
export function cyclicComponents(links: ModuleLinks) {
  const incoming = transpose(links)
  const assigned = new Set<string>()
  const groups: { start: string; members: string[] }[] = []
  for (const start of finishOrder(links))
    if (!assigned.has(start))
      groups.push({ start, members: component(start, incoming, assigned) })
  return groups
    .filter((group) => cyclic(group.members, group.start, links))
    .map((group) => group.members)
}

/**
 * Count how often each name occurs.
 * @param names - Names with repetitions.
 * @returns Occurrences by name.
 */
function occurrences(names: readonly string[]) {
  const counts = new Map<string, number>()
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1)
  return counts
}

/**
 * List the edges whose target is itself a module of the graph.
 * @param links - Production imports, excluding unresolved targets and tests.
 * @returns Resolved edges in source order.
 */
function resolvedEdges(links: ModuleLinks): Edge[] {
  return Array.from(links, ([source, targets]) =>
    [...targets]
      .filter((target) => links.has(target))
      .map((target) => ({ source, target })),
  ).flat()
}

/**
 * Count resolved inbound and outbound neighbors in the same production graph.
 * @param links - Production imports, excluding unresolved targets and tests.
 * @returns Per-file coupling, total edges and outgoing folder crossings.
 */
function coupling(links: ModuleLinks) {
  const edges = resolvedEdges(links)
  const crossing = edges.filter(
    (edge) => posix.dirname(edge.target) !== posix.dirname(edge.source),
  )
  const fanIn = occurrences(edges.map((edge) => edge.target))
  const fanOut = occurrences(edges.map((edge) => edge.source))
  const crossFolder = occurrences(crossing.map((edge) => edge.source))
  /**
   * Read a count that is zero for a module without such edges.
   * @param counts - Occurrences by module.
   * @param path - Module path.
   * @returns The recorded count or zero.
   */
  const read = (counts: ReadonlyMap<string, number>, path: string) =>
    counts.get(path) ?? 0
  return {
    files: Object.fromEntries(
      Array.from(links.keys(), (path): [string, ModuleCoupling] => [
        path,
        {
          fanIn: read(fanIn, path),
          fanOut: read(fanOut, path),
          crossFolder: read(crossFolder, path),
        },
      ]),
    ),
    edges: edges.length,
    crossFolderEdges: crossing.length,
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
  const links = new Map(
    Array.from(dependencies)
      .filter(([source]) => !tests.has(source))
      .map(([source, targets]) => [
        source,
        new Set(
          [...targets].filter((t) => dependencies.has(t) && !tests.has(t)),
        ),
      ]),
  )
  const { files, edges, crossFolderEdges } = coupling(links)
  return {
    files,
    edges,
    crossFolderEdges,
    cycles: cyclicComponents(links),
    folderLocality: edges ? (edges - crossFolderEdges) / edges : null,
  }
}
