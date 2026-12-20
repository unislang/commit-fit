/** @file Resolve static module references inside one committed tree without loading project code. */
import { posix } from 'node:path'
import * as ast from '@babel/types'
import { z } from 'zod'
import type { Settings } from '@commit-fit/domain'
import { parseModule } from './complexity.js'
import { matchRules } from './analyze-commit.js'

type Policy = Settings['analysis']
type Syntax = Policy['complexity']['languages'][number]['syntax']
type Blob = { path: string; bytes: number }
type Reader = (paths: string[]) => ReadonlyMap<string, { after: string }>
const manifest = z.object({
  name: z.string().optional(),
  module: z.string().optional(),
  main: z.string().optional(),
  exports: z.unknown().optional(),
})
const entry = z.union([
  z.string(),
  z.object({ import: z.string() }).transform((e) => e.import),
])
const rootExport = z.union([
  entry,
  z.object({ '.': entry }).transform((e) => e['.']),
])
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
 * Identify literal runtime dependencies, omitting explicitly type-only edges.
 * @param body - Module source from Git.
 * @param syntax - Configured compiler dialect.
 * @returns Unique imports and count of computed requests.
 * @throws For unsupported syntax or excessive nesting.
 */
function references(body: string, syntax: Syntax) {
  const imports = new Set<string>()
  let computed = 0
  ast.traverseFast(parseModule(body, syntax), (node) => {
    if (ast.isImportDeclaration(node)) {
      if (
        node.importKind !== 'type' &&
        (!node.specifiers.length ||
          node.specifiers.some(
            (s) => !ast.isImportSpecifier(s) || s.importKind !== 'type',
          ))
      )
        imports.add(node.source.value)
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
        imports.add(node.source.value)
    } else if (
      ast.isCallExpression(node) &&
      (ast.isImport(node.callee) ||
        ast.isIdentifier(node.callee, { name: 'require' }))
    ) {
      const target = node.arguments[0]
      if (ast.isStringLiteral(target)) imports.add(target.value)
      else computed++
    }
  })
  return { imports, computed }
}

/**
 * Match a repository path to a tracked module, allowing TypeScript emit extensions.
 * @param path - Normalized candidate path.
 * @param sources - Selected source paths and dialects.
 * @returns Matching path or undefined if no supported target exists.
 */
function locate(path: string, sources: ReadonlyMap<string, Syntax>) {
  if (sources.has(path)) return path
  const base = path.replace(/\.([mc]?)jsx?$/, '.$1ts')
  if (sources.has(base)) return base
  if (sources.has(base + 'x')) return base + 'x'
  return [path, posix.join(path, 'index')]
    .flatMap((p) => extensions.map((ext) => p + ext))
    .find((p) => sources.has(p))
}

/**
 * Index workspace names without guessing between duplicate declarations.
 * @param packages - Parsed manifests by Git path.
 * @param sources - Available modules.
 * @returns Import targets and any convention-based entry points.
 */
function workspace(
  packages: Map<string, z.infer<typeof manifest>>,
  sources: ReadonlyMap<string, Syntax>,
) {
  const targets = new Map<string, string | undefined>()
  const inferred: string[] = []
  for (const [path, pkg] of packages) {
    if (!pkg.name) continue
    const root = posix.dirname(path)
    const declared =
      rootExport.safeParse(pkg.exports).data ?? pkg.module ?? pkg.main
    const exact = declared && locate(posix.join(root, declared), sources)
    const target =
      exact ||
      locate(posix.join(root, 'src/index'), sources) ||
      locate(posix.join(root, 'index'), sources)
    if (!exact && target) inferred.push(target)
    targets.set(pkg.name, targets.has(pkg.name) ? undefined : target)
  }
  return { targets, inferred }
}

/**
 * Select supported modules and package manifests before requesting any blob.
 * @param tree - Regular paths with Git blob sizes.
 * @param policy - Source dialects and resource limits.
 * @returns Candidate paths and files excluded by policy.
 */
function selectSources(tree: readonly Blob[], policy: Policy) {
  const { maxBytes, exclude, languages } = policy.complexity
  const matches = matchRules()
  const modules = new Map<string, Syntax>()
  const skipped: string[] = []
  const files: string[] = []
  for (const { path, bytes } of tree) {
    const rule = languages.find((l) => matches(path, [l.match]))
    if (!rule && posix.basename(path) !== 'package.json') continue
    if (bytes > maxBytes || /[\r\n]/.test(path) || matches(path, exclude)) {
      skipped.push(path)
      continue
    }
    if (rule) modules.set(path, rule.syntax)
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
function parseBlob(body: string | undefined, syntax: Syntax | undefined) {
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
  policy: Policy,
) {
  const { files } = selection
  const { batchFiles } = policy.complexity
  const matches = matchRules()
  const tests = new Set<string>()
  const packages = new Map<string, z.infer<typeof manifest>>()
  const pending = new Map<string, Set<string>>()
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
 * Retain only edges with two parsed endpoints, recording unresolved local paths.
 * @param pending - Runtime requests from each importer.
 * @param targets - Local workspace and alias entry points.
 * @param modules - Candidate modules indexed by Git path.
 * @returns Adjacency lists in both directions and resolution failures.
 */
function connect(
  pending: ReadonlyMap<string, Set<string>>,
  targets: ReadonlyMap<string, string | undefined>,
  modules: ReadonlyMap<string, Syntax>,
) {
  const dependencies = new Map<string, Set<string>>()
  const consumers = new Map<string, Set<string>>()
  const unresolved: { path: string; specifier: string }[] = []
  for (const [path, refs] of pending) {
    const edges = new Set<string>()
    dependencies.set(path, edges)
    for (const specifier of refs) {
      if (!specifier.startsWith('.') && !targets.has(specifier)) continue
      const target = targets.has(specifier)
        ? targets.get(specifier)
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
  policy: Policy,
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
  for (const [name, path] of Object.entries(policy.importAliases))
    targets.set(name, locate(posix.normalize(path), modules))
  const { dependencies, consumers, unresolved } = connect(
    pending,
    targets,
    modules,
  )

  return {
    dependencies,
    consumers,
    tests,
    diagnostics: {
      parsed: pending.size,
      skipped,
      unresolved,
      computed,
      inferred,
    },
  }
}
