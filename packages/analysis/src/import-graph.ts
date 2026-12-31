/** @file Resolve static module references inside one committed tree without loading project code. */
import { posix } from 'node:path'
import { z } from 'zod'
import {
  isScriptSyntax,
  type AnalysisSettings,
  type ScriptSyntax,
} from '@commit-fit/domain'
import { matchRules } from './analyze-commit.js'
import {
  references,
  RequestKind,
  type References,
  type Requests,
} from './import-graph-references.js'
import {
  addAliases,
  locate,
  manifest,
  workspace,
  type Manifest,
  type Targets,
} from './import-graph-targets.js'

type Blob = { path: string; bytes: number }
type Reader = (paths: string[]) => ReadonlyMap<string, { after: string }>
type Matches = ReturnType<typeof matchRules>
type Candidate = Blob & { syntax: ScriptSyntax | undefined }
type Request = { kind: RequestKind; specifier: string }
type Importer = { readonly path: string; readonly edges: Set<string> }
type Resolver = {
  readonly pending: ReadonlyMap<string, Requests>
  readonly targets: ReadonlyMap<string, Targets | undefined>
  readonly modules: ReadonlyMap<string, ScriptSyntax>
}
type Graph = {
  readonly dependencies: Map<string, Set<string>>
  readonly consumers: Map<string, Set<string>>
  readonly unresolved: { path: string; specifier: string }[]
}
type Collector = {
  readonly tests: Set<string>
  readonly packages: Map<string, Manifest>
  readonly pending: Map<string, Requests>
  readonly skipped: string[]
  readonly isTest: (path: string) => boolean
  computed: number
}

/**
 * Find the Babel dialect configured for a path.
 * @param path - Repository path.
 * @param policy - Source dialects.
 * @param matches - Compiled path matcher.
 * @returns The dialect, or undefined for other languages and unmatched paths.
 */
function syntaxOf(path: string, policy: AnalysisSettings, matches: Matches) {
  const rule = policy.complexity.languages.find((l) => matches(path, [l.match]))
  return rule && isScriptSyntax(rule.syntax) ? rule.syntax : undefined
}

/**
 * Apply the size, path and exclusion limits to a candidate.
 * @param blob - Candidate path and blob size.
 * @param policy - Resource limits and excluded globs.
 * @param matches - Compiled path matcher.
 * @returns Whether policy keeps the file out of the graph.
 */
function excluded(blob: Blob, policy: AnalysisSettings, matches: Matches) {
  const { maxBytes, exclude } = policy.complexity
  return (
    blob.bytes > maxBytes ||
    /[\r\n]/.test(blob.path) ||
    matches(blob.path, exclude)
  )
}

/**
 * Index the dialect of every kept module, leaving manifests out.
 * @param kept - Candidates that passed policy.
 * @returns Dialects keyed by module path.
 */
function dialects(kept: readonly Candidate[]) {
  const modules = new Map<string, ScriptSyntax>()
  for (const { path, syntax } of kept) if (syntax) modules.set(path, syntax)
  return modules
}

/**
 * Select supported modules and package manifests before requesting any blob.
 * @param tree - Regular paths with Git blob sizes.
 * @param policy - Source dialects and resource limits.
 * @returns Candidate paths and files excluded by policy.
 */
function selectSources(tree: readonly Blob[], policy: AnalysisSettings) {
  const matches = matchRules()
  const candidates = tree
    .map((blob): Candidate => ({
      ...blob,
      syntax: syntaxOf(blob.path, policy, matches),
    }))
    .filter((c) => c.syntax || posix.basename(c.path) === 'package.json')
  const kept: Candidate[] = []
  const skipped: string[] = []
  for (const candidate of candidates)
    if (excluded(candidate, policy, matches)) skipped.push(candidate.path)
    else kept.push(candidate)
  return { modules: dialects(kept), files: kept.map((c) => c.path), skipped }
}

/**
 * Tell invalid repository content from an internal failure.
 * @param error - Value thrown while decoding a blob.
 * @returns Whether the blob should be skipped instead of failing the scan.
 */
function invalidInput(error: unknown) {
  return (
    error instanceof SyntaxError ||
    error instanceof RangeError ||
    error instanceof z.ZodError
  )
}

/**
 * Decode a module's references or a manifest's entry fields.
 * @param body - Git blob contents.
 * @param syntax - Source dialect, absent for manifests.
 * @returns Parsed references, or the manifest under `pkg`.
 * @throws For invalid source, JSON or manifest fields.
 */
function decode(body: string, syntax: ScriptSyntax | undefined) {
  if (syntax) return references(body, syntax)
  return { pkg: manifest.parse(JSON.parse(body.replace(/^\uFEFF/, ''))) }
}

/**
 * Decode an available blob, treating invalid repository content as absent.
 * @param body - Git blob contents.
 * @param syntax - Source dialect, absent for manifests.
 * @returns Parsed declarations or undefined for invalid input.
 * @throws For unexpected internal parser failures.
 */
