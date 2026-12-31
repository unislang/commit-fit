/** @file Build the conventional title, dimensions and summary of an analyzed commit. */

import {
  types,
  type ChangedFile,
  type Commit,
  type CommitType,
  type Patch,
  type Review,
} from '@commit-fit/domain'
import type { SharedScope } from './commit-classify.js'
import { fitTitle } from './commit-title.js'

const prefix = /^([a-z]+)(?:\(([\w.-]+)\))?(!)?:\s+/i

const subjectTypes = [
  ['revert', /^revert/i],
  ['regression', /\bregress(ion|ed)?\b/i],
  ['fix', /\b(fix(es|ed)?|bugfix|hotfix|repair|resolve[ds]?)\b/i],
  ['defect', /\b(bug|broken|defect|faulty)\b/i],
  ['perf', /\b(optimi[sz]e|speed up)\b/i],
  ['refactor', /\brefactor/i],
] as const

const areaTypes = [
  ['test', 'Tests'],
  ['docs', 'Docs'],
  ['build', 'Tooling'],
] as const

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
 * Select the first nonempty text.
 * @param fallback - Text used when every candidate is empty or absent.
 * @param candidates - Optional texts in precedence order.
 * @returns The first nonempty candidate or the fallback.
 */
export function firstText(
  fallback: string,
  ...candidates: (string | undefined)[]
) {
  return candidates.find(Boolean) ?? fallback
}

/**
 * Infer a change type from the areas when one area holds every file.
 * @param files - Classified paths.
 * @returns The test, docs or build type, if the patch is confined to that area.
 */
function areaType(files: ChangedFile[]) {
  const found = areaTypes.find(
    ([, area]) => files.length > 0 && files.every((f) => f.area === area),
  )
  return found?.[0]
}

/**
 * Infer a change type from the corrective or structural wording of a subject.
 * @param s - Subject text.
 * @returns The first type whose wording appears, if any.
 */
function wordedType(s: string) {
  return subjectTypes.find(([, pattern]) => pattern.test(s))?.[0]
}

/**
 * Tell a subject that adds behavior from routine upkeep.
 * @param s - Subject text.
 * @returns The feature type for additive wording, otherwise chore.
 */
function additionType(s: string) {
  return /\b(add|introduce|support|implement|new)\b/i.test(s) ? 'feat' : 'chore'
}

/**
 * Infer a conventional type from the subject and changed areas.
 * @param s - Subject text.
 * @param files - Classified paths.
 * @returns The best matching change type or chore.
 */
function classify(s: string, files: ChangedFile[]): CommitType {
  return wordedType(s) ?? areaType(files) ?? additionType(s)
}

/**
 * Read the breaking-change trailer of a commit message.
 * @param message - Original commit message.
 * @returns The breaking marker when the trailer is present, otherwise nothing.
 */
function trailerMarker(message: string) {
  return /^BREAKING CHANGE:/m.test(message) ? '!' : ''
}

/**
 * Select a valid scope and feature using explicit labels and the shared path analysis.
 * @param shared - Repository-wide scope or component inferred from the changed paths.
 * @param explicit - Scope written in the original subject.
 * @param suggested - Optional model feature.
 * @returns Sanitized scope and feature for the report.
 */
function dimensions(
  shared: SharedScope,
  explicit: string | undefined,
  suggested: string | undefined,
) {
  const area = firstText(shared.scope, explicit)
  const scope = firstText(
    'repo',
    area
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .slice(0, 20),
  )
  const feature = firstText(
    scope,
    shared.configured,
    clean(firstText('', suggested)),
    explicit,
    shared.feature,
  )
  return { scope, feature }
}

/**
 * Identify supported prefixes and retain the remainder of the original subject.
 * @param input - Git metadata containing a subject and breaking-change trailers.
 * @returns Recognized type, explicit scope, title text and breaking marker.
 */
function subjectParts(input: Patch) {
  const [, label, explicit, bang] = prefix.exec(input.subject) ?? []
  const conventional = types.find((t) => t === label?.toLowerCase())
  const text = conventional ? input.subject.replace(prefix, '') : input.subject
  const marker = firstText('', bang, trailerMarker(input.message))
  return { conventional, explicit, text, marker }
}

/**
 * Select the commit type, treating any commit with several parents as a merge.
 * @param input - Commit subject and parents.
 * @param files - Classified paths for the fallback type.
 * @param labelled - Type from the subject prefix or the model, if any.
 * @returns The merge type, the labelled type or the inferred one.
 */
function commitType(
  input: Patch,
  files: ChangedFile[],
  labelled: CommitType | undefined,
) {
  if (input.parents.length > 1) return 'merge'
  return labelled ?? classify(input.subject, files)
}

/**
 * Build a conventional title while preserving explicit scope and breaking-change markers.
 * @param input - Commit subject, message and parents.
 * @param files - Classified paths for the fallback type.
 * @param shared - Scope inferred from the complete change.
 * @param ai - Optional model labels.
 * @returns Title and dimensions for the change.
 */
export function describe(
  input: Patch,
  files: ChangedFile[],
  shared: SharedScope,
  ai?: Review | null,
) {
  const labels: Partial<Review> = ai ?? {}
  const { conventional, explicit, text, marker } = subjectParts(input)
  const type = commitType(input, files, conventional ?? labels.type)
  const { scope, feature } = dimensions(shared, explicit, labels.feature)
  const heading = type + '(' + scope + ')' + marker + ': '
  const description = firstText(
    'update ' + scope,
    clean(firstText('', labels.description)),
    clean(text),
  )
  return { type, scope, feature, title: fitTitle(heading, description) }
}

/**
 * Format the added and deleted line counts of a commit.
 * @param c - Commit with volume measurements.
 * @returns Parenthesized churn.
 */
function churn(c: Commit) {
  return `(+${String(c.added)} / −${String(c.deleted)})`
}

/**
 * Describe a large change by its most affected folders.
 * @param c - Commit with classified paths and counts.
 * @returns File and folder counts, churn and the three largest folders.
 */
function folderSummary(c: Commit) {
  const counts = new Map<string, number>()
  for (const file of c.files)
    counts.set(file.folder, (counts.get(file.folder) ?? 0) + 1)
  const largest = [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
  const folders = largest
    .map(([name, n]) => `${name} (${String(n)})`)
    .join(', ')
  return `Changed ${String(c.files.length)} files in ${String(counts.size)} folder groups ${churn(c)}. Most files in ${folders}.`
}

/**
 * Describe a small change by its first paths and symbols.
 * @param c - Commit with at least one classified path.
 * @param symbols - Symbol hints from added lines.
 * @returns Up to three paths, churn and up to five symbols.
 */
function pathSummary(c: Commit, symbols: string[]) {
  const paths = c.files.map((f) => f.path)
  const more = paths.length > 3 ? ` and ${String(paths.length - 3)} more` : ''
  const detail = symbols.length
    ? ` Added or edited ${symbols.slice(0, 5).join(', ')}.`
    : ''
  return `Changed ${paths.slice(0, 3).join(', ')}${more} ${churn(c)}.${detail}`
}

/**
 * Describe large changes by affected folders instead of sampling unrelated identifiers.
 * @param c - Commit with classified paths and counts.
 * @param symbols - Symbol hints from added lines.
 * @returns Readable summary of scope and churn.
 */
export function summarize(c: Commit, symbols: string[]) {
  if (c.files.length > 5) return folderSummary(c)
  if (!c.files.length) return 'Empty change.'
  return pathSummary(c, symbols)
}
