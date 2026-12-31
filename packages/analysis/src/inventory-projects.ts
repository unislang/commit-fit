/** @file Infer project roots, manifests, tools and package managers from one committed tree. */

import { Minimatch } from 'minimatch'
import type { Discovery, Project } from '@commit-fit/domain'
import { dependencies } from './dependencies.js'

type TreeFile = { path: string; bytes: number }
type Source = { after: string }
/** Read-only Git tree and source adapter. */
export interface Reader {
  tree: (id: string) => TreeFile[]
  sources: (
    revision: { id: string; parents: string[] },
    paths: string[],
  ) => Map<string, Source>
}
/** Project records of one revision, indexed by root. */
export type Projects = Map<string, Project>
type Scan = {
  readonly projects: Projects
  readonly markers: Map<string, string[]>
}

/**
 * Strip the last path component using Git separators.
 * @param path - Repository-relative path.
 * @returns Containing directory or the root marker.
 */
export function folder(path: string) {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.'
}

/**
 * Walk from a directory to the repository root.
 * @param path - Starting directory.
 * @returns Nearest-first candidate roots.
 */
export function lineage(path: string) {
  const roots = [path]
  while (path !== '.') {
    path = folder(path)
    roots.push(path)
  }
  return roots
}

/**
 * Deduplicate labels without sorting the input in place.
 * @param items - Collected labels.
 * @returns Sorted distinct labels.
 */
export const unique = (items: string[]) => [...new Set(items)].sort()

/**
 * Compile discovery patterns once for repeated tree traversal.
 * @param patterns - Git path globs.
 * @returns A path predicate honoring dotfiles and basename rules.
 */
function matcher(patterns: string[]) {
  const rules = patterns.map(
    (pattern) =>
      new Minimatch(pattern, {
        dot: true,
        matchBase: true,
        platform: 'linux',
        nonegate: true,
      }),
  )
  /**
   * Check a repository path against the compiled rules.
   * @param path - Git path relative to the repository.
   * @returns Whether a configured rule matches.
   */
  const matches = (path: string) => rules.some((rule) => rule.match(path))
  return matches
}

/**
 * Build a classifier that allows overlapping path rules.
 * @param rules - Named pattern sets.
 * @returns A function returning all matching labels for a path.
 */
function labels(rules: Record<string, string[]>) {
  const entries = Object.entries(rules).map(([name, patterns]) => ({
    name,
    test: matcher(patterns),
  }))
  /**
   * Retain every applicable label for a path.
   * @param path - Repository path.
   * @returns Configured labels in declaration order.
   */
  const classifyPath = (path: string) =>
    entries.filter((rule) => rule.test(path)).map((rule) => rule.name)
  return classifyPath
}

/**
 * Compile every discovery pattern of a policy once per scan.
 * @param policy - Discovery rules.
 * @returns Classifiers for languages, manifests, tools, managers and any marker file.
 */
export function discoveryRules(policy: Discovery) {
  return {
    languages: labels(policy.languages),
    manifests: labels(policy.manifests),
    tools: labels(policy.tools),
    managers: policy.managers.map((rule) => ({
      ...rule,
      test: matcher(rule.markers),
    })),
    marker: matcher([
      ...Object.values(policy.manifests).flat(),
      ...Object.values(policy.tools).flat(),
      ...policy.managers.flatMap((rule) => rule.markers),
    ]),
  }
}

/** Compiled discovery classifiers. */
export type Rules = ReturnType<typeof discoveryRules>
/** Everything needed to inspect a revision. */
export type Context = {
  readonly reader: Reader
  readonly policy: Discovery
  readonly rules: Rules
}

/**
 * Resolve or initialize the current revision's project record.
 * @param projects - Project records collected so far.
 * @param root - Project root path.
 * @returns The scan-local project accumulator.
 */
function project(projects: Projects, root: string) {
  const item: Project = projects.get(root) ?? {
    root,
    ecosystems: [],
    managers: [],
    manifests: [],
    tools: [],
    libraries: [],
    unparsed: [],
  }
  projects.set(root, item)
  return item
}

/**
 * Remember a package manager seen for an ecosystem at a directory.
 * @param scan - Projects and manager markers of the revision.
 * @param place - Directory and ecosystem the manager applies to.
 * @param manager - Package manager name.
 */
function addMarker(
  scan: Scan,
  place: readonly [root: string, ecosystem: string],
  manager: string,
) {
  const key = JSON.stringify(place)
  scan.markers.set(key, [...(scan.markers.get(key) ?? []), manager])
}

/**
 * Decide whether a manifest is small and safely addressable enough to read.
 * @param file - Tree entry of the manifest.
 * @param policy - Read limits.
 * @returns Whether the manifest body should be requested.
 */
function readable(file: TreeFile, policy: Discovery) {
  return file.bytes <= policy.maxBytes && !file.path.includes('\n')
}

