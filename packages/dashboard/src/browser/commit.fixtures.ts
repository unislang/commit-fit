/** @file Share commit history fixtures across dashboard tests. */

import type { ChangedFile, Commit } from '@commit-fit/domain'

/** Fields a test states about a changed path; only the path is required. */
type FileFields = Partial<ChangedFile> & Pick<ChangedFile, 'path'>

/** Fields a test states about a revision; identity and date are required. */
type CommitFields = Partial<Commit> & Pick<Commit, 'id' | 'date'>

/**
 * Describe a text file under `src`, unmoved unless the fields say otherwise.
 * @param fields - Path and any field the scenario depends on.
 * @returns Changed file fixture.
 */
export const sourceFile = (fields: FileFields): ChangedFile => ({
  folder: 'src',
  area: 'src',
  binary: false,
  ranges: [],
  added: 0,
  deleted: 0,
  ...fields,
})

/**
 * Repeat one revision under consecutive numeric identifiers, starting at zero.
 * @param base - Revision copied into every row.
 * @param count - Number of rows.
 * @returns Frozen history in identifier order.
 */
export const numbered = <T extends { id: string }>(base: T, count: number) =>
  Object.freeze(
    Array.from({ length: count }, (_, i) => ({ ...base, id: String(i) })),
  )

/**
 * Create a rule-reviewed feature revision, empty unless the fields say otherwise.
 * @param fields - Identity, date and any field the scenario depends on.
 * @returns Commit fixture.
 */
export const datedCommit = (fields: CommitFields): Commit => ({
  parents: [],
  files: [],
  findings: [],
  links: [],
  type: 'feat',
  reviewed: 'rules',
  name: 'A',
  author: 'a',
  email: 'a',
  subject: 's',
  title: 't',
  summary: '',
  scope: '',
  feature: '',
  added: 0,
  deleted: 0,
  ...fields,
})
