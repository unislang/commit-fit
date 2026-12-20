/** @file Trace the nearest changed source and distinguish structural test links from execution. */
import type { Commit } from '@commit-fit/domain'
import type { importGraph } from './import-graph.js'
import { lineEvidence } from './line-coverage.js'

type Graph = ReturnType<typeof importGraph>
type Files = Pick<Commit['files'][number], 'path' | 'ranges'>[]
type Step = { path: string; distance: number; via: string | null }

/**
 * Traverse each reachable vertex once, retaining a shortest predecessor for display.
 * @param seeds - Distinct starting vertices.
 * @param edges - Adjacency list oriented in the direction of travel.
 * @param allowed - Optional subgraph to search.
 * @returns Paths in breadth-first order, including the seeds.
 */
function walk(
  seeds: string[],
  edges: Graph['consumers'],
  allowed?: ReadonlySet<string>,
) {
  const seen = new Set(seeds)
  const queue: Step[] = seeds.map((path) => ({ path, distance: 0, via: null }))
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
  const sources = paths.filter((p) => dependencies.has(p) && !tests.has(p))
  if (focus !== undefined && !sources.includes(focus))
    throw Error('Expected a changed, parsed source path')
  const steps = walk(focus === undefined ? sources : [focus], consumers)
  const reached = new Set(steps.map((s) => s.path))
  const linked = steps
    .filter((s) => tests.has(s.path))
    .map((s) => ({ ...s, changed: changes.has(s.path) }))
  const connections = new Map(
    walk(
      linked.map((s) => s.path),
      dependencies,
      reached,
    ).map((s) => [s.path, s.via]),
  )
  const modules = steps
    .filter((s) => !tests.has(s.path))
    .map((s) => ({
      ...s,
      testVia: connections.get(s.path) ?? null,
      coverage: lineEvidence(coverage.get(s.path), changes.get(s.path) ?? []),
    }))
  return {
    diagnostics,
    consumers: Object.fromEntries(
      steps.map(({ path }) => [path, Array.from(consumers.get(path) ?? [])]),
    ),
    unassessed: paths.filter((p) => !dependencies.has(p)),
    outsideTests: paths.filter((p) => tests.has(p) && !reached.has(p)),
    modules,
    tests: linked,
  }
}
