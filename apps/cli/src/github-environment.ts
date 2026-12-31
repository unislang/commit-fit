/** @file Keep host-specific GitHub credentials out of unrelated child processes. */

import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseEnv } from 'node:util'
import type { GitHubSettings } from '@commit-fit/domain'

const cloud = ['GH_TOKEN', 'GITHUB_TOKEN']
const enterprise = ['GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN']

/**
 * Prefer shell credentials to values in the optional local environment file.
 * @param config - File selection policy.
 * @param keys - Token variables in priority order.
 * @param env - Shell environment.
 * @returns The first nonempty credential if present.
 * @throws If a required file is unreadable.
 */
function readToken(
  config: GitHubSettings,
  keys: string[],
  env: NodeJS.ProcessEnv,
) {
  const fromShell = firstToken(keys, env)
  if (fromShell || config.envFile === false) return fromShell
  return fileToken(keys, config.envFile)
}

/**
 * Select the first nonblank token in configured order.
 * @param keys - Token variables in priority order.
 * @param vars - One environment source.
 * @returns Trimmed token or undefined.
 */
function firstToken(keys: string[], vars: NodeJS.ProcessEnv) {
  return keys.map((key) => vars[key]?.trim()).find(Boolean)
}

/**
 * Allow the default environment file to be absent.
 * @param envFile - Explicitly configured file, if any.
 * @param path - Resolved file location.
 * @returns Whether no file was requested and none exists.
 */
function skippable(envFile: string | undefined, path: string) {
  return !envFile && !existsSync(path)
}

/**
 * Read a token from the configured or default local environment file.
 * @param keys - Token variables in priority order.
 * @param envFile - Explicitly configured file, if any.
 * @returns The first nonempty credential if present.
 * @throws If a required file is unreadable.
 */
function fileToken(keys: string[], envFile: string | undefined) {
  const path = resolve(envFile ?? '.env')
  if (skippable(envFile, path)) return undefined
  return parseTokens(keys, path)
}

/**
 * Read a token from an environment file without loading other values.
 * @param keys - Token variables in priority order.
 * @param path - Resolved file location.
 * @returns The first nonempty credential if present.
 * @throws If the file is unreadable.
 */
function parseTokens(keys: string[], path: string) {
  try {
    return firstToken(keys, parseEnv(readFileSync(path, 'utf8')))
  } catch {
    throw Error(
      'Cannot read GitHub environment file. Check github.envFile or --env-file.',
    )
  }
}

/**
 * Copy an environment without any GitHub credential variable.
 * @param env - Environment to copy.
 * @param tokenEnv - Custom token variable, if configured.
 * @returns An independent environment free of tokens.
 */
function withoutSecrets(env: NodeJS.ProcessEnv, tokenEnv: string | undefined) {
  const secrets = new Set([...cloud, ...enterprise])
  if (tokenEnv) secrets.add(tokenEnv.toUpperCase())
  return Object.fromEntries(
    Object.entries(env).filter(([key]) => !secrets.has(key.toUpperCase())),
  )
}

/**
 * Tell GitHub's own hosts from GitHub Enterprise Server.
 * @param hostname - Configured GitHub host.
 * @returns Whether the host accepts cloud tokens.
 */
function isHosted(hostname: string) {
  return (
    hostname === 'github.com' ||
    hostname.endsWith('.ghe.com') ||
    hostname === 'github.localhost'
  )
}

/**
 * List the variables that may hold the token for a host.
 * @param tokenEnv - Custom token variable, if configured.
 * @param hosted - Whether the host accepts cloud tokens.
 * @returns Token variables in priority order.
 */
function tokenKeys(tokenEnv: string | undefined, hosted: boolean) {
  if (tokenEnv) return [tokenEnv]
  return hosted ? cloud : enterprise
}

/**
 * Reject a token that would corrupt a child environment.
 * @param token - Credential read from the shell or a file.
 * @returns The same token.
 * @throws If the token contains whitespace or a null character.
 */
function checked(token: string) {
  if (/[\s\0]/.test(token)) throw Error('Invalid GitHub token format')
  return token
}

/**
 * Accept a missing token unless token authentication is mandatory.
 * @param config - Authentication policy.
 * @param keys - Token variables that were searched.
 * @returns No variables to add.
 * @throws If the policy requires a token.
 */
function withoutToken(config: GitHubSettings, keys: string[]) {
  if (config.auth === 'token')
    throw Error(
      'Missing GitHub token. Set ' +
        keys.join(' or ') +
        ' in the shell or local environment file.',
    )
  return {}
}

/**
 * Bind the host-appropriate token to the variable that gh reads for that host.
 * @param config - Host and authentication policy.
 * @param env - Shell environment.
 * @returns The single credential variable, or none when no token is set.
 * @throws For unreadable files, invalid token format or missing required credentials.
 */
function tokenVariable(config: GitHubSettings, env: NodeJS.ProcessEnv) {
  const hosted = isHosted(config.hostname)
  const keys = tokenKeys(config.tokenEnv, hosted)
  const token = readToken(config, keys, env)
  if (!token) return withoutToken(config, keys)
  return { [hosted ? 'GH_TOKEN' : 'GH_ENTERPRISE_TOKEN']: checked(token) }
}

/**
 * Leave tokens out of browser logins and OAuth sessions.
 * @param config - Host and authentication policy.
 * @param interactive - Whether browser login must ignore tokens.
 * @param env - Shell environment.
 * @returns Credential variables for the child process.
 * @throws For unreadable files, invalid token format or missing required credentials.
 */
function credential(
  config: GitHubSettings,
  interactive: boolean,
  env: NodeJS.ProcessEnv,
) {
  if (interactive || config.auth === 'oauth') return {}
  return tokenVariable(config, env)
}

// Pass one host-appropriate token only to gh and the temporary Git clone.
// Never load dotenv values into the parent CLI, analysis, AI or replay environment.
/**
 * Create a child environment containing only the chosen GitHub credential.
 * @param config - Host and authentication policy.
 * @param interactive - Whether browser login must ignore tokens.
 * @param env - Environment to copy.
 * @returns An independent child environment.
 * @throws For unreadable files, invalid token format or missing required credentials.
 */
export function githubEnvironment(
  config: GitHubSettings,
  interactive = false,
  env: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  return {
    ...withoutSecrets(env, config.tokenEnv),
    ...credential(config, interactive, env),
  }
}
