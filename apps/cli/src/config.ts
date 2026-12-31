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
  return validate(readJson(file), file)
}

/**
 * Decode a UTF-8 JSON document with an optional byte order mark.
 * @param file - Configuration path.
 * @returns Unvalidated JSON data.
 * @throws If the file cannot be read or parsed.
 */
function readJson(file: string): unknown {
  const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
  try {
    return JSON.parse(raw)
  } catch {
    throw Error('Invalid JSON in ' + file)
  }
}

/**
 * Apply schema defaults and name every invalid setting.
 * @param value - Unvalidated JSON data.
 * @param file - Configuration path shown in the error.
 * @returns Settings ready for command execution.
 * @throws If the document does not match the settings schema.
 */
function validate(value: unknown, file: string): Settings {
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
 * Pick the provider from flags, then the environment, then the settings.
 * @param settings - Workspace settings.
 * @param flags - Explicit review overrides.
 * @param env - Process variables used for inference.
 * @returns Name of the selected provider.
 */
function selectProvider(
  settings: Settings,
  flags: Partial<ReviewOptions>,
  env: NodeJS.ProcessEnv,
) {
  return flags.provider ?? env.COMMIT_FIT_PROVIDER ?? settings.provider
}

/**
 * Take the highest-priority value that was supplied, even an empty one.
 * @param values - Candidates in priority order.
 * @returns The first defined value, or undefined when none was supplied.
 */
function firstDefined(...values: (string | undefined)[]) {
  return values.find((value) => value !== undefined)
}

/**
 * Insist on a model ID for a provider that performs inference.
 * @param model - Resolved model ID, if any.
 * @returns The model ID.
 * @throws If the selected provider has no model ID.
 */
function requireModel(model: string | undefined) {
  if (!model?.trim())
    throw Error('Choose a model via --model, COMMIT_FIT_MODEL or a profile')
  return model
}

/**
 * Resolve the model connection from flags, then the environment, then the profile.
 * @param profile - Named profile of the selected provider, if configured.
 * @param flags - Explicit review overrides.
 * @param env - Process variables used for inference.
 * @returns Model ID with its optional endpoint and credential variable.
 * @throws If no source supplies a model ID.
 */
function connection(
  profile: Partial<ReviewOptions> | undefined,
  flags: Partial<ReviewOptions>,
  env: NodeJS.ProcessEnv,
) {
  const { model, url, keyEnv } = profile ?? {}
  return {
    model: requireModel(firstDefined(flags.model, env.COMMIT_FIT_MODEL, model)),
    url: firstDefined(flags.url, env.COMMIT_FIT_URL, url),
    keyEnv: firstDefined(flags.keyEnv, env.COMMIT_FIT_KEY_ENV, keyEnv),
  }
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
  const provider = selectProvider(settings, flags, env)
  if (provider === 'offline') return { provider }
  const profile = settings.providers[provider]
  return {
    ...profile,
    provider,
    ...connection(profile, flags, env),
    allowRemote: flags.allowRemote === true,
  }
}
