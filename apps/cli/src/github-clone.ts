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
import { sharedQuota } from './cache/quota.js'
import { managedClone, refreshArgs } from './cache/clone.js'
import { githubEnvironment } from './github-environment.js'

type Wait = (ms: number) => Promise<void>

/**
 * Build the arguments for a fresh single-branch bare clone.
 * @param path - Destination directory of this attempt.
 * @param url - Credential-free GitHub HTTPS URL.
 * @param branch - Optional discovered branch.
 * @returns Git clone arguments.
 */
function cloneArgs(path: string, url: string, branch?: string) {
  return [
    'clone',
    '--quiet',
    '--bare',
    '--single-branch',
    ...(branch ? ['--branch', branch] : []),
    '--',
    url,
    path,
  ]
}

/**
 * Run one Git transfer with credentials supplied only by the GitHub CLI.
 * @param config - GitHub host, executable and transfer policy.
 * @param git - Git executable.
 * @param args - Clone or fetch arguments.
 * @returns Exit status and captured error output.
 */
function transfer(config: GitHubSettings, git: string, args: string[]) {
  return spawnSync(
    git,
    [
      '-c',
      'credential.helper=',
      '-c',
      'credential.https://' +
        config.hostname +
        '.helper=!"$COMMIT_FIT_GH_EXECUTABLE" auth git-credential',
      '-c',
      'http.followRedirects=false',
      ...args,
    ],
    {
      env: {
        ...githubEnvironment(config),
        COMMIT_FIT_GH_EXECUTABLE: config.executable,
        GIT_TERMINAL_PROMPT: '0',
      },
      encoding: 'utf8',
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
      timeout: config.cloneTimeoutMs,
    },
  )
}

/**
 * Fail on any transfer error other than a rate limit.
 * @param stderr - Error output of the failed transfer.
 * @param repo - Validated owner and repository.
 * @param hostname - GitHub host.
 * @throws If Git failed for a reason that a retry cannot resolve.
 */
function requireThrottled(stderr: string, repo: string, hostname: string) {
  if (
    !/HTTP(?: error| code|\/\S+)?[: ]+429\b|returned error: 429\b|too many requests|rate limit exceeded/i.test(
      stderr,
    )
  )
    throw Error(
      'Cannot clone ' +
        repo +
        '. Check Git, access, timeout and SSO for ' +
        hostname,
    )
}

/**
 * Create a sequential Git transport with a per-command cooldown.
 * @param config - GitHub host, executable and transfer policy.
 * @param wait - Delay function accepting milliseconds.
 * @param cache - Optional shared scheduling and bare repository policy.
 * @returns A scoped clone operation that invokes the visitor once on success.
 */
