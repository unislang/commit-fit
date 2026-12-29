/** @file Resolve static module references inside one committed tree without loading project code. */
import { posix } from 'node:path'
import * as ast from '@babel/types'
import { z } from 'zod'
import {
  isScriptSyntax,
  type AnalysisSettings,
  type ScriptSyntax,
} from '@commit-fit/domain'
import { parseModule } from './complexity.js'
import { matchRules } from './analyze-commit.js'

type Blob = { path: string; bytes: number }
type Reader = (paths: string[]) => ReadonlyMap<string, { after: string }>
const manifest = z.object({
  name: z.string().optional(),
  module: z.string().optional(),
  main: z.string().optional(),
  exports: z.unknown().optional(),
})
enum RequestKind {
  Import = 'import',
  Require = 'require',
}
type Requests = Record<RequestKind, Set<string>>
type Targets = Record<RequestKind, string | undefined>
type Manifest = z.infer<typeof manifest>

const conditions = z.record(z.string(), z.unknown())
/**
 * Resolve an explicit package root without substituting an incompatible condition.
 * @param value - Package export string or ordered condition object.
 * @param kind - Module loading mechanism at the call site.
 * @returns The first compatible root, or undefined for unsupported exports.
 */
function exportedPath(value: unknown, kind: RequestKind) {
  let selected = value
  while (typeof selected !== 'string') {
    const object = conditions.safeParse(selected).data
    if (!object) return undefined
    const key = Object.hasOwn(object, '.')
      ? '.'
      : Object.keys(object).find(
          (k) => Object.is(k, kind) || k === 'default' || k === 'node',
        )
    if (!key) return undefined
    selected = object[key]
  }
  return selected
}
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
 * Find a static value import or re-export and skip type-only declarations.
 * @param node - Parsed node from a module.
 * @returns The requested module when this declaration creates a runtime edge.
 */
function staticDependency(node: ast.Node) {
  if (ast.isImportDeclaration(node)) {
    if (
      node.importKind !== 'type' &&
      (!node.specifiers.length ||
        node.specifiers.some(
          (s) => !ast.isImportSpecifier(s) || s.importKind !== 'type',
        ))
    )
      return node.source.value
  } else if (
    ast.isExportAllDeclaration(node) ||
    ast.isExportNamedDeclaration(node)
  ) {
    if (
      node.source &&
      node.exportKind !== 'type' &&
      (ast.isExportAllDeclaration(node) ||
        node.specifiers.some(
          (s) => !ast.isExportSpecifier(s) || s.exportKind !== 'type',
        ))
    )
      return node.source.value
  }
  return undefined
}

/**
 * Identify literal runtime dependencies, omitting explicitly type-only edges.
 * @param body - Module source from Git.
 * @param syntax - Configured compiler dialect.
 * @returns Unique imports and count of computed requests.
 * @throws For unsupported syntax or excessive nesting.
 */
function references(body: string, syntax: ScriptSyntax) {
  const imports: Requests = { import: new Set(), require: new Set() }
  let computed = 0
  ast.traverseFast(parseModule(body, syntax), (node) => {
    const dependency = staticDependency(node)
    if (dependency !== undefined) imports.import.add(dependency)
    if (!ast.isCallExpression(node)) return
    const dynamic = ast.isImport(node.callee)
    if (!dynamic && !ast.isIdentifier(node.callee, { name: 'require' })) return
    const target = node.arguments[0]
    if (!ast.isStringLiteral(target)) computed++
    else
      imports[dynamic ? RequestKind.Import : RequestKind.Require].add(
        target.value,
      )
  })
  return { imports, computed }
}

/**
 * Match a repository path to a tracked module, allowing TypeScript emit extensions.
 * @param path - Normalized candidate path.
 * @param sources - Selected source paths and dialects.
 * @returns Matching path or undefined if no supported target exists.
 */
function locate(path: string, sources: ReadonlyMap<string, ScriptSyntax>) {
  if (sources.has(path)) return path
  const base = path.replace(/\.([mc]?)jsx?$/, '.$1ts')
  if (sources.has(base)) return base
  if (sources.has(base + 'x')) return base + 'x'
  return [path, posix.join(path, 'index')]
    .flatMap((p) => extensions.map((ext) => p + ext))
    .find((p) => sources.has(p))
}

