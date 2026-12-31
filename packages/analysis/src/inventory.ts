/** @file Discover project roots and associate changes with historical tooling and language metadata. */

import type {
  ChangedFile,
  Commit,
  Discovery,
  Project,
} from '@commit-fit/domain'
import {
  discoveryRules,
  folder,
  inspectProjects,
  lineage,
  unique,
  type Context,
  type Projects,
  type Reader,
  type Rules,
} from './inventory-projects.js'

type State = {
  readonly context: Context
  readonly cache: Map<string, Projects>
}
type Views = { readonly current: Projects; readonly prior: Projects }

/**
 * Cache the inventory of a revision and evict the oldest entry past the limit.
 * @param state - Scan-local rules and cache.
 * @param id - Commit object ID.
 * @param projects - Inventory of that revision.
 * @returns The cached inventory.
 */
function remember(state: State, id: string, projects: Projects) {
  state.cache.set(id, projects)
  if (state.cache.size > 64)
    state.cache.delete(String(state.cache.keys().next().value))
  return projects
}

/**
 * Inspect a first parent only when the caller allows it to supply an inventory.
 * @param state - Scan-local rules and cache.
 * @param parent - First-parent revision.
 * @param selected - Revisions eligible to supply a missing inventory.
 * @returns The parent inventory, or undefined when the parent is not eligible.
 */
function eligible(
  state: State,
  parent: string,
  selected?: ReadonlySet<string>,
) {
  return selected?.has(parent)
    ? inspectProjects(state.context, parent)
    : undefined
}

/**
 * Resolve the first-parent inventory from the cache or an eligible inspection.
 * @param state - Scan-local rules and cache.
 * @param parent - First-parent revision, absent for a root.
 * @param selected - Revisions eligible to supply a missing inventory.
 * @returns The parent inventory when one is available.
 * @throws If reading a Git tree or manifest batch fails.
 */
function priorProjects(
  state: State,
  parent: string | undefined,
  selected?: ReadonlySet<string>,
) {
  if (!parent) return undefined
  return state.cache.get(parent) ?? eligible(state, parent, selected)
}

/**
 * Reuse the parent inventory unless the change touches a marker file.
 * @param state - Scan-local rules and cache.
 * @param commit - Revision being enriched.
 * @param prior - First-parent inventory when available.
 * @returns The inventory at the revision.
 * @throws If reading a Git tree or manifest batch fails.
 */
function currentProjects(
  state: State,
  commit: Commit,
  prior: Projects | undefined,
) {
  const { marker } = state.context.rules
  return prior && !commit.files.some((file) => marker(file.path))
    ? prior
    : inspectProjects(state.context, commit.id)
}

/**
 * Find the nearest project root known before or after the change.
 * @param views - Current and first-parent inventories.
 * @param path - Changed file path.
 * @returns The owning project root, or the repository root.
 */
function rootOf(views: Views, path: string) {
  const root = lineage(folder(path)).find(
    (candidate) => views.current.has(candidate) || views.prior.has(candidate),
  )
  return root ?? '.'
}

/**
 * Label one changed file with its project and language.
 * @param views - Current and first-parent inventories.
 * @param rules - Compiled discovery classifiers.
 * @param file - Detached changed file, labelled in place.
 * @returns The owning project when either inventory knows it.
 */
function assignProject(views: Views, rules: Rules, file: ChangedFile) {
  const root = rootOf(views, file.path)
  file.project = root
  file.language = rules.languages(file.path)[0]
  return views.current.get(root) ?? views.prior.get(root)
}

/**
 * Label every changed file with its project and language.
 * @param views - Current and first-parent inventories.
 * @param rules - Compiled discovery classifiers.
 * @param commit - Revision whose detached files are labelled in place.
 * @returns Distinct projects owning the changed files.
 */
function assignProjects(views: Views, rules: Rules, commit: Commit) {
  const touched = new Set<Project>()
  for (const file of commit.files) {
    const item = assignProject(views, rules, file)
    if (item) touched.add(item)
  }
  return [...touched]
}

/**
 * Name the configuration tags implied by one changed path.
 * @param rules - Compiled discovery classifiers.
 * @param path - Changed file path.
 * @returns Manifest and configuration tags in that order.
 */
function fileTags(rules: Rules, path: string) {
  const manifest: string[] = rules.manifests(path).length ? ['Manifest'] : []
  const configuration: string[] = rules.marker(path) ? ['Configuration'] : []
  return [...manifest, ...configuration]
}

