/** @file Trace possible change impact from pinned Git objects and optional coverage evidence. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { type Command, Option } from 'commander'
import {
  changeImpact,
  importGraph,
  lineCoverage,
  patchReader,
} from '@commit-fit/analysis'
import type { AnalysisSettings } from '@commit-fit/domain'
import { repository } from '@commit-fit/git'
import { paths } from '../../options.js'
import { describeImpact, diagram } from '../../impact-view.js'
import { lines, row } from '../../presentation.js'
import { logger, LogLevel, type ILogger } from '../../logger.js'
import { output } from '../../output.js'

type Writer = Pick<typeof output, 'write' | 'json'>
type Options = {
  file?: string
  coverage?: string
  coverageCommit?: string
  coverageRoot?: string
  json?: boolean
  mermaid?: boolean
}

/**
 * Detect any coverage input, including provenance without an artifact.
 * @param opts - Coverage path, producing commit and optional checkout directory.
 * @returns Whether at least one coverage option was supplied.
 */
function wantsCoverage(opts: Options) {
  return [opts.coverage, opts.coverageCommit, opts.coverageRoot].some(Boolean)
}

/**
 * Accept a coverage artifact only with provenance for the selected commit.
 * @param opts - Coverage path and producing commit.
 * @param id - Selected full Git commit ID.
 * @returns Path of the coverage artifact.
 * @throws If the artifact is missing or was produced by another commit.
 */
function coverageFile(opts: Options, id: string) {
  if (!opts.coverage || opts.coverageCommit !== id)
    throw Error(
      'Pair --coverage with --coverage-commit matching the full selected commit ID',
    )
  return opts.coverage
}

/**
 * Require the caller to identify the checkout used for Istanbul instrumentation.
 * @param opts - Coverage path, producing commit and optional checkout directory.
 * @param id - Selected full Git commit ID.
 * @param repo - Local repository root.
 * @returns File counters or an empty map when no artifact was supplied.
 * @throws If provenance is missing, mismatched or the artifact cannot be parsed.
 */
function coverageFor(opts: Options, id: string, repo: string) {
  if (!wantsCoverage(opts)) return new Map<string, Map<number, number>>()
  const file = coverageFile(opts, id)
  return lineCoverage(
    JSON.parse(readFileSync(file, 'utf8')),
    resolve(opts.coverageRoot ?? repo),
  )
}

/**
 * Resolve the post-change import graph from pinned Git blobs.
 * @param git - Reader for the selected repository.
 * @param id - Full commit ID for every file lookup.
 * @param policy - Language, discovery and blob size limits.
 * @returns Dependency graph with parsing diagnostics.
 * @throws If the tree or source blobs cannot be read.
 */
function graphAt(git: Git, id: string, policy: AnalysisSettings) {
  return importGraph(
    git.tree(id),
    (batch) =>
      git.sources({ id, parents: [] }, batch, policy.complexity.maxBytes),
    policy,
  )
}

type Git = ReturnType<typeof repository>

/**
 * Pin the requested revision to a full commit ID.
 * @param git - Reader for the selected repository.
 * @param revision - User-selected revision, defaulting to HEAD.
 * @returns Full commit ID.
 * @throws If the revision cannot be resolved.
 */
function selectCommit(git: Git, revision: string | undefined) {
  return revision === undefined ? git.head : git.resolveCommit(revision)
}

/**
 * Read the changed files of a commit whose first parent is available.
 * @param git - Reader for the selected repository.
 * @param id - Full commit ID.
 * @returns Patch metadata for the commit.
 * @throws If the parent lies beyond a shallow boundary.
 */
function patchAt(git: Git, id: string) {
  const patch = git.inspect(id, false)
  if (patch.diffUnavailable) throw Error('Missing parent at shallow boundary')
  return patch
}

/**
 * Record the comparison base and the commit that produced the coverage.
 * @param parents - Parent IDs of the selected commit.
 * @param opts - Coverage inputs.
 * @returns Explicit nulls for a root commit or absent coverage.
 */
function provenance(parents: readonly string[], opts: Options) {
  return {
    base: parents[0] ?? null,
    coverageCommit: opts.coverageCommit ?? null,
  }
}

/**
 * Analyze one pinned revision and join only matching execution evidence.
 * @param cli - Command carrying the repository and configuration paths.
 * @param revision - User-selected revision, defaulting to HEAD.
 * @param opts - Scope and coverage inputs.
 * @returns The revision identity, impact graph and execution evidence.
 * @throws For missing history, invalid coverage, or a failed Git read.
 */
async function analyzeRevision(
  cli: Command,
  revision: string | undefined,
  opts: Options,
) {
  const { repo, settings } = paths(cli)
  const git = repository(repo, settings.git)
  const id = selectCommit(git, revision)
  const patch = patchAt(git, id)
  const counts = coverageFor(opts, id, repo)
  const reader = patchReader(patch.files, 0)
  if (opts.coverage) await git.streamDiff(patch, reader.accept)
  const graph = graphAt(git, id, settings.analysis)
  return {
    id,
    ...provenance(patch.parents, opts),
    ...changeImpact(graph, reader.result().files, counts, opts.file),
  }
}

type Analysis = Awaited<ReturnType<typeof analyzeRevision>>

/**
 * Describe the impact as text headed by the revision and its comparison scope.
 * @param result - Impact with revision metadata.
 * @returns Multi-line summary.
 */
function summary(result: Analysis) {
  const scope = result.base ? 'first-parent change' : 'root inventory'
  return lines([row(`Impact ${result.id}`, scope), describeImpact(result)])
}

/**
 * Deliver exactly one command result in the requested format.
 * @param result - Impact with revision metadata.
 * @param opts - Mutually exclusive output flags.
 * @param writer - Command result destination.
 */
function printImpact(result: Analysis, opts: Options, writer: Writer) {
  if (opts.json) {
    writer.json(result)
    return
  }
  writer.write(opts.mermaid ? diagram(result) : summary(result))
}

/**
 * Configure the coverage evidence accepted by impact analysis.
 * @param command - Impact subcommand to configure.
 * @returns The same command for further option registration.
 */
function withCoverage(command: Command) {
  return command
    .option('--coverage <file>', 'Istanbul coverage-final.json')
    .option(
      '--coverage-commit <sha>',
      'full commit ID used when collecting coverage',
    )
    .option(
      '--coverage-root <path>',
      'checkout root in the coverage file (defaults to --repo)',
    )
}

/**
 * Register a read-only analysis of one commit against its first parent.
 * @param cli - Root command with repository and policy options.
 * @param diagnostics - Logger for analysis events.
 * @param writer - Text and JSON result destination.
 */
export function registerImpact(
  cli: Command,
  diagnostics: ILogger = logger,
  writer: Writer = output,
) {
  withCoverage(cli.command('impact [commit]'))
    .description(
      'Trace JS/TS dependents and test evidence for a Git ID (defaults to HEAD)',
    )
    .option('--file <path>', 'focus on one changed repository-relative source')
    .option('--json', 'emit all paths and resolution details')
    .addOption(
      new Option('--mermaid', 'emit a bounded Mermaid flowchart').conflicts(
        'json',
      ),
    )
    .action(async (revision: string | undefined, opts: Options) => {
      const result = await analyzeRevision(cli, revision, opts)
      printImpact(result, opts, writer)
      diagnostics.log(LogLevel.Debug, 'Impact analysis complete', {
        command: 'impact',
        commit: result.id,
        modules: result.modules.length,
        tests: result.tests.length,
      })
    })
}
