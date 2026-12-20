/** @file Convert raw Git patches and optional model reviews into normalized commit records. */

import { types, type Commit, type Patch } from '@commit-fit/domain'
import { defaults, inferenceDefaults, type Review } from '@commit-fit/domain'
import {
  collectSignal,
  patchSignals,
  type Candidates,
  type ReadSources,
} from './patch-signals.js'
import { Minimatch } from 'minimatch'
/**
 * Cache compiled globs for one commit.
 * @returns A predicate matching a Git path against any supplied pattern.
 */
export function matchRules() {
  const cache = new Map<string, Minimatch>()
  /**
   * Resolve cached globs and stop at the first match.
   * @param path - Repository path.
   * @param patterns - Candidate globs.
   * @returns Whether any pattern applies.
   */
  const matches = (path: string, patterns: string[]) =>
    patterns.some((pattern) => {
      const rule =
        cache.get(pattern) ??
        new Minimatch(pattern, {
          dot: true,
          nocase: true,
          nonegate: true,
          platform: 'linux',
        })
      cache.set(pattern, rule)
      return rule.match(path)
    })
  return matches
}
const prefix = /^([a-z]+)(?:\(([\w.-]+)\))?(!)?:\s+/i

/**
 * Infer a conventional type from the subject and changed areas.
 * @param s - Subject text.
 * @param files - Classified paths.
 * @returns The best matching change type or chore.
 */
function classify(s: string, files: Commit['files']): Commit['type'] {
  for (const [t, re] of [
    ['revert', /^revert/i],
    ['regression', /\bregress(ion|ed)?\b/i],
    ['fix', /\b(fix(es|ed)?|bugfix|hotfix|repair|resolve[ds]?)\b/i],
    ['defect', /\b(bug|broken|defect|faulty)\b/i],
    ['perf', /\b(optimi[sz]e|speed up)\b/i],
    ['refactor', /\brefactor/i],
  ] as const)
    if (re.test(s)) return t
  if (files.length && files.every((f) => f.area === 'Tests')) return 'test'
  if (files.length && files.every((f) => f.area === 'Docs')) return 'docs'
  if (files.length && files.every((f) => f.area === 'Tooling')) return 'build'
  return /\b(add|introduce|support|implement|new)\b/i.test(s) ? 'feat' : 'chore'
}

/**
 * Remove control characters and collapse whitespace for display.
 * @param s - Untrusted text.
 * @returns Trimmed single-line text.
 */
export const clean = (s: string) =>
  s
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/**
 * Track changed line ranges independently of the model context limit.
 * @param raw - File records in Git patch order.
 * @param limit - Maximum review characters before the truncation sentinel.
 * @returns A streaming line consumer and its result accessor.
 */
export function patchReader(raw: Patch['files'], limit: number) {
  const files: Pick<Commit['files'][number], 'path' | 'ranges'>[] = raw.map(
    (f) => ({ path: f.path, ranges: [] }),
  )
  let diff = ''
  const symbols: string[] = []
  let file = -1
  const candidates: Candidates = new Map()
  let before = 0,
    after = 0,
    inHunk = false
  let range: Commit['files'][number]['ranges'][number] | undefined
  /**
   * Update hunk offsets, symbol hints and rule evidence.
   * @param row - One unified diff line without the line break.
   * @throws When a changed line has no matching file.
   */
  function accept(row: string) {
    if (diff.length <= limit)
      diff += (row + '\n').slice(0, limit + 1 - diff.length)
    if (row.startsWith('diff --git ')) {
      file++
      inHunk = false
      range = undefined
      return
    }
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(row)
    if (hunk) {
      before = Number(hunk[1])
      after = Number(hunk[2])
      inHunk = true
      range = undefined
      return
    }
    if (!inHunk) return
    if (row.startsWith(' ')) {
      before++
      after++
      range = undefined
      return
    }
    if (!row.startsWith('+') && !row.startsWith('-')) return
    const current = files[file]
    if (!current) throw Error('Unmatched patch file')
    if (!range) {
      range = { oldStart: before, newStart: after, added: 0, deleted: 0 }
      current.ranges.push(range)
    }
    if (row.startsWith('-')) {
      before++
      range.deleted++
    } else {
      range.added++
      collectSignal(candidates, current.path, after++, row)
      const symbol = row.match(
        /\b(?:function|class|def|fn|func|interface|const)\s+(\w+)/,
      )?.[1]
      if (symbol && symbols.length < 5) symbols.push(symbol)
    }
  }
  return {
    accept,
    /**
     * Expose the accumulated patch once streaming completes.
     * @returns Changed ranges, bounded review text and detected evidence.
     */
    result: () => ({ symbols, candidates, files, diff }),
  }
}

