/** @file Resolve workspace package names and aliases to tracked entry modules. */
import { posix } from 'node:path'
import { z } from 'zod'
import type { ScriptSyntax } from '@commit-fit/domain'
import { RequestKind } from './import-graph-references.js'

/** Package manifest fields that select an entry point. */
export const manifest = z.object({
  name: z.string().optional(),
  module: z.string().optional(),
  main: z.string().optional(),
  exports: z.unknown().optional(),
})
/** Parsed package manifest. */
export type Manifest = z.infer<typeof manifest>
/** Entry module of a package for each loading mechanism. */
export type Targets = Record<RequestKind, string | undefined>
type Sources = ReadonlyMap<string, ScriptSyntax>
type Conditions = z.infer<typeof conditions>
type Package = {
  readonly pkg: Manifest
  readonly root: string
  readonly sources: Sources
  readonly inferred: Set<string>
}

const conditions = z.record(z.string(), z.unknown())
const extensions = [
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mts',
  '.cts',
  '.mjs',
  '.cjs',
]

/**
 * Pick the package root or the first condition compatible with a request.
 * @param object - Export map or condition object.
 * @param kind - Module loading mechanism at the call site.
 * @returns The key to follow, or undefined when no condition applies.
 */
function conditionKey(object: Conditions, kind: RequestKind) {
  return Object.hasOwn(object, '.')
    ? '.'
    : Object.keys(object).find(
        (k) => Object.is(k, kind) || k === 'default' || k === 'node',
      )
}

/**
 * Follow one level of an export map.
 * @param value - Export map, condition object or unsupported value.
 * @param kind - Module loading mechanism at the call site.
 * @returns The selected nested value, or undefined for unsupported exports.
 */
function selectCondition(value: unknown, kind: RequestKind) {
  const object = conditions.safeParse(value).data
  if (!object) return undefined
  const key = conditionKey(object, kind)
  return key === undefined ? undefined : object[key]
}

/**
 * Resolve an explicit package root without substituting an incompatible condition.
 * @param value - Package export string or ordered condition object.
 * @param kind - Module loading mechanism at the call site.
 * @returns The first compatible root, or undefined for unsupported exports.
 */
function exportedPath(value: unknown, kind: RequestKind) {
  let selected = value
  while (typeof selected !== 'string') {
    if (selected === undefined) return undefined
    selected = selectCondition(selected, kind)
  }
  return selected
}

/**
 * Match a repository path to a tracked module, allowing TypeScript emit extensions.
 * @param path - Normalized candidate path.
 * @param sources - Selected source paths and dialects.
 * @returns Matching path or undefined if no supported target exists.
 */
export function locate(path: string, sources: Sources) {
  const base = path.replace(/\.([mc]?)jsx?$/, '.$1ts')
  const guesses = [path, posix.join(path, 'index')].flatMap((p) =>
    extensions.map((ext) => p + ext),
  )
  return [path, base, base + 'x', ...guesses].find((p) => sources.has(p))
}

/**
 * Read the entry of a manifest without an export map.
 * @param pkg - Workspace package metadata.
 * @param kind - Syntax used by the importer.
 * @returns The module or main field that applies to the request.
 */
function legacyEntry(pkg: Manifest, kind: RequestKind) {
  return kind === RequestKind.Import ? (pkg.module ?? pkg.main) : pkg.main
}

/**
 * Read the entry a manifest declares for one loading mechanism.
 * @param pkg - Workspace package metadata.
 * @param kind - Syntax used by the importer.
 * @returns The declared path, or undefined when none applies.
 */
function declaredEntry(pkg: Manifest, kind: RequestKind) {
  if (pkg.exports !== undefined) return exportedPath(pkg.exports, kind)
  return legacyEntry(pkg, kind)
}

/**
 * Infer the source index of an unbuilt workspace and record the guess.
 * @param place - Package metadata, root, sources and the inferred collector.
 * @returns The conventional entry when it is tracked.
 */
function conventionalEntry(place: Package) {
  const target =
    locate(posix.join(place.root, 'src/index'), place.sources) ??
    locate(posix.join(place.root, 'index'), place.sources)
  if (target) place.inferred.add(target)
  return target
}

/**
 * Fall back to the conventional entry only when the manifest has no export map.
 * @param place - Package metadata, root, sources and the inferred collector.
 * @returns The conventional entry, or undefined for an unsupported export condition.
 */
function undeclaredEntry(place: Package) {
  return place.pkg.exports === undefined ? conventionalEntry(place) : undefined
}

/**
 * Match one loading mechanism to its supported entry point.
 * @param place - Package metadata, root, sources and the inferred collector.
 * @param kind - Syntax used by the importer.
 * @returns Matching tracked module when the condition is supported.
 */
function resolveEntry(place: Package, kind: RequestKind) {
  const declared = declaredEntry(place.pkg, kind)
  if (!declared) return undeclaredEntry(place)
  return (
    locate(posix.join(place.root, declared), place.sources) ??
    conventionalEntry(place)
  )
}

/**
 * Resolve the entry points of one package for both loading mechanisms.
 * @param place - Package metadata, root, sources and the inferred collector.
 * @returns Targets keyed by import and require requests.
 */
function packageTargets(place: Package): Targets {
  return {
    import: resolveEntry(place, RequestKind.Import),
    require: resolveEntry(place, RequestKind.Require),
  }
}

/**
 * Index workspace names without guessing between duplicate declarations.
 * @param packages - Parsed manifests by Git path.
 * @param sources - Available modules.
 * @returns Import targets and any convention-based entry points.
 */
export function workspace(packages: Map<string, Manifest>, sources: Sources) {
  const targets = new Map<string, Targets | undefined>()
  const inferred = new Set<string>()
  const named = Array.from(packages).flatMap(([path, pkg]) =>
    pkg.name ? [{ name: pkg.name, pkg, root: posix.dirname(path) }] : [],
  )
  for (const { name, pkg, root } of named) {
    const entries = packageTargets({ pkg, root, sources, inferred })
    targets.set(name, targets.has(name) ? undefined : entries)
  }
  return { targets, inferred: [...inferred] }
}

/**
 * Apply explicitly configured aliases consistently for both request mechanisms.
 * @param targets - Workspace entry points to override.
 * @param aliases - Configured path targets.
 * @param modules - Candidate modules.
 */
export function addAliases(
  targets: Map<string, Targets | undefined>,
  aliases: Readonly<Record<string, string>>,
  modules: Sources,
) {
  for (const [name, path] of Object.entries(aliases)) {
    const target = locate(posix.normalize(path), modules)
    targets.set(name, { import: target, require: target })
  }
}
