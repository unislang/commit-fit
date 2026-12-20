/** @file Discover project roots and associate changes with historical tooling and language metadata. */

import { Minimatch } from 'minimatch'
import type { Commit, Discovery, Project } from '@commit-fit/domain'
import { dependencies } from './dependencies.js'

interface Reader {
  tree: (id: string) => { path: string; bytes: number }[]
  sources: (
    revision: { id: string; parents: string[] },
    paths: string[],
  ) => Map<string, { after: string }>
}
/**
 * Strip the last path component using Git separators.
 * @param path - Repository-relative path.
 * @returns Containing directory or the root marker.
 */
function folder(path: string) {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.'
}
/**
 * Walk from a directory to the repository root.
 * @param path - Starting directory.
 * @returns Nearest-first candidate roots.
 */
function lineage(path: string) {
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
const unique = (items: string[]) => [...new Set(items)].sort()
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
 * Prepare a scan-local cache for commit enrichment and project snapshots.
 * @param reader - Read-only Git tree and source adapter.
 * @param policy - Discovery rules and read limits.
 * @returns An enrichment function returning a new commit and a detached project snapshot accessor.
 * @throws If the batch size is invalid.
 */
export function inventory(reader: Reader, policy: Discovery) {
  if (!Number.isSafeInteger(policy.batchFiles) || policy.batchFiles < 1)
    throw new RangeError('Expected a positive inventory batch size')
  const languages = labels(policy.languages)
  const manifests = labels(policy.manifests)
  const tools = labels(policy.tools)
  const managers = policy.managers.map((rule) => ({
    ...rule,
    test: matcher(rule.markers),
  }))
  const marker = matcher([
    ...Object.values(policy.manifests).flat(),
    ...Object.values(policy.tools).flat(),
    ...policy.managers.flatMap((rule) => rule.markers),
  ])
  const cache = new Map<string, Map<string, Project>>()

  /**
   * Infer project boundaries and read supported manifests for one revision.
   * @param id - Commit object ID.
   * @returns Project records indexed by root.
   * @throws When the repository reader fails.
   */
  function inspect(id: string) {
    const projects = new Map<string, Project>()
    /**
     * Resolve or initialize the current revision’s project record.
     * @param root - Project root path.
     * @returns The scan-local project accumulator.
     */
    function project(root: string) {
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
    const files = reader.tree(id).filter((file) => marker(file.path))
    const paths: string[] = []
    const markers = new Map<string, string[]>()
    for (const { path, bytes } of files) {
      const root = folder(path)
      for (const m of managers.filter((m) => m.test(path))) {
        const key = JSON.stringify([root, m.ecosystem])
        markers.set(key, [...(markers.get(key) ?? []), m.manager])
      }
      const found = manifests(path)
      if (!found.length) continue
      const target = project(root)
      target.manifests.push(path)
      target.ecosystems = unique([...target.ecosystems, ...found])
      if (bytes <= policy.maxBytes && !path.includes('\n')) paths.push(path)
      else target.unparsed.push(path)
    }
    for (let i = 0; i < paths.length; i += policy.batchFiles) {
      const batch = paths.slice(i, i + policy.batchFiles)
      const contents = reader.sources({ id, parents: [] }, batch)
      for (const path of batch) {
        const target = project(folder(path))
        const source = contents.get(path)
        if (!source) {
          target.unparsed.push(path)
          continue
        }
        const info = dependencies(path, source.after)
        if (!info.parsed) target.unparsed.push(path)
        target.libraries = unique([...target.libraries, ...info.libraries])
        if (info.declared)
          markers.set(JSON.stringify([target.root, 'Node']), [
            ...(markers.get(JSON.stringify([target.root, 'Node'])) ?? []),
            info.declared,
          ])
      }
    }
    for (const { path } of files) {
      const names = tools(path)
      if (names.length) {
        const target = project(
          lineage(folder(path)).find((p) => projects.has(p)) ?? '.',
        )
        target.tools = unique([...target.tools, ...names])
      }
    }
    for (const item of projects.values()) {
      for (const ecosystem of item.ecosystems) {
        for (const root of lineage(item.root)) {
          const matches = markers.get(JSON.stringify([root, ecosystem]))
          if (matches) {
            item.managers = unique([...item.managers, ...matches])
            break
          }
        }
      }
    }
    return projects
  }
  /**
   * Associate the revision with projects from its current and first-parent inventories.
   * @param input - Commit to enrich.
   * @param message - Original commit message containing optional trailers.
   * @param selected - Revisions eligible to supply a missing first-parent inventory.
   * @returns A new commit and a lazy, detached project inventory.
   * @throws If reading a Git tree or manifest batch fails.
   */
  const enrich = (
    input: Readonly<Commit>,
    message: string,
    selected?: ReadonlySet<string>,
  ) => {
    const commit = { ...input, files: input.files.map((file) => ({ ...file })) }
    const [parent] = commit.parents
    const prior = parent
      ? (cache.get(parent) ??
        (selected?.has(parent) ? inspect(parent) : undefined))
      : undefined
    const current =
      prior && !commit.files.some((file) => marker(file.path))
        ? prior
        : inspect(commit.id)
    cache.set(commit.id, current)
    if (cache.size > 64) cache.delete(String(cache.keys().next().value))
    const touched = new Set<Project>()
    const changedTools: string[] = []
    const tagSet = new Set(commit.tags)
    for (const file of commit.files) {
      const root =
        lineage(folder(file.path)).find(
          (path) => current.has(path) || prior?.has(path),
        ) ?? '.'
      file.project = root
      file.language = languages(file.path)[0]
      const item = current.get(root) ?? prior?.get(root)
      if (item) touched.add(item)
      changedTools.push(...tools(file.path))
      if (manifests(file.path).length) tagSet.add('Manifest')
      if (marker(file.path)) tagSet.add('Configuration')
    }
    if (new Set(commit.files.map((file) => file.project)).size > 1)
      tagSet.add('Cross-project')
    commit.tags = [...tagSet]
    commit.managers = unique([...touched].flatMap((p) => p.managers))
    commit.tools = unique(changedTools)
    const changedPaths = new Set(commit.files.map((f) => f.path))
    commit.libraries = unique(
      [...touched]
        .filter((p) => p.manifests.some((path) => changedPaths.has(path)))
        .flatMap((p) => p.libraries),
    )
    const footer =
      message
        .trim()
        .split(/\r?\n\s*\r?\n/)
        .slice(1)
        .at(-1) ?? ''
    commit.coauthored = /^co-authored-by:\s*\S/im.test(footer)
    commit.trailers = footer
      .split(/\r?\n/)
      .filter((line) =>
        policy.trailerKeys.some((key) =>
          line.toLowerCase().startsWith(key.toLowerCase() + ':'),
        ),
      )
    return {
      commit,
      /**
       * Detach project data before exposing it to a report.
       * @returns Deep copy of the revision inventory.
       */
      projects: () => structuredClone([...current.values()]),
    }
  }
  /**
   * Restore the current project inventory when the selected HEAD is a checkpoint hit.
   * @param id - Previously analyzed revision still reachable from HEAD.
   * @returns A detached project list for report publication.
   * @throws If the repository cannot supply the requested tree or sources.
   */
  function restore(id: string) {
    const projects = cache.get(id) ?? inspect(id)
    cache.set(id, projects)
    if (cache.size > 64) cache.delete(String(cache.keys().next().value))
    return structuredClone([...projects.values()])
  }
  return Object.assign(enrich, { restore })
}
