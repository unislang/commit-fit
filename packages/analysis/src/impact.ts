/** @file Trace the nearest changed source and distinguish structural test links from execution. */
import { moduleStructure, type ModuleLinks } from './module-structure.js'
import type { ChangedFile, ChangedRange } from '@commit-fit/domain'
import type { importGraph } from './import-graph.js'
import { lineEvidence, type LineEvidence } from './line-coverage.js'

type Graph = ReturnType<typeof importGraph>
type Files = Pick<ChangedFile, 'path' | 'ranges'>[]
/** A path reached from a change, its distance and the path it came from. */
export type ImpactStep = { path: string; distance: number; via: string | null }
/** An affected production module, its next step toward a test and its coverage. */
export type ImpactModule = ImpactStep & {
  testVia: string | null
  coverage: LineEvidence
}
/** A test reached from a change, and whether the change touched it. */
export type LinkedTest = ImpactStep & { changed: boolean }

/**
 * Traverse each reachable vertex once, retaining a shortest predecessor for display.
 * @param seeds - Distinct starting vertices.
 * @param edges - Adjacency list oriented in the direction of travel.
 * @param allowed - Optional subgraph to search.
 * @returns Paths in breadth-first order, including the seeds.
 */
function walk(
  seeds: string[],
  edges: ModuleLinks,
  allowed?: ReadonlySet<string>,
) {
  const seen = new Set(seeds)
  const queue: ImpactStep[] = seeds.map((path) => ({
    path,
    distance: 0,
    via: null,
  }))
  for (const current of queue) {
    for (const path of edges.get(current.path) ?? []) {
      if (seen.has(path) || (allowed && !allowed.has(path))) continue
      seen.add(path)
      queue.push({ path, distance: current.distance + 1, via: current.path })
    }
  }
  return queue
}

/**
 * Trace candidate tests back to affected modules without following unrelated inputs.
 * @param graph - Import relationships and test classifications.
 * @param steps - Affected files in breadth-first order.
 * @param changes - Paths changed in the selected revision.
 * @returns Reached paths, candidate tests and each reachable module’s next step toward a test.
 */
function testConnections(
  graph: Graph,
  steps: readonly ImpactStep[],
  changes: ReadonlyMap<string, ChangedRange[]>,
) {
  const { dependencies, tests } = graph
  const reached = new Set(steps.map((s) => s.path))
  const linked: LinkedTest[] = steps
    .filter((s) => tests.has(s.path))
    .map((s) => ({ ...s, changed: changes.has(s.path) }))
  const connections = new Map(
    walk(
      linked.map((s) => s.path),
      dependencies,
      reached,
    ).map((s) => [s.path, s.via]),
  )
  return { reached, linked, connections }
}

/**
 * Select graph roots before walking the reverse dependencies.
 * @param graph - Parsed modules and test identities.
 * @param paths - Distinct changed paths.
 * @param focus - Optional single starting path.
 * @returns The selected changed production sources.
 * @throws If the requested focus is not a changed production source.
 */
function changedSources(
  graph: Graph,
  paths: readonly string[],
  focus?: string,
) {
  const sources = paths.filter(
    (path) => graph.dependencies.has(path) && !graph.tests.has(path),
  )
  if (focus === undefined) return sources
  if (!sources.includes(focus))
    throw Error('Expected a changed, parsed source path')
  return [focus]
}

/**
 * Classify affected modules and tests from a single revision without executing the project.
 * @param graph - Reverse dependencies and test classifications for the post-change tree.
 * @param files - First-parent file changes with ordered line ranges.
 * @param coverage - Counters supplied for this revision only.
 * @param focus - Optional changed source to isolate in a multi-file commit.
 * @returns Distinct impacted files, test reachability and line-level evidence.
 * @throws If a requested path is outside the changed, parsed production sources.
 */
export function changeImpact(
  graph: Graph,
  files: Files,
  coverage: ReadonlyMap<string, ReadonlyMap<number, number>>,
  focus?: string,
) {
  const { dependencies, consumers, tests, diagnostics } = graph
  const changes = new Map(files.map((f) => [f.path, f.ranges]))
  const paths = [...changes.keys()]
  const steps = walk(changedSources(graph, paths, focus), consumers)
  const { reached, linked, connections } = testConnections(
    graph,
    steps,
    changes,
  )
  const modules: ImpactModule[] = steps
    .filter((s) => !tests.has(s.path))
    .map((s) => ({
      ...s,
      testVia: connections.get(s.path) ?? null,
      coverage: lineEvidence(coverage.get(s.path), changes.get(s.path) ?? []),
    }))
  return {
    diagnostics,
    architecture: moduleStructure(dependencies, tests),
    consumers: Object.fromEntries(
      steps.map(({ path }) => [path, Array.from(consumers.get(path) ?? [])]),
    ),
    unassessed: paths.filter((p) => !dependencies.has(p)),
    outsideTests: paths.filter((p) => tests.has(p) && !reached.has(p)),
    modules,
    tests: linked,
  }
}