/**
 * Extend the commit tags with configuration and cross-project markers.
 * @param rules - Compiled discovery classifiers.
 * @param commit - Revision whose files already carry their project.
 * @returns Distinct tags in first-seen order.
 */
function tagsFor(rules: Rules, commit: Commit) {
  const tags = new Set(commit.tags)
  const added = commit.files.flatMap((file) => fileTags(rules, file.path))
  for (const tag of added) tags.add(tag)
  if (new Set(commit.files.map((file) => file.project)).size > 1)
    tags.add('Cross-project')
  return [...tags]
}

/**
 * List the libraries of touched projects whose manifest changed.
 * @param touched - Projects owning the changed files.
 * @param commit - Revision being enriched.
 * @returns Sorted distinct library names.
 */
function changedLibraries(touched: readonly Project[], commit: Commit) {
  const changedPaths = new Set(commit.files.map((f) => f.path))
  return unique(
    touched
      .filter((p) => p.manifests.some((path) => changedPaths.has(path)))
      .flatMap((p) => p.libraries),
  )
}

/**
 * Take the last paragraph after the subject as the trailer block.
 * @param message - Original commit message.
 * @returns Trailer text, or an empty string for a message without a body.
 */
function footerOf(message: string) {
  const paragraphs = message.trim().split(/\r?\n\s*\r?\n/)
  return paragraphs.slice(1).at(-1) ?? ''
}

/**
 * Record co-authorship and the configured trailers of a message.
 * @param commit - Revision being enriched.
 * @param message - Original commit message containing optional trailers.
 * @param keys - Trailer keys to retain.
 */
function assignTrailers(commit: Commit, message: string, keys: string[]) {
  const footer = footerOf(message)
  commit.coauthored = /^co-authored-by:\s*\S/im.test(footer)
  commit.trailers = footer
    .split(/\r?\n/)
    .filter((line) =>
      keys.some((key) =>
        line.toLowerCase().startsWith(key.toLowerCase() + ':'),
      ),
    )
}

/**
 * Copy a commit and associate it with its current and first-parent inventories.
 * @param state - Scan-local rules and cache.
 * @param input - Commit to enrich.
 * @param message - Original commit message containing optional trailers.
 * @param selected - Revisions eligible to supply a missing first-parent inventory.
 * @returns A new commit and a lazy, detached project inventory.
 * @throws If reading a Git tree or manifest batch fails.
 */
function enrichCommit(
  state: State,
  input: Readonly<Commit>,
  message: string,
  selected?: ReadonlySet<string>,
) {
  const { rules, policy } = state.context
  const commit = { ...input, files: input.files.map((file) => ({ ...file })) }
  const prior = priorProjects(state, commit.parents[0], selected)
  const current = remember(
    state,
    commit.id,
    currentProjects(state, commit, prior),
  )
  const touched = assignProjects(
    { current, prior: prior ?? current },
    rules,
    commit,
  )
  commit.tags = tagsFor(rules, commit)
  commit.managers = unique(touched.flatMap((p) => p.managers))
  commit.tools = unique(commit.files.flatMap((file) => rules.tools(file.path)))
  commit.libraries = changedLibraries(touched, commit)
  assignTrailers(commit, message, policy.trailerKeys)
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
 * Prepare a scan-local cache for commit enrichment and project snapshots.
 * @param reader - Read-only Git tree and source adapter.
 * @param policy - Discovery rules and read limits.
 * @returns An enrichment function returning a new commit and a detached project snapshot accessor.
 * @throws If the batch size is invalid.
 */
export function inventory(reader: Reader, policy: Discovery) {
  if (!Number.isSafeInteger(policy.batchFiles) || policy.batchFiles < 1)
    throw new RangeError('Expected a positive inventory batch size')
  const state: State = {
    context: { reader, policy, rules: discoveryRules(policy) },
    cache: new Map(),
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
  ) => enrichCommit(state, input, message, selected)
  /**
   * Restore the current project inventory when the selected HEAD is a checkpoint hit.
   * @param id - Previously analyzed revision still reachable from HEAD.
   * @returns A detached project list for report publication.
   * @throws If the repository cannot supply the requested tree or sources.
   */
  function restore(id: string) {
    const projects = remember(
      state,
      id,
      state.cache.get(id) ?? inspectProjects(state.context, id),
    )
    return structuredClone([...projects.values()])
  }
  return Object.assign(enrich, { restore })
}