/**
 * Remember every package manager whose marker matches one tree entry.
 * @param scan - Projects and manager markers of the revision.
 * @param context - Discovery rules.
 * @param path - Marker file path.
 */
function recordManagers(scan: Scan, context: Context, path: string) {
  for (const m of context.rules.managers.filter((rule) => rule.test(path)))
    addMarker(scan, [folder(path), m.ecosystem], m.manager)
}

/**
 * Record manager markers and any manifest declared by one tree entry.
 * @param scan - Projects and manager markers of the revision.
 * @param context - Discovery rules and read limits.
 * @param file - Marker file from the tree.
 * @returns Whether the entry is a manifest whose body should be read.
 */
function recordFile(scan: Scan, context: Context, file: TreeFile) {
  const { path } = file
  recordManagers(scan, context, path)
  const found = context.rules.manifests(path)
  if (!found.length) return false
  const target = project(scan.projects, folder(path))
  target.manifests.push(path)
  target.ecosystems = unique([...target.ecosystems, ...found])
  const wanted = readable(file, context.policy)
  if (!wanted) target.unparsed.push(path)
  return wanted
}

/**
 * Add the declarations of one manifest body to its project.
 * @param scan - Projects and manager markers of the revision.
 * @param target - Project owning the manifest.
 * @param path - Manifest path.
 * @param body - Manifest text.
 */
function recordDeclarations(
  scan: Scan,
  target: Project,
  path: string,
  body: string,
) {
  const info = dependencies(path, body)
  if (!info.parsed) target.unparsed.push(path)
  target.libraries = unique([...target.libraries, ...info.libraries])
  if (info.declared) addMarker(scan, [target.root, 'Node'], info.declared)
}

/**
 * Record one requested manifest, noting a blob the reader could not supply.
 * @param scan - Projects and manager markers of the revision.
 * @param path - Manifest path.
 * @param source - Manifest contents when available.
 */
function recordSource(scan: Scan, path: string, source: Source | undefined) {
  const target = project(scan.projects, folder(path))
  if (source) recordDeclarations(scan, target, path, source.after)
  else target.unparsed.push(path)
}

/**
 * Read manifests in bounded batches and record their declarations.
 * @param scan - Projects and manager markers of the revision.
 * @param context - Git reader and batch size.
 * @param id - Commit object ID.
 * @param paths - Manifest paths to read.
 */
function readManifests(
  scan: Scan,
  context: Context,
  id: string,
  paths: readonly string[],
) {
  const { batchFiles } = context.policy
  for (let i = 0; i < paths.length; i += batchFiles) {
    const batch = paths.slice(i, i + batchFiles)
    const contents = context.reader.sources({ id, parents: [] }, batch)
    for (const path of batch) recordSource(scan, path, contents.get(path))
  }
}

/**
 * Resolve the nearest enclosing project of a path, or the repository root project.
 * @param projects - Project records collected so far.
 * @param path - Tool marker path.
 * @returns The project that owns the path.
 */
function enclosing(projects: Projects, path: string) {
  const root = lineage(folder(path)).find((p) => projects.has(p))
  return project(projects, root ?? '.')
}

/**
 * Attach each tool marker to the nearest enclosing project, or the repository root.
 * @param projects - Project records collected so far.
 * @param context - Discovery rules.
 * @param files - Marker files from the tree.
 */
function assignTools(
  projects: Projects,
  context: Context,
  files: readonly TreeFile[],
) {
  for (const { path } of files) {
    const names = context.rules.tools(path)
    if (!names.length) continue
    const target = enclosing(projects, path)
    target.tools = unique([...target.tools, ...names])
  }
}

/**
 * Find the managers marked nearest to a project for one ecosystem.
 * @param scan - Projects and manager markers of the revision.
 * @param root - Project root path.
 * @param ecosystem - Ecosystem declared by the project.
 * @returns Managers from the nearest marked directory, or none.
 */
function inherited(scan: Scan, root: string, ecosystem: string) {
  const nearest = lineage(root)
    .map((path) => scan.markers.get(JSON.stringify([path, ecosystem])))
    .find((managers) => managers !== undefined)
  return nearest ?? []
}

/**
 * Infer project boundaries and read supported manifests for one revision.
 * @param context - Git reader, discovery rules and read limits.
 * @param id - Commit object ID.
 * @returns Project records indexed by root.
 * @throws When the repository reader fails.
 */
export function inspectProjects(context: Context, id: string) {
  const scan: Scan = { projects: new Map(), markers: new Map() }
  const files = context.reader
    .tree(id)
    .filter((file) => context.rules.marker(file.path))
  const paths = files
    .filter((file) => recordFile(scan, context, file))
    .map((file) => file.path)
  readManifests(scan, context, id, paths)
  assignTools(scan.projects, context, files)
  for (const item of scan.projects.values())
    item.managers = unique(
      item.ecosystems.flatMap((e) => inherited(scan, item.root, e)),
    )
  return scan.projects
}
