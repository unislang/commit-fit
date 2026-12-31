/** @file Classify changed paths into roles, areas and tags, and find the scope a patch shares. */

import type {
  AnalysisSettings,
  ChangedFile,
  PatchFile,
} from '@commit-fit/domain'

/**
 * Test a Git path against any of the supplied globs.
 * @param path - Repository path.
 * @param patterns - Candidate globs.
 * @returns Whether any pattern applies.
 */
export type Matches = (path: string, patterns: string[]) => boolean

/** Scope, configured component feature and folder feature shared by a patch. */
export type SharedScope = {
  scope: string
  configured?: string | undefined
  feature?: string | undefined
}

type Labels<T extends string> = readonly (readonly [T, string[]])[]

const roleTags = new Map<string | undefined, string>([
  ['test', 'Tests'],
  ['docs', 'Documentation'],
  ['source', 'Code'],
])

/**
 * Select the first label whose globs match a path.
 * @param path - Repository path.
 * @param matches - Compiled path matcher.
 * @param labels - Labels with their globs in precedence order.
 * @param fallback - Label for a path that matches none.
 * @returns The first matching label or the fallback.
 */
function firstLabel<T extends string>(
  path: string,
  matches: Matches,
  labels: Labels<T>,
  fallback: T,
): T {
  const found = labels.find(([, patterns]) => matches(path, patterns))
  return found?.[0] ?? fallback
}

/**
 * Find the configured component that owns a path.
 * @param path - Repository path.
 * @param matches - Compiled path matcher.
 * @param policy - Component conventions.
 * @returns The first matching component, if any.
 */
function componentOf(path: string, matches: Matches, policy: AnalysisSettings) {
  return policy.components.find((rule) => matches(path, [rule.match]))
}

/**
 * Name the reporting area of a path, preferring a configured component.
 * @param path - Repository path.
 * @param matches - Compiled path matcher.
 * @param policy - Component and path conventions.
 * @returns The component area or the first matching built-in area.
 */
function areaOf(path: string, matches: Matches, policy: AnalysisSettings) {
  const areas = [
    ['Tooling', policy.tooling],
    ['Tests', policy.tests],
    ['Docs', policy.docs],
  ] as const
  return (
    componentOf(path, matches, policy)?.area ??
    firstLabel<string>(path, matches, areas, 'Product')
  )
}

/**
 * Apply the configured role and component precedence to one path.
 * @param f - File statistics.
 * @param matches - Compiled path matcher.
 * @param policy - Path and tagging conventions.
 * @returns File with its classified role and area.
 */
function classifyPath(
  f: PatchFile,
  matches: Matches,
  policy: AnalysisSettings,
): ChangedFile {
  const directories = f.path.split('/').slice(0, -1)
  const roles = [
    ['test', policy.tests],
    ['docs', policy.docs],
    ['source', policy.code],
  ] as const
  return {
    ...f,
    role: firstLabel(f.path, matches, roles, 'other'),
    ranges: [],
    folder: directories.slice(0, policy.folderDepth).join('/') || '(root)',
    area: areaOf(f.path, matches, policy),
  }
}

/**
 * Collect the configured tags whose globs match any changed path.
 * @param paths - All affected paths.
 * @param matches - Compiled path matcher.
 * @param policy - Tagging conventions.
 * @returns Matching tag labels in configuration order.
 */
function ruleTags(paths: string[], matches: Matches, policy: AnalysisSettings) {
  return Object.entries(policy.tagRules)
    .filter(([, patterns]) => paths.some((path) => matches(path, patterns)))
    .map(([label]) => label)
}

/**
 * Derive the role and tooling tags of one classified file.
 * @param file - Classified file.
 * @param matches - Compiled path matcher.
 * @param policy - Tooling conventions.
 * @returns The role tag, when the role has one, then the tooling tag.
 */
function fileTags(
  file: ChangedFile,
  matches: Matches,
  policy: AnalysisSettings,
) {
  const role = roleTags.get(file.role)
  return [
    ...(role ? [role] : []),
    ...(matches(file.path, policy.tooling) ? ['Tooling'] : []),
  ]
}

/**
 * Classify every changed path using the configured patterns and derive commit tags.
 * @param raw - File records in Git order.
 * @param matches - Compiled path matcher.
 * @param policy - Path and tagging conventions.
 * @returns Classified files, their paths and distinct tags.
 */
export function classifyFiles(
  raw: PatchFile[],
  matches: Matches,
  policy: AnalysisSettings,
) {
  const files = raw.map((f) => classifyPath(f, matches, policy))
  const paths = files.map((f) => f.path)
  const tags = new Set([
    ...ruleTags(paths, matches, policy),
    ...files.flatMap((file) => fileTags(file, matches, policy)),
  ])
  return { files, paths, tags: [...tags] }
}

/**
 * Read the only member of a set.
 * @param items - Distinct values.
 * @returns The member when the set holds exactly one.
 */
function sole<T>(items: Set<T>) {
  return items.size === 1 ? [...items][0] : undefined
}

/**
 * Count the leading folders that group a nested path.
 * @param parts - Path segments.
 * @param featureRoots - Folders whose children are separate features.
 * @returns Two under a feature root with a subfolder, otherwise one.
 */
function rootDepth(parts: string[], featureRoots: string[]) {
  return parts.length > 2 && featureRoots.some((r) => r === parts[0]) ? 2 : 1
}

/**
 * Name the top-level folder of a path, or two levels under a feature root.
 * @param path - Repository path.
 * @param featureRoots - Folders whose children are separate features.
 * @returns The grouping folder, or `repo` for a file at the root.
 */
function pathRoot(path: string, featureRoots: string[]) {
  const parts = path.split('/')
  if (parts.length < 2) return 'repo'
  return parts.slice(0, rootDepth(parts, featureRoots)).join('/')
}

/**
 * Use a configured component only when it owns the entire patch.
 * @param paths - All affected paths.
 * @param matches - Compiled path matcher.
 * @param policy - Component conventions.
 * @returns The component's scope and feature, if every path shares it.
 */
function componentScope(
  paths: string[],
  matches: Matches,
  policy: AnalysisSettings,
): SharedScope | undefined {
  const component = sole(
    new Set(paths.map((path) => componentOf(path, matches, policy))),
  )
  return component && { scope: component.scope, configured: component.feature }
}

/**
 * Use a folder only when the entire patch belongs to it.
 * @param paths - All affected paths.
 * @param policy - Feature root conventions.
 * @returns The shared folder as scope and feature, or the repository scope.
 */
function rootScope(paths: string[], policy: AnalysisSettings): SharedScope {
  const root = sole(
    new Set(paths.map((path) => pathRoot(path, policy.featureRoots))),
  )
  if (!root) return { scope: 'repo' }
  const [scope, feature] = root.split('/')
  return { scope: scope ?? 'repo', feature }
}

/**
 * Use a component or feature only when the entire patch belongs to it.
 * @param paths - All affected paths.
 * @param matches - Compiled path matcher.
 * @param policy - Component and feature conventions.
 * @returns A scope and optional feature shared by the changed paths.
 */
export function commonScope(
  paths: string[],
  matches: Matches,
  policy: AnalysisSettings,
): SharedScope {
  return componentScope(paths, matches, policy) ?? rootScope(paths, policy)
}