type Policy = typeof defaults.analysis
type Matches = ReturnType<typeof matchRules>
type Scanned = ReturnType<ReturnType<typeof patchReader>['result']>

/**
 * Classify every changed path using the configured patterns and derive commit tags.
 * @param raw - File records in Git order.
 * @param matches - Compiled path matcher.
 * @param policy - Path and tagging conventions.
 * @returns Classified files, their paths and distinct tags.
 */
function classifyFiles(raw: Patch['files'], matches: Matches, policy: Policy) {
  const files = raw.map((f): Commit['files'][number] => {
    const directories = f.path.split('/').slice(0, -1)
    const override = policy.components.find((rule) =>
      matches(f.path, [rule.match]),
    )
    return {
      ...f,
      role: matches(f.path, policy.tests)
        ? 'test'
        : matches(f.path, policy.docs)
          ? 'docs'
          : matches(f.path, policy.code)
            ? 'source'
            : 'other',
      ranges: [],
      folder: directories.slice(0, policy.folderDepth).join('/') || '(root)',
      area:
        override?.area ??
        (matches(f.path, policy.tooling)
          ? 'Tooling'
          : matches(f.path, policy.tests)
            ? 'Tests'
            : matches(f.path, policy.docs)
              ? 'Docs'
              : 'Product'),
    }
  })
  const paths = files.map((f) => f.path)
  const tags = new Set<string>()
  for (const [label, patterns] of Object.entries(policy.tagRules))
    if (paths.some((path) => matches(path, patterns))) tags.add(label)
  for (const { path, role } of files) {
    if (role === 'test') tags.add('Tests')
    else if (role === 'docs') tags.add('Documentation')
    else if (role === 'source') tags.add('Code')
    if (matches(path, policy.tooling)) tags.add('Tooling')
  }

  return { files, paths, tags: [...tags] }
}

/**
 * Use a component or feature only when the entire patch belongs to it.
 * @param paths - All affected paths.
 * @param matches - Compiled path matcher.
 * @param policy - Component and feature conventions.
 * @returns A scope and optional feature shared by the changed paths.
 */
function commonScope(paths: string[], matches: Matches, policy: Policy) {
  const components = new Set(
    paths.map((path) =>
      policy.components.find((rule) => matches(path, [rule.match])),
    ),
  )
  const [component] = components
  if (components.size === 1 && component)
    return { scope: component.scope, configured: component.feature }
  const roots = new Set(
    paths.map((path) => {
      const parts = path.split('/')
      const first = parts[0] ?? ''
      if (parts.length < 2) return 'repo'
      return parts.length > 2 && policy.featureRoots.includes(first)
        ? parts.slice(0, 2).join('/')
        : first
    }),
  )
  const [root] = roots
  if (roots.size !== 1 || !root) return { scope: 'repo' }
  const [scope, feature] = root.split('/')
  return { scope: scope ?? 'repo', feature }
}

/**
 * Select a valid scope and feature using explicit labels and the shared path analysis.
 * @param shared - Repository-wide scope or component inferred from the changed paths.
 * @param explicit - Scope written in the original subject.
 * @param suggested - Optional model feature.
 * @returns Sanitized scope and feature for the report.
 */
function dimensions(
  shared: ReturnType<typeof commonScope>,
  explicit: string | undefined,
  suggested: string | undefined,
) {
  const area = explicit || shared.scope
  const scope =
    area
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .slice(0, 20) || 'repo'
  const feature =
    shared.configured ||
    clean(suggested || '') ||
    explicit ||
    shared.feature ||
    scope
  return { scope, feature }
}

/**
 * Identify supported prefixes and retain the remainder of the original subject.
 * @param input - Git metadata containing a subject and breaking-change trailers.
 * @returns Recognized type, explicit scope, title text and breaking marker.
 */
function subjectParts(input: Patch) {
  const match = prefix.exec(input.subject)
  const conventional = types.find((t) => t === match?.[1]?.toLowerCase())
  const text =
    conventional && match ? input.subject.slice(match[0].length) : input.subject
  const marker =
    match?.[3] || (/^BREAKING CHANGE:/m.test(input.message) ? '!' : '')
  return { conventional, explicit: match?.[2], text, marker }
}

