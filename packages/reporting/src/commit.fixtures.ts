/** @file Share revision and changed-file fixtures across reporting tests. */

import type { ChangedFile, Commit } from '@commit-fit/domain'

/**
 * Measure a file's complexity on both sides of a change.
 * @param before - Complexity before the change.
 * @param after - Complexity after the change.
 * @returns Measurement with its net change and no function detail.
 */
export const measured = (before: number, after: number) => ({
  before,
  after,
  delta: after - before,
  functions: [],
})

/**
 * Describe one changed text path under `src` that moves no lines.
 * @param path - Repository-relative path.
 * @param extra - Field overrides.
 * @returns Changed file fixture.
 */
export const changedFile = (
  path: string,
  extra: Partial<ChangedFile> = {},
): ChangedFile => ({
  path,
  added: 0,
  deleted: 0,
  binary: false,
  ranges: [],
  folder: 'src',
  area: 'src',
  ...extra,
})

/**
 * Create a dated feature revision without findings or line movement.
 * @param id - Revision identifier.
 * @param date - Author date.
 * @param files - Changed paths, none when omitted.
 * @param extra - Field overrides.
 * @returns Commit fixture.
 */
export const revision = (
  id: string,
  date: string,
  files: ChangedFile[] = [],
  extra: Partial<Commit> = {},
): Commit => ({
  id,
  date,
  files,
  name: 'A',
  email: 'a',
  parents: [],
  subject: 's',
  type: 'feat',
  title: 't',
  scope: '',
  summary: '',
  added: 0,
  deleted: 0,
  author: 'a',
  feature: '',
  reviewed: 'rules',
  findings: [],
  links: [],
  ...extra,
})
