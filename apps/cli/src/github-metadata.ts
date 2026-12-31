/** @file Collect optional dependency and automation evidence over the shared REST session. */

import { compareSecretDates } from '@commit-fit/analysis'
import type { GithubRest } from './github-rest.js'
import { z } from 'zod'

/**
 * Fetch the current SPDX export and record its provenance.
 * @param rest - Authenticated REST session.
 * @param repository - Validated owner and repository.
 * @param hostname - Server name for the source label.
 * @returns Raw SBOM, capture time and source.
 * @throws If the request fails or the response lacks an SBOM.
 */
export async function downloadSbom(
  rest: GithubRest,
  repository: string,
  hostname: string,
) {
  try {
    const result = await rest.get(
      'repos/' + repository + '/dependency-graph/sbom',
    )
    const { sbom: data } = z
      .object({ sbom: z.record(z.string(), z.unknown()) })
      .parse(result.data)
    return {
      data,
      source: hostname + '/' + repository,
      captured: new Date().toISOString(),
    }
  } catch (error) {
    throw exportFailure(repository, error)
  }
}
/**
 * Keep only the HTTP status that a transport error reports.
 * @param error - Transport or schema error.
 * @returns Status label such as `(HTTP 404)`, or undefined when none is present.
 */
function httpStatus(error: unknown) {
  return error instanceof Error
    ? error.message.match(/\(HTTP \d+\)/)?.[0]
    : undefined
}
/**
 * Discard response bodies and credentials from dependency export errors.
 * @param repository - Repository being queried.
 * @param error - Transport or schema error.
 * @returns A public error with an optional HTTP status.
 */
function exportFailure(repository: string, error: unknown) {
  const status = httpStatus(error)
  return Error(
    'SBOM export failed for ' +
      repository +
      (status ? ' ' + status : '') +
      '. Check contents access, dependency graph availability and rate limits.',
  )
}
const secret = z.object({
  name: z.string().min(1),
  updated_at: z.iso.datetime({ offset: true }),
})
const pageSchema = z.object({
  total_count: z.int().nonnegative(),
  secrets: z.array(secret),
})
/**
 * Stop paging when a page adds nothing before the declared total is reached.
 * @param rows - Secrets on the latest page.
 * @throws If the page is empty.
 */
function requireRows(rows: readonly unknown[]) {
  if (!rows.length) throw Error('Incomplete secret metadata')
}
/**
 * Compare secret names and modification dates across both automation services.
 * @param rest - Authenticated REST session.
 * @param repository - Validated owner and repository.
 * @returns Timestamped comparisons or null keys when coverage is incomplete.
 */
export async function downloadKeyDates(rest: GithubRest, repository: string) {
  /**
   * Collect validated secret metadata until the declared total is reached.
   * @param scope - Secret namespace.
   * @returns Names and update timestamps.
   * @throws For failed requests, malformed data or an incomplete page sequence.
   */
  async function list(scope: 'actions' | 'dependabot') {
    const entries: z.infer<typeof secret>[] = []
    for (let page = 1; ; page++) {
      const response = await rest.get(
        'repos/' + repository + '/' + scope + '/secrets',
        { per_page: 100, page },
      )
      const data = pageSchema.parse(response.data)
      entries.push(...data.secrets)
      if (entries.length >= data.total_count) return entries
      requireRows(data.secrets)
    }
  }
  const captured = new Date().toISOString()
  try {
    const keys = compareSecretDates(
      await list('actions'),
      await list('dependabot'),
    )
    return { captured, keys }
  } catch {
    return { captured, keys: null }
  }
}