/**
 * Fit a title into the 72-unit convention, preserving its last words where possible.
 * @param heading - Conventional type, scope, marker and separator.
 * @param description - Nonempty normalized subject without its prefix.
 * @returns An unmodified short title or a visibly abbreviated one with intact UTF-16 pairs.
 */
function fitTitle(heading: string, description: string) {
  const available = 72 - heading.length
  if (description.length <= available) return heading + description
  const suffix = description
    .slice(-Math.floor(available / 3))
    .replace(/^\S*\s?/, '')
  const separator = suffix ? ' … ' : '…'
  const first = description.slice(
    0,
    available - suffix.length - separator.length,
  )
  const boundary = first.lastIndexOf(' ')
  if (boundary > 0)
    return heading + first.slice(0, boundary) + separator + suffix
  return (
    heading +
    description
      .slice(0, available - 1)
      .replace(/[\uD800-\uDBFF]$/, '')
      .trimEnd() +
    '…'
  )
}

/**
 * Select the model description or a cleaned Git subject, falling back to the scope.
 * @param text - Original description with any recognized prefix removed.
 * @param scope - Validated title scope.
 * @param ai - Optional model review.
 * @returns Nonempty description text.
 */
function descriptionFor(text: string, scope: string, ai?: Review | null) {
  return clean(ai?.description || '') || clean(text) || 'update ' + scope
}

/**
 * Build a conventional title while preserving explicit scope and breaking-change markers.
 * @param input - Commit subject, message and parents.
 * @param files - Classified paths for the fallback type.
 * @param shared - Scope inferred from the complete change.
 * @param ai - Optional model labels.
 * @returns Title and dimensions for the change.
 */
function describe(
  input: Patch,
  files: Commit['files'],
  shared: ReturnType<typeof commonScope>,
  ai?: Review | null,
) {
  const { conventional, explicit, text, marker } = subjectParts(input)
  const type =
    input.parents.length > 1
      ? 'merge'
      : (conventional ?? ai?.type ?? classify(input.subject, files))
  const { scope, feature } = dimensions(shared, explicit, ai?.feature)
  const heading = type + '(' + scope + ')' + marker + ': '
  const title = fitTitle(heading, descriptionFor(text, scope, ai))
  return { type, scope, feature, title }
}

/**
 * Describe large changes by affected folders instead of sampling unrelated identifiers.
 * @param c - Commit with classified paths and counts.
 * @param symbols - Symbol hints from added lines.
 * @returns Readable summary of scope and churn.
 */
function summarize(c: Commit, symbols: string[]) {
  const paths = c.files.map((f) => f.path)
  if (paths.length > 5) {
    const counts = new Map<string, number>()
    for (const file of c.files)
      counts.set(file.folder, (counts.get(file.folder) ?? 0) + 1)
    const largest = [...counts]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 3)
    return (
      'Changed ' +
      String(paths.length) +
      ' files in ' +
      String(counts.size) +
      ' folder groups (+' +
      String(c.added) +
      ' / −' +
      String(c.deleted) +
      '). Most files in ' +
      largest.map(([name, n]) => name + ' (' + String(n) + ')').join(', ') +
      '.'
    )
  }
  return paths.length
    ? 'Changed ' +
        paths.slice(0, 3).join(', ') +
        (paths.length > 3 ? ' and ' + String(paths.length - 3) + ' more' : '') +
        ' (+' +
        String(c.added) +
        ' / −' +
        String(c.deleted) +
        ').' +
        (symbols.length
          ? ' Added or edited ' + symbols.slice(0, 5).join(', ') + '.'
          : '')
    : 'Empty change.'
}

/**
 * Check for substantive production changes without a corresponding test path.
 * @param commit - Normalized change and volume measurements.
 * @param matches - Configured path matcher.
 * @param policy - File classifications and volume threshold.
 * @returns Whether a reviewer should verify existing coverage.
 */
function needsTestReview(commit: Commit, matches: Matches, policy: Policy) {
  const substantive =
    ['fix', 'regression', 'defect', 'feat'].includes(commit.type) ||
    commit.added + commit.deleted >= policy.testGap
  return (
    substantive &&
    !commit.files.some((f) => matches(f.path, policy.tests)) &&
    commit.files.some((f) => matches(f.path, policy.code))
  )
}

