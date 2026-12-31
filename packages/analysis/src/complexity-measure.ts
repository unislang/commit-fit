/** @file Measure the selected files of one commit in bounded source batches and report their findings. */

import type {
  ChangedFile,
  Commit,
  Complexity,
  ComplexitySettings,
  Finding,
  FunctionComplexity,
  Observation,
  SourcePair,
} from '@commit-fit/domain'

/** Compare the two versions of one file. */
export type Comparer = (pair: SourcePair) => Complexity

/** Read the before and after sources of a batch of paths. */
export type LoadSources = (paths: string[]) => Map<string, SourcePair>

type Totals = { before: number; after: number; measured: number }

type Run = {
  commit: Commit
  policy: ComplexitySettings
  totals: Totals
  /** Read the next selected file's sources, loading a batch when needed. */
  next: (path: string) => SourcePair | undefined
}

/**
 * Read selected sources in file order, loading one bounded batch at a time.
 * @param paths - Selected paths in file order.
 * @param load - Batch reader for before and after sources.
 * @param size - Largest number of paths in one request.
 * @returns A reader for the next selected file's sources.
 */
function batchReader(paths: string[], load: LoadSources, size: number) {
  let offset = 0
  let sources = new Map<string, SourcePair>()
  return (path: string) => {
    if (offset % size === 0) sources = load(paths.slice(offset, offset + size))
    offset++
    return sources.get(path)
  }
}

/**
 * Check that both versions were read and fit the size limit.
 * @param pair - Sources of one file, if the reader supplied them.
 * @param maxBytes - Largest measured source in bytes.
 * @returns Whether the pair can be measured.
 */
function measurable(
  pair: SourcePair | undefined,
  maxBytes: number,
): pair is SourcePair {
  return (
    pair !== undefined &&
    Buffer.byteLength(pair.before) <= maxBytes &&
    Buffer.byteLength(pair.after) <= maxBytes
  )
}

/**
 * Tell a parser rejection from an unexpected failure.
 * @param error - Value thrown by a comparison.
 * @returns Whether the source could not be parsed.
 */
function isParseError(error: unknown) {
  return error instanceof SyntaxError || error instanceof RangeError
}

/**
 * Compare one file, treating unparsable source as unmeasured.
 * @param compare - Comparison selected for the file's language.
 * @param pair - Original and updated source.
 * @returns The comparison, or undefined when either side cannot be parsed.
 * @throws For unexpected parser errors.
 */
function tryCompare(compare: Comparer, pair: SourcePair) {
  try {
    return compare(pair)
  } catch (error) {
    if (!isParseError(error)) throw error
    return undefined
  }
}

/**
 * Measure one file, recording the result or the reason for a gap on it.
 * @param file - Changed file, updated in place.
 * @param compare - Comparison selected for the file's language.
 * @param run - Sources, policy and totals of the current commit.
 * @returns The comparison, or undefined when the file stays unmeasured.
 * @throws For source reader failures or unexpected parser errors.
 */
function measureFile(file: ChangedFile, compare: Comparer, run: Run) {
  const pair = run.next(file.path)
  if (!measurable(pair, run.policy.maxBytes)) {
    file.unmeasured = 'Source missing or too large'
    return undefined
  }
  const complexity = tryCompare(compare, pair)
  if (complexity) file.complexity = complexity
  else file.unmeasured = 'Unable to parse source'
  return complexity
}

/**
 * Report one structural observation as a finding on its file.
 * @param file - Measured file.
 * @param o - New or worsened structural observation.
 * @returns Finding located at the observed function.
 */
function observationFinding(file: ChangedFile, o: Observation): Finding {
  return {
    rule: o.kind,
    location: {
      path: file.path,
      line: o.line,
      symbol: o.name,
      basis: 'measurement',
      before: o.before,
      after: o.after,
      test: file.area === 'Tests',
    },
    severity: 'medium',
    detail: `${file.path} L${String(o.line)} · ${o.name} · ${String(o.before)} → ${String(o.after)} · ${o.advice}`,
  }
}

/**
 * Report one function whose score grew past the warning threshold.
 * @param file - Measured file.
 * @param fn - Function score before and after the change.
 * @returns Finding located at the function.
 */
function increaseFinding(file: ChangedFile, fn: FunctionComplexity): Finding {
  return {
    rule: 'Complexity increase',
    location: {
      path: file.path,
      symbol: fn.name,
      basis: 'measurement',
      before: fn.before,
      after: fn.after,
      test: file.area === 'Tests',
    },
    severity: 'medium',
    detail: `${file.path} · ${fn.name} grew from ${String(fn.before)} to ${String(fn.after)}. Check branch coverage. Try Fowler’s Decompose Conditional to name the decision and separate its outcomes.`,
  }
}

/**
 * List the findings of one measured file, observations first.
 * @param file - Measured file.
 * @param complexity - Comparison of the file's two versions.
 * @param warnIncrease - Smallest function increase worth a finding.
 * @returns Structural observations followed by function increases.
 */
function fileFindings(
  file: ChangedFile,
  complexity: Complexity,
  warnIncrease: number,
) {
  return [
    ...(complexity.observations ?? []).map((o) => observationFinding(file, o)),
    ...complexity.functions
      .filter((fn) => fn.delta >= warnIncrease)
      .map((fn) => increaseFinding(file, fn)),
  ]
}

/**
 * Measure one selected file and add its scores and findings to the commit.
 * @param file - Changed file, updated in place.
 * @param compare - Comparison selected for the file's language.
 * @param run - Sources, policy and totals of the current commit.
 * @throws For source reader failures or unexpected parser errors.
 */
function tally(file: ChangedFile, compare: Comparer, run: Run) {
  const complexity = measureFile(file, compare, run)
  if (!complexity) return
  const { commit, policy, totals } = run
  if (commit.parents.length < 2)
    commit.findings.push(...fileFindings(file, complexity, policy.warnIncrease))
  totals.measured++
  totals.before += complexity.before
  totals.after += complexity.after
}

/**
 * Attach aggregate complexity when at least one file was measured.
 * @param commit - Commit whose files were measured.
 * @param totals - Summed scores and number of measured files.
 * @returns The same commit when nothing was measured, otherwise a copy with totals.
 */
function withTotals(commit: Commit, totals: Totals): Commit {
  if (!totals.measured) return commit
  const { before, after, measured } = totals
  const complexity = { before, after, delta: after - before, measured }
  return { ...commit, complexity }
}

/**
 * Measure every selected file of a commit and total the measured scores.
 * Never treat a skipped or unparsable side as an empty file.
 * @param commit - Commit whose files and findings are updated in place.
 * @param selected - Comparison for each selected path, in file order.
 * @param load - Batch reader for before and after sources.
 * @param policy - Size, batching and review policy.
 * @returns The commit, with aggregate complexity when any file was measured.
 * @throws For source reader failures or unexpected parser errors.
 */
export function measureSelected(
  commit: Commit,
  selected: ReadonlyMap<string, Comparer>,
  load: LoadSources,
  policy: ComplexitySettings,
): Commit {
  const totals = { before: 0, after: 0, measured: 0 }
  const next = batchReader([...selected.keys()], load, policy.batchFiles)
  const run = { commit, policy, totals, next }
  for (const file of commit.files) {
    const compare = selected.get(file.path)
    if (compare) tally(file, compare, run)
  }
  return withTotals(commit, totals)
}
