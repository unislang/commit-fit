/** @file Keep host-specific GitHub credentials out of unrelated child processes. */

import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseEnv } from 'node:util'
import type { Settings } from '@commit-fit/domain'

type Connection = Settings['github']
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
function readToken(config: Connection, keys: string[], env: NodeJS.ProcessEnv) {
  /**
   * Select the first nonblank token in configured order.
   * @param vars - One environment source.
   * @returns Trimmed token or undefined.
   */
  const lookup = (vars: NodeJS.ProcessEnv) =>
    keys.map((key) => vars[key]?.trim()).find(Boolean)
  const fromShell = lookup(env)
  if (fromShell || config.envFile === false) return fromShell
  const path = resolve(config.envFile ?? '.env')
  if (!config.envFile && !existsSync(path)) return undefined
  try {
    return lookup(parseEnv(readFileSync(path, 'utf8')))
  } catch {
    throw Error(
      'Cannot read GitHub environment file. Check github.envFile or --env-file.',
    )
  }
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
  config: Connection,
  interactive = false,
  env: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const { hostname, tokenEnv, auth } = config
  const secrets = new Set([...cloud, ...enterprise])
  if (tokenEnv) secrets.add(tokenEnv.toUpperCase())
  const child = Object.fromEntries(
    Object.entries(env).filter(([key]) => !secrets.has(key.toUpperCase())),
  )
  if (interactive || auth === 'oauth') return child
  const hosted =
    hostname === 'github.com' ||
    hostname.endsWith('.ghe.com') ||
    hostname === 'github.localhost'
  const keys = tokenEnv ? [tokenEnv] : hosted ? cloud : enterprise
  const token = readToken(config, keys, env)
  if (token) {
    if (/[\s\0]/.test(token)) throw Error('Invalid GitHub token format')
    child[hosted ? 'GH_TOKEN' : 'GH_ENTERPRISE_TOKEN'] = token
  } else if (auth === 'token') {
    throw Error(
      'Missing GitHub token. Set ' +
        keys.join(' or ') +
        ' in the shell or local environment file.',
    )
  }
  return child
}
