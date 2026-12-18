/** @file Resolve validated settings and model profiles at the CLI boundary. */

import { readFileSync } from 'node:fs'
import {
  settingsSchema,
  type Settings,
  type ReviewOptions,
} from '@commit-fit/domain'

/**
 * Read an optional UTF-8 JSON configuration and apply schema defaults.
 * @param file - Configuration path, defaulting to COMMIT_FIT_CONFIG.
 * @returns Settings ready for command execution.
 * @throws If the file cannot be read, parsed or validated.
 */
export function loadSettings(file = process.env.COMMIT_FIT_CONFIG): Settings {
  if (!file) return settingsSchema.parse({})
  const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw Error('Invalid JSON in ' + file)
  }
  const parsed = settingsSchema.safeParse(value)
  if (!parsed.success)
    throw Error(
      'Invalid config ' +
        file +
        ' at ' +
        parsed.error.issues
          .map((issue) => issue.path.join('.') + ' ' + issue.message)
          .join(', '),
    )
  return parsed.data
}

/**
 * Resolve flags before environment values and named profile settings.
 * @param settings - Workspace settings.
 * @param flags - Explicit review overrides.
 * @param env - Process variables used for inference.
 * @returns Offline mode or the selected model connection.
 * @throws If the selected provider has no model ID.
 */
export function resolveReview(
  settings: Settings,
  flags: Partial<ReviewOptions>,
  env: NodeJS.ProcessEnv = process.env,
): ReviewOptions {
  const provider =
    flags.provider ?? env.COMMIT_FIT_PROVIDER ?? settings.provider
  if (provider === 'offline') return { provider }
  const profile = settings.providers[provider]
  const model = flags.model ?? env.COMMIT_FIT_MODEL ?? profile?.model
  const url = flags.url ?? env.COMMIT_FIT_URL ?? profile?.url
  const keyEnv = flags.keyEnv ?? env.COMMIT_FIT_KEY_ENV ?? profile?.keyEnv
  if (!model?.trim())
    throw Error('Choose a model via --model, COMMIT_FIT_MODEL or a profile')
  return {
    ...profile,
    provider,
    model,
    url,
    keyEnv,
    allowRemote: flags.allowRemote === true,
  }
}
