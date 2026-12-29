/** @file Apply a shared REST quota and retry policy to sequential GitHub reads. */

import { Octokit } from '@octokit/core'
import { retry } from '@octokit/plugin-retry'
import { throttling } from '@octokit/plugin-throttling'
import { setTimeout as sleep } from 'node:timers/promises'
import type { CacheSettings, GitHubSettings } from '@commit-fit/domain'
import { logger, LogLevel } from './logger.js'
import { count } from './presentation.js'
import { quota } from './cache/quota.js'
import { z } from 'zod'

const Client = Octokit.plugin(retry, throttling)
const failure = z.object({
  status: z.number(),
  message: z.string(),
  response: z.object({ headers: z.record(z.string(), z.string()) }).optional(),
})
type Headers = Record<string, string | number | undefined>
/**
 * Convert an exhausted primary quota to a delay past the reset time.
 * @param headers - GitHub response headers.
 * @returns Whole seconds to wait, or zero if quota remains.
 */
function resetDelay(headers: Headers) {
  const reset = Number(headers['x-ratelimit-reset'])
  if (headers['x-ratelimit-remaining'] !== '0') return 0
  return Number.isFinite(reset)
    ? Math.max(1, Math.ceil(reset - Date.now() / 1000) + 1)
    : 60
}
/**
 * Interpret throttling responses without propagating request credentials.
 * @param error - Octokit failure.
 * @param attempt - Zero-based retry index.
 * @returns Delay in seconds respecting both server hints.
 * @throws When the response does not indicate throttling.
 */
function retryDelay(error: unknown, attempt: number) {
  const parsed = failure.safeParse(error)
  if (!parsed.success) throw Error('GitHub request failed')
  const { status, response, message } = parsed.data
  const headers = response?.headers ?? {}
  const reset = resetDelay(headers)
  const after = Number(headers['retry-after']) || 0
  if (
    status !== 429 &&
    !(status === 403 && (reset || after || /rate limit/i.test(message)))
  )
    throw Error(`GitHub request failed (HTTP ${String(status)})`)

  return Math.max(reset, after) || 60 * 2 ** attempt
}
/**
 * Create a host-bound client that shares quota state across repositories.
 * @param config - Server, deadlines and retry limits.
 * @param token - Credential for this host.
 * @param wait - Delay function accepting milliseconds.
 * @param cache - Optional cross-process timing policy.
 * @returns Single-page and paginated REST readers.
 */
export function githubRest(
  config: GitHubSettings,
  token: string,
  wait: (ms: number) => Promise<void> = sleep,
  cache?: CacheSettings,
) {
  const { hostname, retries, maxRetryAfterSeconds, timeoutMs } = config
  const shared = cache?.coordinate ? quota(cache, hostname, 'rest') : undefined
  const baseUrl =
    hostname === 'github.com'
      ? 'https://api.github.com'
      : hostname.endsWith('.ghe.com')
        ? `https://api.${hostname}`
        : `https://${hostname}/api/v3`
  // Keep the transport queue, but own the rate-limit retry loop so that
  // every attempt receives a fresh timeout and both reset headers apply.
  const client = new Client({
    baseUrl,
    auth: token,
    retry: { retries, doNotRetry: [400, 401, 403, 404, 410, 422, 429, 451] },
    throttle: {
      /**
       * Leave primary quota timing to the shared request loop.
       * @returns False to suppress a second retry loop.
       */
      onRateLimit: () => false,
      /**
       * Leave secondary delays to the same request budget.
       * @returns False to prevent overlapping retries.
       */
      onSecondaryRateLimit: () => false,
    },
  })
  let blocked = false
  let availableAt = 0
  /**
   * Enforce the delay ceiling before sleeping.
   * @param seconds - Required wait in seconds.
   * @param exhausted - Whether the request has used its retries.
   * @returns A promise resolving after the pause.
   * @throws If the session has to suspend subsequent reads.
   */
  async function pause(seconds: number, exhausted = false) {
    if (exhausted || seconds > maxRetryAfterSeconds) {
      blocked = true
      logger.log(
        LogLevel.Warn,
        'GitHub REST rate limit reached. Suspending REST reads for this command.',
        { component: 'github-rest' },
      )
      throw Error(
        'GitHub API rate limit reached. Retry this run after the limit resets.',
      )
    }
    logger.log(
      LogLevel.Warn,
      `GitHub REST rate limit reached. Waiting ${count(seconds, 'second')}.`,
      { component: 'github-rest', waitSeconds: seconds },
    )
    await wait(seconds * 1000)
  }
  /**
   * Fetch one page with a fresh abort signal for each rate-limit attempt.
   * @param path - Relative API route.
   * @param query - Query parameters for this page.
   * @returns Untrusted payload and presence of a next link.
   * @throws If access fails or the session exceeds its quota policy.
   */
  async function get(
    path: string,
    query: Record<string, string | number> = {},
  ) {
    if (blocked)
      throw Error('GitHub API requests suspended after rate limiting')
    const remaining = availableAt - Date.now()
    if (remaining > 0) await pause(Math.ceil(remaining / 1000))
    for (let attempt = 0; ; attempt++) {
      await shared?.enter(
        config.apiIntervalMs,
        maxRetryAfterSeconds * 1000,
        wait,
      )
      let response
      try {
        response = await client.request(`GET /${path}`, {
          ...query,
          request: {
            signal: AbortSignal.timeout(timeoutMs),
            redirect: 'error',
          },
        })
      } catch (error) {
        const delay = retryDelay(error, attempt)
        await shared?.defer(delay * 1000)
        await pause(delay, attempt >= retries)
        continue
      }
      const delay = resetDelay(response.headers) * 1000
      availableAt = Date.now() + delay
      if (delay) await shared?.defer(delay)
      return {
        data: response.data as unknown,
        more: /rel="next"/.test(response.headers.link ?? ''),
      }
    }
  }
  /**
   * Walk consecutive pages on the configured host without following external URLs.
   * @param path - Relative list endpoint.
   * @returns All response rows in server order.
   * @throws If any page fails validation or pagination stalls.
   */
  async function pages(path: string) {
    const items: unknown[] = []
    for (let page = 1; ; page++) {
      const { data, more } = await get(path, { per_page: 100, page })
      const rows = z.array(z.unknown()).parse(data)
      items.push(...rows)
      if (!more) return items
      if (!rows.length) throw Error('Incomplete GitHub repository listing')
    }
  }
  return { get, pages }
}
export type GithubRest = ReturnType<typeof githubRest>
