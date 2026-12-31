/** @file Apply a shared REST quota and retry policy to sequential GitHub reads. */

import { Octokit } from '@octokit/core'
import { retry } from '@octokit/plugin-retry'
import { throttling } from '@octokit/plugin-throttling'
import { setTimeout as sleep } from 'node:timers/promises'
import type { CacheSettings, GitHubSettings } from '@commit-fit/domain'
import { logger, LogLevel } from './logger.js'
import { count } from './presentation.js'
import { sharedQuota } from './cache/quota.js'
import { z } from 'zod'

const Client = Octokit.plugin(retry, throttling)
const failure = z.object({
  status: z.number(),
  message: z.string(),
  response: z.object({ headers: z.record(z.string(), z.string()) }).optional(),
})
type Headers = Record<string, string | number | undefined>
type Query = Record<string, string | number>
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
type Failure = z.infer<typeof failure>
/**
 * Reduce an Octokit failure to its status, message and headers.
 * @param error - Octokit failure.
 * @returns Validated failure details.
 * @throws When the error does not describe an HTTP response.
 */
function parseFailure(error: unknown) {
  const parsed = failure.safeParse(error)
  if (!parsed.success) throw Error('GitHub request failed')
  return parsed.data
}
/**
 * Read both server hints for the wait before a retry.
 * @param failed - Validated failure details.
 * @returns Seconds until the quota resets and seconds from Retry-After, zero when absent.
 */
function serverDelays(failed: Failure) {
  const headers = failed.response?.headers ?? {}
  return [resetDelay(headers), retryAfter(headers)]
}
/**
 * Read the Retry-After hint.
 * @param headers - GitHub response headers.
 * @returns Seconds to wait, or zero when the header is absent or malformed.
 */
function retryAfter(headers: Headers) {
  return Number(headers['retry-after']) || 0
}
/**
 * Recognize a forbidden response that GitHub uses for rate limiting.
 * @param failed - Validated failure details.
 * @param delays - Server hints in seconds.
 * @returns Whether a hint or the message marks the 403 as a rate limit.
 */
function limitedForbidden(failed: Failure, delays: readonly number[]) {
  return (
    failed.status === 403 &&
    (delays.some(Boolean) || /rate limit/i.test(failed.message))
  )
}
/**
 * Fail on any response that does not indicate throttling.
 * @param failed - Validated failure details.
 * @param delays - Server hints in seconds.
 * @throws When the response is neither a 429 nor a rate-limited 403.
 */
function requireThrottled(failed: Failure, delays: readonly number[]) {
  if (failed.status === 429) return
  if (limitedForbidden(failed, delays)) return
  throw Error(`GitHub request failed (HTTP ${String(failed.status)})`)
}
/**
 * Interpret throttling responses without propagating request credentials.
 * @param error - Octokit failure.
 * @param attempt - Zero-based retry index.
 * @returns Delay in seconds respecting both server hints.
 * @throws When the response does not indicate throttling.
 */
function retryDelay(error: unknown, attempt: number) {
  const failed = parseFailure(error)
  const delays = serverDelays(failed)
  requireThrottled(failed, delays)
  return Math.max(...delays) || 60 * 2 ** attempt
}
/**
 * Choose the REST root for GitHub.com, a data residency tenant or a server.
 * @param hostname - Configured GitHub host.
 * @returns Base URL of the REST API.
 */
function apiBase(hostname: string) {
  if (hostname === 'github.com') return 'https://api.github.com'
  if (hostname.endsWith('.ghe.com')) return `https://api.${hostname}`
  return `https://${hostname}/api/v3`
}
/**
 * Detect a pagination link to a following page.
 * @param link - Link response header, if any.
 * @returns Whether the server announced another page.
 */
function hasNext(link: string | undefined) {
  return /rel="next"/.test(link ?? '')
}
/**
 * Stop paging when the server announces more rows but returns none.
 * @param rows - Rows on the latest page.
 * @throws If the page is empty.
 */