/**
 * Resolve manifest entries or infer the source index of an unbuilt workspace.
 * @param pkg - Workspace package metadata.
 * @param root - Directory that contains the manifest.
 * @param sources - Available source modules.
 * @param inferred - Collector for convention-based resolutions.
 * @returns Targets keyed by import and require requests.
 */
function packageTargets(
  pkg: Manifest,
  root: string,
  sources: ReadonlyMap<string, ScriptSyntax>,
  inferred: Set<string>,
): Targets {
  /**
   * Match one loading mechanism to its supported entry point.
   * @param kind - Syntax used by the importer.
   * @returns Matching tracked module when the condition is supported.
   */
  function resolve(kind: RequestKind) {
    const declared =
      pkg.exports !== undefined
        ? exportedPath(pkg.exports, kind)
        : kind === RequestKind.Import
          ? (pkg.module ?? pkg.main)
          : pkg.main
    if (pkg.exports !== undefined && !declared) return undefined
    const exact = declared && locate(posix.join(root, declared), sources)
    if (exact) return exact
    const target =
      locate(posix.join(root, 'src/index'), sources) ??
      locate(posix.join(root, 'index'), sources)
    if (target) inferred.add(target)
    return target
  }
  return {
    import: resolve(RequestKind.Import),
    require: resolve(RequestKind.Require),
  }
}

/**
 * Index workspace names without guessing between duplicate declarations.
 * @param packages - Parsed manifests by Git path.
 * @param sources - Available modules.
 * @returns Import targets and any convention-based entry points.
 */
function workspace(
  packages: Map<string, z.infer<typeof manifest>>,
  sources: ReadonlyMap<string, ScriptSyntax>,
) {
  const targets = new Map<string, Targets | undefined>()
  const inferred = new Set<string>()
  for (const [path, pkg] of packages) {
    if (!pkg.name) continue
    const root = posix.dirname(path)
    const entries = packageTargets(pkg, root, sources, inferred)
    targets.set(pkg.name, targets.has(pkg.name) ? undefined : entries)
  }
  return { targets, inferred: [...inferred] }
}

/**
 * Select supported modules and package manifests before requesting any blob.
 * @param tree - Regular paths with Git blob sizes.
 * @param policy - Source dialects and resource limits.
 * @returns Candidate paths and files excluded by policy.
 */
function selectSources(tree: readonly Blob[], policy: AnalysisSettings) {
  const { maxBytes, exclude, languages } = policy.complexity
  const matches = matchRules()
  const modules = new Map<string, ScriptSyntax>()
  const skipped: string[] = []
  const files: string[] = []
  for (const { path, bytes } of tree) {
    const rule = languages.find((l) => matches(path, [l.match]))
    const syntax = rule && isScriptSyntax(rule.syntax) ? rule.syntax : undefined
    if (!syntax && posix.basename(path) !== 'package.json') continue
    if (bytes > maxBytes || /[\r\n]/.test(path) || matches(path, exclude)) {
      skipped.push(path)
      continue
    }
    if (syntax) modules.set(path, syntax)
    files.push(path)
  }

  return { modules, files, skipped }
}

/**
 * Decode a single manifest or module without evaluating untrusted code.
 * @param body - Available Git blob contents.
 * @param syntax - Source dialect, absent for manifests.
 * @returns Parsed declarations or undefined for unavailable or invalid input.
 * @throws For unexpected internal parser failures.
 */
function parseBlob(body: string | undefined, syntax: ScriptSyntax | undefined) {
  if (body === undefined) return
  try {
    if (syntax) return references(body, syntax)
    return { pkg: manifest.parse(JSON.parse(body.replace(/^\uFEFF/, ''))) }
  } catch (error) {
    if (
      error instanceof SyntaxError ||
      error instanceof RangeError ||
      error instanceof z.ZodError
    )
      return
    throw error
  }
}

/**
 * Release each batch after extracting its references and manifest metadata.
 * @param selection - Supported paths with the exclusions to extend on parse failures.
 * @param read - Blob reader pinned to the selected commit.
 * @param policy - Test conventions and batch size.
 * @returns Raw references, test paths, manifests and computed requests.
 * @throws For unexpected parser or Git errors.
 */
