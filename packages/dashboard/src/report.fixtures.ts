/** @file Share an empty report and an undetected project across dashboard tests. */

import type { Project, Report } from '@commit-fit/domain'

/**
 * Describe an offline scan of the example repository that holds no revisions.
 * @param extra - Fields the scenario depends on.
 * @returns Report fixture with its own lists.
 */
export const emptyReport = (extra: Partial<Report> = {}): Report => ({
  repo: 'example',
  head: 'a',
  provider: 'offline',
  generated: 'now',
  profiles: [],
  commits: [],
  ...extra,
})

/**
 * Describe a project in which discovery detected nothing.
 * @param root - Project root path.
 * @param extra - Field overrides.
 * @returns Project fixture with its own lists.
 */
export const bareProject = (
  root: string,
  extra: Partial<Project> = {},
): Project => ({
  root,
  ecosystems: [],
  managers: [],
  manifests: [],
  tools: [],
  libraries: [],
  unparsed: [],
  ...extra,
})
