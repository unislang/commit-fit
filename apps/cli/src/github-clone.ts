/** @file Pace Git transfers and manage the lifetime of temporary and reusable bare clones. */

import { logger, LogLevel } from './logger.js'
import { count } from './presentation.js'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import {
  repositoryName,
  type CacheSettings,
  type GitHubSettings,
} from '@commit-fit/domain'
import { quota } from './cache/quota.js'
import { managedClone, refreshArgs } from './cache/clone.js'
import { githubEnvironment } from './github-environment.js'

/**
 * Create a sequential Git transport with a per-command cooldown.
 * @param config - GitHub host, executable and transfer policy.
 * @param wait - Delay function accepting milliseconds.
 * @param cache - Optional shared scheduling and bare repository policy.
 * @returns A scoped clone operation that invokes the visitor once on success.
 */
export function cloneTransport(
  config: GitHubSettings,
  wait: (ms: number) => Promise<void> = sleep,
  cache?: CacheSettings,
) {
  const {
    hostname,
    executable,
    retries,
    maxRetryAfterSeconds,
    cloneTimeoutMs,
    cloneIntervalMs,
  } = config
  const shared = cache?.coordinate ? quota(cache, hostname, 'git') : undefined
  let nextStart = 0
  let blocked = false
  /**
   * Refresh a leased mirror or isolate each temporary clone attempt.
   * @param git - Git executable.
   * @param repo - Validated owner and repository.
   * @param root - Private temporary directory.
   * @param branch - Optional discovered branch.
   * @returns Path to the successful bare clone.
   * @throws If Git fails or the rate limit exceeds the retry budget.
   */
  async function acquire(
    git: string,
    repo: string,
    root: string,
    branch?: string,
  ) {
    for (let attempt = 0; ; attempt++) {
      const remaining = nextStart - Date.now()
      if (remaining > 0) await wait(remaining)
      await shared?.enter(
        cloneIntervalMs,
        Math.max(cloneIntervalMs, maxRetryAfterSeconds * 1000),
        wait,
      )
      nextStart = Date.now() + cloneIntervalMs
      const path = cache?.clones ? root : join(root, String(attempt))
      const url = `https://${hostname}/${repo}.git`
      const args = cache?.clones
        ? refreshArgs(path, url, branch)
        : [
            'clone',
            '--quiet',
            '--bare',
            '--single-branch',
            ...(branch ? ['--branch', branch] : []),
            '--',
            url,
            path,
          ]
      const result = spawnSync(
        git,
        [
          '-c',
          'credential.helper=',
          '-c',
          'credential.https://' +
            hostname +
            '.helper=!"$COMMIT_FIT_GH_EXECUTABLE" auth git-credential',
          '-c',
          'http.followRedirects=false',
          ...args,
        ],
        {
          env: {
            ...githubEnvironment(config),
            COMMIT_FIT_GH_EXECUTABLE: executable,
            GIT_TERMINAL_PROMPT: '0',
          },
          encoding: 'utf8',
          stdio: ['ignore', 'ignore', 'pipe'],
          windowsHide: true,
          timeout: cloneTimeoutMs,
        },
      )
      if (result.status === 0) return path
      if (
        !/HTTP(?: error| code|\/\S+)?[: ]+429\b|returned error: 429\b|too many requests|rate limit exceeded/i.test(
          result.stderr,
        )
      )
        throw Error(
          'Cannot clone ' +
            repo +
            '. Check Git, access, timeout and SSO for ' +
            hostname,
        )
      const seconds = 60 * 2 ** attempt
      await shared?.defer(seconds * 1000)
      if (attempt >= retries || seconds > maxRetryAfterSeconds) {
        blocked = true
        logger.log(
          LogLevel.Warn,
          'Git transfer rate limit reached. Suspending clones for this command.',
          { component: 'github-clone' },
        )
        throw Error('Git clone rate limit reached. Retry later.')
      }
      logger.log(
        LogLevel.Warn,
        `Git transfer throttled. Waiting at least ${count(seconds, 'second')} before retrying.`,
        { component: 'github-clone', waitSeconds: seconds },
      )
      nextStart = Math.max(nextStart, Date.now() + seconds * 1000)
    }
  }
  /**
   * Run local analysis once, releasing the lease or cleaning up temporary attempts on exit.
   * @param git - Git executable.
   * @param name - Requested owner and repository.
   * @param visit - Consumer of the acquired repository.
   * @param branch - Branch to select instead of the remote default.
   * @param identity - Stable portfolio identity scoped by authenticated account.
   * @returns The visitor result after cleanup.
   * @throws On invalid names, suspended transfers, clone failures, visitor errors or cleanup failure.
   */
  async function withClone<T>(
    git: string,
    name: string,
    visit: (path: string) => Promise<T>,
    branch?: string,
    identity?: string,
  ) {
    if (blocked) throw Error('Git clones suspended after rate limiting')
    const repo = repositoryName.parse(name)
    if (cache?.clones) {
      if (!identity) throw Error('Managed clones require an account identity')
      return managedClone(
        cache,
        git,
        [hostname, identity, repo, branch ?? ''],
        async (path) => visit(await acquire(git, repo, path, branch)),
      )
    }
    const root = mkdtempSync(join(tmpdir(), 'commit-fit-'))
    try {
      const path = await acquire(git, repo, root, branch)
      return await visit(path)
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 3 })
    }
  }
  return withClone
}
