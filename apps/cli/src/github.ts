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

const identityFields = [
  'id',
  'ownerId',
  'branch',
  'name',
  'archived',
  'fork',
  'disabled',
  'private',
] as const

/**
 * Prefer a configured token to the credential stored by GitHub CLI.
 * @param config - Validated GitHub options.
 * @returns Untrimmed token text, empty when no credential exists.
 * @throws For unreadable files, invalid token format or missing required credentials.
 */
function readToken(config: GitHubSettings) {
  const env = githubEnvironment(config)
  return (
    env.GH_TOKEN ??
    env.GH_ENTERPRISE_TOKEN ??
    spawnSync(
      config.executable,
      ['auth', 'token', '--hostname', config.hostname],
      { env, encoding: 'utf8', windowsHide: true },
    ).stdout
  )
}

/**
 * Resolve the credential for REST reads on the configured host.
 * @param config - Validated GitHub options.
 * @returns Trimmed token.
 * @throws If neither a configured token nor a stored credential is available.
 */
function accessToken(config: GitHubSettings) {
  const token = readToken(config)
  if (!token || !token.trim())
    throw Error('GitHub access requires a token or GitHub CLI login')
  return token.trim()
}

/**
 * Name the listing of one organization or of everything the account can see.
 * @param owner - Organization login, empty for account-wide discovery.
 * @returns Relative list endpoint.
 */
function listing(owner: string) {
  return owner ? 'orgs/' + owner + '/repos' : 'user/repos'
}

/**
 * Tolerate a failed listing only for a named organization.
 * @param owner - Organization login, empty for account-wide discovery.
 * @param error - Listing failure.
 * @returns The organization to record as a visibility gap.
 * @throws The original failure for account-wide discovery.
 */
function gapOwner(owner: string, error: unknown) {
  if (!owner) throw error
  return owner
}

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
    session ??= githubRest(config, accessToken(config), undefined, cache)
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
  /**
   * Download the dependency graph only when the policy requests it.
   * @param repo - Validated owner and repository.
   * @returns The SBOM with its provenance, or undefined when not requested.
   * @throws For missing credentials or a failed export.
   */
  async function sbom(repo: string) {
    return config.sbom ? downloadSbom(rest(), repo, server) : undefined
  }
  /**
   * Compare secret dates only when the policy requests it.
   * @param repo - Validated owner and repository.
   * @returns Timestamped comparisons, or undefined when not requested.
   * @throws For missing credentials.
   */
  async function keyDates(repo: string) {
    return config.compareSecrets ? downloadKeyDates(rest(), repo) : undefined
  }
  /**
   * Add one owner's repositories by ID, or note the organization as a gap.
   * @param owner - Organization login, empty for account-wide discovery.
   * @param found - Repositories by ID, extended in place.
   * @param gaps - Organizations that could not be listed, extended in place.
   * @returns A promise resolving when the owner has been processed.
   * @throws If account-wide discovery fails.
   */
  async function collect(
    owner: string,
    found: Map<string, GithubRepository>,
    gaps: string[],
  ) {
    try {
      const rows = (await rest().pages(listing(owner))).map(parse)
      for (const item of rows) found.set(item.id, item)
    } catch (error) {
      gaps.push(gapOwner(owner, error))
    }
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
      return { sbom: await sbom(repo), comparison: await keyDates(repo) }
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
      for (const owner of owners.length ? owners : [''])
        await collect(owner, found, gaps)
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
      if (identityFields.some((field) => live[field] !== entry[field]))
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