function requireRows(rows: readonly unknown[]) {
  if (!rows.length) throw Error('Incomplete GitHub repository listing')
}
/**
 * Build the transport for one host. It keeps the transport queue but leaves
 * the rate-limit retry loop to the caller, so that every attempt receives a
 * fresh timeout and both reset headers apply.
 * @param config - Server and retry limits.
 * @param token - Credential for this host.
 * @returns An Octokit client that never retries a rate limit itself.
 */
function createClient(config: GitHubSettings, token: string) {
  return new Client({
    baseUrl: apiBase(config.hostname),
    auth: token,
    retry: {
      retries: config.retries,
      doNotRetry: [400, 401, 403, 404, 410, 422, 429, 451],
    },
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
  const shared = sharedQuota(cache, hostname, 'rest')
  const client = createClient(config, token)
  let blocked = false
  let availableAt = 0
  /**
   * Enforce the delay ceiling before sleeping.
   * @param seconds - Required wait in seconds.
   * @param exhausted - Whether the request has used its retries.
   * @returns A promise resolving after the pause.
   * @throws If the session has to suspend subsequent reads.
   */
  async function pause(seconds: number, exhausted: boolean) {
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
   * Refuse reads after a suspension and sit out a known quota reset.
   * @returns A promise resolving once the session may send.
   * @throws If the session is suspended or the reset exceeds the delay ceiling.
   */
  async function ready() {
    if (blocked)
      throw Error('GitHub API requests suspended after rate limiting')
    const remaining = availableAt - Date.now()
    if (remaining > 0) await pause(Math.ceil(remaining / 1000), false)
  }
  /**
   * Send one request with its own timeout and without following redirects.
   * @param path - Relative API route.
   * @param query - Query parameters for this page.
   * @returns The Octokit response.
   * @throws On any transport or HTTP failure.
   */
  function send(path: string, query?: Query) {
    return client.request(`GET /${path}`, {
      ...query,
      request: { signal: AbortSignal.timeout(timeoutMs), redirect: 'error' },
    })
  }
  /**
   * Publish and sit out the delay that a throttled attempt requires.
   * @param error - Octokit failure.
   * @param attempt - Zero-based retry index.
   * @returns A promise resolving when the next attempt may start.
   * @throws If the failure is not throttling or the retry budget is spent.
   */
  async function recover(error: unknown, attempt: number) {
    const delay = retryDelay(error, attempt)
    await shared?.defer(delay * 1000)
    await pause(delay, attempt >= retries)
  }
  /**
   * Take a shared start slot and try the request once.
   * @param path - Relative API route.
   * @param query - Query parameters for this page.
   * @param attempt - Zero-based retry index.
   * @returns The response, or undefined after waiting out a rate limit.
   * @throws If access fails or the session exceeds its quota policy.
   */
  async function attemptRequest(
    path: string,
    query: Query | undefined,
    attempt: number,
  ) {
    await shared?.enter(config.apiIntervalMs, maxRetryAfterSeconds * 1000, wait)
    try {
      return await send(path, query)
    } catch (error) {
      await recover(error, attempt)
      return undefined
    }
  }
  /**
   * Record an exhausted quota announced by a successful response.
   * @param response - The Octokit response.
   * @returns Untrusted payload and presence of a next link.
   * @throws If the shared deadline cannot be published.
   */
  async function settle(response: Awaited<ReturnType<typeof send>>) {
    const delay = resetDelay(response.headers) * 1000
    availableAt = Date.now() + delay
    if (delay) await shared?.defer(delay)
    return {
      data: response.data as unknown,
      more: hasNext(response.headers.link),
    }
  }
  /**
   * Fetch one page with a fresh abort signal for each rate-limit attempt.
   * @param path - Relative API route.
   * @param query - Query parameters for this page.
   * @returns Untrusted payload and presence of a next link.
   * @throws If access fails or the session exceeds its quota policy.
   */
  async function get(path: string, query?: Query) {
    await ready()
    for (let attempt = 0; ; attempt++) {
      const response = await attemptRequest(path, query, attempt)
      if (response) return settle(response)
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
      requireRows(rows)
    }
  }
  return { get, pages }
}
export type GithubRest = ReturnType<typeof githubRest>