function parseSources(
  selection: ReturnType<typeof selectSources>,
  read: Reader,
  policy: AnalysisSettings,
) {
  const { files } = selection
  const { batchFiles } = policy.complexity
  const matches = matchRules()
  const tests = new Set<string>()
  const packages = new Map<string, z.infer<typeof manifest>>()
  const pending = new Map<string, Requests>()
  let computed = 0
  for (let i = 0; i < files.length; i += batchFiles) {
    const batch = files.slice(i, i + batchFiles)
    const blobs = read(batch)
    for (const path of batch) {
      const info = parseBlob(
        blobs.get(path)?.after,
        selection.modules.get(path),
      )
      if (!info) selection.skipped.push(path)
      else if ('pkg' in info) packages.set(path, info.pkg)
      else {
        computed += info.computed
        pending.set(path, info.imports)
        if (matches(path, policy.tests)) tests.add(path)
      }
    }
  }
  return { tests, packages, pending, computed }
}

/**
 * Iterate both dependency kinds without allocating an expanded request list.
 * @param refs - Literal imports of a module, grouped by loading mechanism.
 * @returns One specifier and loading kind per distinct request.
 */
function* requests(refs: Requests) {
  for (const kind of Object.values(RequestKind))
    for (const specifier of refs[kind]) yield { kind, specifier }
}

/**
 * Retain only edges with two parsed endpoints, recording unresolved local paths.
 * @param pending - Runtime requests from each importer.
 * @param targets - Local workspace and alias entry points.
 * @param modules - Candidate modules indexed by Git path.
 * @returns Adjacency lists in both directions and resolution failures.
 */
function connect(
  pending: ReadonlyMap<string, Requests>,
  targets: ReadonlyMap<string, Targets | undefined>,
  modules: ReadonlyMap<string, ScriptSyntax>,
) {
  const dependencies = new Map<string, Set<string>>()
  const consumers = new Map<string, Set<string>>()
  const unresolved: { path: string; specifier: string }[] = []
  for (const [path, refs] of pending) {
    const edges = new Set<string>()
    dependencies.set(path, edges)
    for (const { kind, specifier } of requests(refs)) {
      if (!specifier.startsWith('.') && !targets.has(specifier)) continue
      const target = targets.has(specifier)
        ? targets.get(specifier)?.[kind]
        : locate(posix.join(posix.dirname(path), specifier), modules)
      if (!target || !pending.has(target)) {
        unresolved.push({ path, specifier })
        continue
      }
      edges.add(target)
      const reverse = consumers.get(target) ?? new Set<string>()
      reverse.add(path)
      consumers.set(target, reverse)
    }
  }
  return { dependencies, consumers, unresolved }
}

/**
 * Apply explicitly configured aliases consistently for both request mechanisms.
 * @param targets - Workspace entry points to override.
 * @param aliases - Configured path targets.
 * @param modules - Candidate modules.
 */
function addAliases(
  targets: Map<string, Targets | undefined>,
  aliases: Readonly<Record<string, string>>,
  modules: ReadonlyMap<string, ScriptSyntax>,
) {
  for (const [name, path] of Object.entries(aliases)) {
    const target = locate(posix.normalize(path), modules)
    targets.set(name, { import: target, require: target })
  }
}

/**
 * Build outgoing and reverse edges in bounded batches. Discard text after parsing.
 * @param tree - Regular files at the selected commit.
 * @param read - Git blob loader pinned to that commit.
 * @param policy - Path, size, language, alias and test conventions.
 * @returns Module graph and observable gaps in resolution.
 * @throws If Git cannot load a batch or the configured batch size is invalid.
 */
export function importGraph(
  tree: readonly Blob[],
  read: Reader,
  policy: AnalysisSettings,
) {
  const { batchFiles } = policy.complexity
  if (!Number.isSafeInteger(batchFiles) || batchFiles < 1)
    throw Error('Invalid graph batch size')
  const selection = selectSources(tree, policy)
  const { modules, skipped } = selection
  const { pending, tests, packages, computed } = parseSources(
    selection,
    read,
    policy,
  )
  const { targets, inferred } = workspace(packages, modules)
  addAliases(targets, policy.importAliases, modules)
  const graph = connect(pending, targets, modules)

  return {
    dependencies: graph.dependencies,
    consumers: graph.consumers,
    tests,
    diagnostics: {
      parsed: pending.size,
      skipped,
      unresolved: graph.unresolved,
      computed,
      inferred,
    },
  }
}
