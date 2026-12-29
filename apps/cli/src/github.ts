/** @file Keep GitHub identity, discovery and optional evidence in one command session. */

import { spawnSync } from 'node:child_process'
import type { ScanInputs } from './repository-health.js'
import { z } from 'zod'
import { githubRest, type GithubRest } from './github-rest.js'
import { cloneTransport } from './github-clone.js'
import {
  githubInventorySchema,
  githubOwner,
  githubRepositorySchema,
  repositoryName,
  type CacheSettings,
  type GithubRepository,
  type GitHubSettings,
} from '@commit-fit/domain'
import { githubEnvironment } from './github-environment.js'
import { downloadSbom, downloadKeyDates } from './github-metadata.js'

/**
 * Bind discovery, credentials and Git transfers to one host.
 * @param config - Validated GitHub options.
 * @param cache - Optional local transfer and coordination policy.
 * @returns Operations for one sequential portfolio run.
 */
export function github(config: GitHubSettings, cache?: CacheSettings) {
  const { hostname: server, executable } = config
  let session: GithubRest | undefined
  let accountLogin: string | undefined
  /**
   * Obtain credentials lazily and retain one REST budget.
   * @returns Authenticated session.
   * @throws If neither a configured token nor a stored credential is available.
   */
  function rest() {
    if (session) return session
    const env = githubEnvironment(config)
    const token =
      env.GH_TOKEN ??
      env.GH_ENTERPRISE_TOKEN ??
      spawnSync(executable, ['auth', 'token', '--hostname', server], {
        env,
        encoding: 'utf8',
        windowsHide: true,
      }).stdout
    if (!token || !token.trim())
      throw Error('GitHub access requires a token or GitHub CLI login')
    session = githubRest(config, token.trim(), undefined, cache)
    return session
  }
  const login = z.object({ login: z.string().min(1) })
  /**
   * Resolve the login once for the credential shared by discovery and scanning.
   * @returns Current GitHub login.
   * @throws If authentication or response validation fails.
   */
  async function status() {
    accountLogin ??= login.parse((await rest().get('user')).data).login
    return accountLogin
  }
  /**
   * Project the remote repository into the inventory schema.
   * @param row - Untrusted REST repository record.
   * @returns Validated identity, default branch and selection flags.
   * @throws If required identity fields are missing or invalid.
   */
  function parse(row: unknown) {
    const data = z
      .object({
        node_id: z.string(),
        owner: z.object({ node_id: z.string() }),
        full_name: z.string(),
        default_branch: z.string(),
      })
      .loose()
      .parse(row)
    return githubRepositorySchema.parse({
      id: data.node_id,
      ownerId: data.owner.node_id,
      name: data.full_name,
      branch: data.default_branch,
      archived: data.archived,
      fork: data.fork,
      disabled: data.disabled,
      private: data.private,
    })
  }
  return {
    /**
     * Start the GitHub CLI browser authorization flow.
     * @throws If GitHub CLI fails to complete login.
     */
    login() {
      const result = spawnSync(
        executable,
        ['auth', 'login', '--hostname', server, '--web', '--skip-ssh-key'],
        {
          env: githubEnvironment(config, true),
          stdio: 'inherit',
          windowsHide: true,
        },
      )
      if (result.status !== 0)
        throw Error(
          'GitHub login failed. Install GitHub CLI and complete the browser prompt.',
        )
      session = undefined
      accountLogin = undefined
    },
    /**
     * Collect only the requested optional repository observations.
     * @param name - Owner and repository slug.
     * @returns Inputs for local health evaluation.
     * @throws For invalid names, missing credentials or failed required exports.
     */
    async metadata(name: string): Promise<ScanInputs> {
      if (!config.sbom && !config.compareSecrets) return {}
      const repo = repositoryName.parse(name)
      return {
        sbom: config.sbom
          ? await downloadSbom(rest(), repo, server)
          : undefined,
        comparison: config.compareSecrets
          ? await downloadKeyDates(rest(), repo)
          : undefined,
      }
    },
    status,
    /**
     * Deduplicate by repository ID and preserve organization visibility gaps.
     * @param requested - Organization names, or an empty list for account-wide discovery.
     * @returns Timestamped inventory bound to the authenticated account.
     * @throws If account discovery, owner parsing or inventory validation fails.
     */
    async discover(requested: string[]) {
      const account = await status()
      const owners = [
        ...new Set(requested.map((s) => githubOwner.parse(s).toLowerCase())),
      ]
      const gaps: string[] = []
      const found = new Map<string, GithubRepository>()
      for (const owner of owners.length ? owners : ['']) {
        const endpoint = owner ? 'orgs/' + owner + '/repos' : 'user/repos'
        try {
          const rows = (await rest().pages(endpoint)).map(parse)
          for (const item of rows) found.set(item.id, item)
        } catch (error) {
          if (!owner) throw error
          gaps.push(owner)
        }
      }
      return githubInventorySchema.parse({
        schemaVersion: 1,
        hostname: server,
        account,
        generated: new Date().toISOString(),
        owners,
        gaps,
        repositories: [...found.values()],
      })
    },
    /**
     * Compare a live repository with its saved immutable IDs and selection flags.
     * @param entry - Previously discovered repository.
     * @returns A promise resolving when the identity matches.
     * @throws If lookup fails or the selection has changed.
     */
    async verify(entry: GithubRepository) {
      const live = parse(
        (await rest().get('repos/' + repositoryName.parse(entry.name))).data,
      )
      if (
        live.id !== entry.id ||
        live.ownerId !== entry.ownerId ||
        live.branch !== entry.branch ||
        live.name !== entry.name ||
        live.archived !== entry.archived ||
        live.fork !== entry.fork ||
        live.disabled !== entry.disabled ||
        live.private !== entry.private
      )
        throw Error(
          'Repository changed since discovery. Refresh the inventory.',
        )
    },
    /**
     * List organization memberships visible to the account.
     * @returns Organization logins.
     * @throws If listing or response validation fails.
     */
    async organizations() {
      return z
        .array(login)
        .parse(await rest().pages('user/orgs'))
        .map((row) => row.login)
    },
    /**
     * Filter visible repository names by owner without regard to case.
     * @param owners - Organization or user filters, empty for all.
     * @returns Matching owner and repository names.
     * @throws If listing or name validation fails.
     */
    async repositories(owners: string[]) {
      const selected = new Set(owners.map((name) => name.toLowerCase()))
      const rows = z
        .array(z.object({ full_name: repositoryName }))
        .parse(await rest().pages('user/repos'))
      return rows
        .map((row) => row.full_name)
        .filter(
          (name) =>
            !selected.size ||
            selected.has(name.slice(0, name.indexOf('/')).toLowerCase()),
        )
    },
    withClone: cloneTransport(config, undefined, cache),
  }
}