function decodeBlob(body: string, syntax: ScriptSyntax | undefined) {
  try {
    return decode(body, syntax)
  } catch (error) {
    if (invalidInput(error)) return undefined
    throw error
  }
}

/**
 * Decode a single manifest or module without evaluating untrusted code.
 * @param body - Available Git blob contents.
 * @param syntax - Source dialect, absent for manifests.
 * @returns Parsed declarations or undefined for unavailable or invalid input.
 * @throws For unexpected internal parser failures.
 */
function parseBlob(body: string | undefined, syntax: ScriptSyntax | undefined) {
  return body === undefined ? undefined : decodeBlob(body, syntax)
}

/**
 * Keep the requests of a parsed module and note whether it is a test.
 * @param collector - Parse results gathered so far.
 * @param path - Module path.
 * @param info - Literal requests and computed request count.
 */
function recordModule(collector: Collector, path: string, info: References) {
  collector.computed += info.computed
  collector.pending.set(path, info.imports)
  if (collector.isTest(path)) collector.tests.add(path)
}

/**
 * File one decoded blob as skipped, a manifest or a module.
 * @param collector - Parse results gathered so far.
 * @param path - Blob path.
 * @param info - Decoded blob, or undefined when unavailable or invalid.
 */
function recordBlob(
  collector: Collector,
  path: string,
  info: ReturnType<typeof parseBlob>,
) {
  if (!info) collector.skipped.push(path)
  else if ('pkg' in info) collector.packages.set(path, info.pkg)
  else recordModule(collector, path, info)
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
  const { files, modules } = selection
  const { batchFiles } = policy.complexity
  const matches = matchRules()
  const collector: Collector = {
    tests: new Set(),
    packages: new Map(),
    pending: new Map(),
    skipped: selection.skipped,
    /**
     * Apply the configured test conventions to a module path.
     * @param path - Module path.
     * @returns Whether the module is a test.
     */
    isTest: (path) => matches(path, policy.tests),
    computed: 0,
  }
  for (let i = 0; i < files.length; i += batchFiles) {
    const batch = files.slice(i, i + batchFiles)
    const bodies = new Map(Array.from(read(batch), ([p, b]) => [p, b.after]))
    for (const path of batch)
      recordBlob(
        collector,
        path,
        parseBlob(bodies.get(path), modules.get(path)),
      )
  }
  const { tests, packages, pending, computed } = collector
  return { tests, packages, pending, computed }
}

/**
 * Iterate both dependency kinds without allocating an expanded request list.
 * @param refs - Literal imports of a module, grouped by loading mechanism.
 * @returns One specifier and loading kind per distinct request.
 */
function* requests(refs: Requests): Generator<Request> {
  for (const kind of Object.values(RequestKind))
    for (const specifier of refs[kind]) yield { kind, specifier }
}

/**
 * Resolve a relative or workspace request to a tracked path.
 * @param resolver - Parsed modules and local entry points.
 * @param path - Importing module.
 * @param request - Specifier and loading mechanism.
 * @returns The target path, or undefined when nothing tracked matches.
 */
function resolveRequest(resolver: Resolver, path: string, request: Request) {
  const { kind, specifier } = request
  if (resolver.targets.has(specifier))
    return resolver.targets.get(specifier)?.[kind]
  return locate(posix.join(posix.dirname(path), specifier), resolver.modules)
}

/**
 * Find or start the importer set of one module.
 * @param consumers - Importers by module, extended in place.
 * @param target - Imported module.
 * @returns The mutable importer set.
 */
function importersOf(consumers: Map<string, Set<string>>, target: string) {
  const reverse = consumers.get(target) ?? new Set<string>()
  consumers.set(target, reverse)
  return reverse
}

/**
 * Add one local request as an edge, or record it as unresolved.
 * @param graph - Adjacency lists and failures, extended in place.
 * @param resolver - Parsed modules and local entry points.
 * @param importer - Importing module and its outgoing edges.
 * @param request - Specifier and loading mechanism.
 */
function connectRequest(
  graph: Graph,
  resolver: Resolver,
  importer: Importer,
  request: Request,
) {
  const { path, edges } = importer
  const target = resolveRequest(resolver, path, request)
  if (target === undefined || !resolver.pending.has(target)) {
    graph.unresolved.push({ path, specifier: request.specifier })
    return
  }
  edges.add(target)
  importersOf(graph.consumers, target).add(path)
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
  const graph: Graph = {
    dependencies: new Map(),
    consumers: new Map(),
    unresolved: [],
  }
  const resolver = { pending, targets, modules }
  for (const [path, refs] of pending) {
    const importer = { path, edges: new Set<string>() }
    graph.dependencies.set(path, importer.edges)
    const local = [...requests(refs)].filter(
      (r) => r.specifier.startsWith('.') || targets.has(r.specifier),
    )
    for (const request of local)
      connectRequest(graph, resolver, importer, request)
  }
  return graph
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