type PatchEvidence = {
  readonly scanned: Scanned
  readonly load?: ReadSources | undefined
}

/**
 * Collect change-level signals without mutating the source commit.
 * @param c - Normalized change and volume measurements.
 * @param matches - Compiled path matcher.
 * @param policy - Enabled checks and thresholds.
 * @param evidence - Diff evidence and optional post-image reader for syntax checks.
 * @param ai - Optional model findings.
 * @returns Findings in rule order.
 */
function changeFindings(
  c: Commit,
  matches: Matches,
  policy: Policy,
  evidence: PatchEvidence,
  ai?: Review | null,
) {
  const findings: Commit['findings'] = []
  /**
   * Append a rule finding to the new commit.
   * @param rule - Stable rule label.
   * @param detail - Evidence and recommended action.
   * @param severity - Priority assigned to the finding.
   */
  function flag(
    rule: string,
    detail: string,
    severity: 'medium' | 'high' = 'medium',
  ) {
    findings.push({ rule, detail, severity })
  }
  if (c.parents.length < 2) {
    if (c.added + c.deleted >= policy.largePatch)
      flag(
        'Large patch',
        'Review in smaller sections and check rollback coverage.',
      )
    if (needsTestReview(c, matches, policy))
      flag(
        'Test gap',
        'No test path changed. Check for existing coverage or add a reproduction.',
      )
    for (const signal of patchSignals(
      c.files,
      evidence.scanned.candidates,
      policy,
      matches,
      evidence.load,
    ))
      findings.push(signal)
    if (['regression', 'defect'].includes(c.type))
      flag('Defect signal', 'Confirm reproduction and regression coverage.')
    for (const f of ai?.findings || [])
      flag(
        f.category === 'defect' ? 'DIFF defect signal' : 'AI review',
        clean(f.detail),
        f.severity,
      )
  }

  return findings
}
/**
 * Combine path rules, patch evidence and optional review into one commit.
 * @param input - Revision metadata and file statistics.
 * @param ai - Validated model response when available.
 * @param policy - Analysis rules.
 * @param maxDiffChars - Review truncation threshold.
 * @param evidence - Optional precomputed ranges with a batched source reader for syntax checks.
 * @returns A normalized commit with title, classification, findings and ranges.
 * @throws If the patch and file statistics disagree.
 */
export function analyze(
  input: Patch,
  ai?: Review | null,
  policy = defaults.analysis,
  maxDiffChars = inferenceDefaults.maxDiffChars,
  evidence: Partial<PatchEvidence> = {},
): Commit {
  const { message, diff, files: raw, ...metadata } = input
  const matches = matchRules()
  const { files, paths, tags } = classifyFiles(raw, matches, policy)
  const shared = commonScope(paths, matches, policy)
  const c: Commit = {
    ...metadata,
    tags,
    files,
    ...describe(input, files, shared, ai),
    added: files.reduce((n, f) => n + f.added, 0),
    deleted: files.reduce((n, f) => n + f.deleted, 0),
    author: input.email.toLowerCase() || input.name,
    summary: '',
    links: [],
    findings: [],
    reviewed: ai ? (diff.length > maxDiffChars ? 'partial' : 'full') : 'rules',
  }
  let scanned = evidence.scanned
  if (!scanned) {
    const reader = patchReader(raw, 0)
    for (const line of diff.split('\n')) reader.accept(line)
    scanned = reader.result()
  }
  if (scanned.files.length !== c.files.length)
    throw Error('Patch file count mismatch')
  for (const [index, file] of scanned.files.entries()) {
    const target = c.files[index]
    if (target?.path !== file.path) throw Error('Patch file order mismatch')
    target.ranges = file.ranges.map((range) => ({ ...range }))
  }
  c.summary = ai?.summary || summarize(c, scanned.symbols)
  c.findings = changeFindings(
    c,
    matches,
    policy,
    { scanned, load: evidence.load },
    ai,
  )
  c.links = Array.from(
    message.matchAll(
      /^(This reverts commit|Fixes:|Reverts:)\s+([a-f0-9]{7,64})\b/gim,
    ),
    (m) => ({
      kind: /fix/i.test(m[1] ?? '') ? 'fix' : 'revert',
      target: (m[2] ?? '').toLowerCase(),
    }),
  )
  return c
}