export function cloneTransport(
  config: GitHubSettings,
  wait: Wait = sleep,
  cache?: CacheSettings,
) {
  const { hostname, retries, maxRetryAfterSeconds, cloneIntervalMs } = config
  const shared = sharedQuota(cache, hostname, 'git')
  const managed = Boolean(cache?.clones)
  let nextStart = 0
  let blocked = false
  /**
   * Wait for the local cooldown and, when coordinating, for a shared start slot.
   * @returns Completion once this transfer may start.
   * @throws If the shared cooldown exceeds the wait budget.
   */
  async function pace() {
    const remaining = nextStart - Date.now()
    if (remaining > 0) await wait(remaining)
    await shared?.enter(
      cloneIntervalMs,
      Math.max(cloneIntervalMs, maxRetryAfterSeconds * 1000),
      wait,
    )
    nextStart = Date.now() + cloneIntervalMs
  }
  /**
   * Suspend every later clone of this command once the retry budget is spent.
   * @param attempt - Zero-based number of the throttled attempt.
   * @param seconds - Cooldown the next attempt would need.
   * @throws If no retry remains or the cooldown exceeds the policy.
   */
  function requireBudget(attempt: number, seconds: number) {
    if (attempt < retries && seconds <= maxRetryAfterSeconds) return
    blocked = true
    logger.log(
      LogLevel.Warn,
      'Git transfer rate limit reached. Suspending clones for this command.',
      { component: 'github-clone' },
    )
    throw Error('Git clone rate limit reached. Retry later.')
  }
  /**
   * Publish an exponential cooldown after a throttled transfer.
   * @param attempt - Zero-based number of the throttled attempt.
   * @returns Completion once the next start time is recorded.
   * @throws If the rate limit exceeds the retry budget.
   */
  async function backOff(attempt: number) {
    const seconds = 60 * 2 ** attempt
    await shared?.defer(seconds * 1000)
    requireBudget(attempt, seconds)
    logger.log(
      LogLevel.Warn,
      `Git transfer throttled. Waiting at least ${count(seconds, 'second')} before retrying.`,
      { component: 'github-clone', waitSeconds: seconds },
    )
    nextStart = Math.max(nextStart, Date.now() + seconds * 1000)
  }
  /**
   * Reuse a leased mirror or isolate each temporary attempt in its own folder.
   * @param root - Leased mirror or private temporary directory.
   * @param attempt - Zero-based attempt number.
   * @returns Destination of this transfer.
   */
  function destination(root: string, attempt: number) {
    return managed ? root : join(root, String(attempt))
  }
  /**
   * Choose the Git command that fills the destination of one attempt.
   * @param path - Leased mirror or temporary attempt directory.
   * @param repo - Validated owner and repository.
   * @param branch - Optional discovered branch.
   * @returns Fetch arguments for a mirror, otherwise clone arguments.
   * @throws If the branch could change the destination refspec.
   */
  function transferArgs(path: string, repo: string, branch?: string) {
    const url = `https://${hostname}/${repo}.git`
    return managed
      ? refreshArgs(path, url, branch)
      : cloneArgs(path, url, branch)
  }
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
      await pace()
      const path = destination(root, attempt)
      const args = transferArgs(path, repo, branch)
      const result = transfer(config, git, args)
      if (result.status === 0) return path
      requireThrottled(result.stderr, repo, hostname)
      await backOff(attempt)
    }
  }
  /**
   * Refuse new work after a rate limit and validate the repository name.
   * @param name - Requested owner and repository.
   * @returns Validated owner and repository.
   * @throws On suspended transfers or an invalid name.
   */
  function admit(name: string) {
    if (blocked) throw Error('Git clones suspended after rate limiting')
    return repositoryName.parse(name)
  }
  /**
   * Analyze a reusable mirror while holding its cross-process lease.
   * @param store - Shared bare repository policy.
   * @param git - Git executable.
   * @param repo - Validated owner and repository.
   * @param visit - Consumer of the acquired repository.
   * @param scope - Optional branch and the account identity that owns the mirror.
   * @returns The visitor result after releasing the lease.
   * @throws Without an identity, or on lease, clone or visitor failure.
   */
  async function leased<T>(
    store: CacheSettings,
    git: string,
    repo: string,
    visit: (path: string) => Promise<T>,
    scope: { branch: string | undefined; identity: string | undefined },
  ) {
    const { branch, identity } = scope
    if (!identity) throw Error('Managed clones require an account identity')
    return managedClone(
      store,
      git,
      [hostname, identity, repo, branch ?? ''],
      async (path) => visit(await acquire(git, repo, path, branch)),
    )
  }
  /**
   * Analyze a temporary clone and remove every attempt on exit.
   * @param git - Git executable.
   * @param repo - Validated owner and repository.
   * @param visit - Consumer of the acquired repository.
   * @param branch - Branch to select instead of the remote default.
   * @returns The visitor result after cleanup.
   * @throws On clone failures, visitor errors or cleanup failure.
   */
  async function temporary<T>(
    git: string,
    repo: string,
    visit: (path: string) => Promise<T>,
    branch?: string,
  ) {
    const root = mkdtempSync(join(tmpdir(), 'commit-fit-'))
    try {
      const path = await acquire(git, repo, root, branch)
      return await visit(path)
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 3 })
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
    const repo = admit(name)
    if (cache?.clones)
      return leased(cache, git, repo, visit, { branch, identity })
    return temporary(git, repo, visit, branch)
  }
  return withClone
}
