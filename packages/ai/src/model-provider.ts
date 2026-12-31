/** @file Adapt OpenAI-compatible local inference services to the AI SDK. */

import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { presets, type ReviewOptions } from '@commit-fit/domain'
import type { LanguageModelV3 } from '@ai-sdk/provider'

export type ModelFactory = (
  options: ReviewOptions & { model: string },
) => LanguageModelV3

/**
 * Choose the explicit endpoint or the provider's preset.
 * @param options - Provider name and optional endpoint.
 * @returns API base URL text.
 * @throws For a provider without an endpoint.
 */
function baseUrl(options: ReviewOptions) {
  const base = options.url ?? presets.get(options.provider)
  if (!base)
    throw Error(
      'No endpoint for ' +
        options.provider +
        '. Set --url or configure a profile.',
    )
  return base
}
/**
 * Parse the selected endpoint as a plain base URL.
 * @param options - Provider name and optional endpoint.
 * @returns Endpoint without credentials, query or fragment.
 * @throws For an invalid URL or one that carries extra parts.
 */
function plainEndpoint(options: ReviewOptions) {
  const endpoint = new URL(baseUrl(options))
  const extras = [
    endpoint.username,
    endpoint.password,
    endpoint.search,
    endpoint.hash,
  ]
  if (extras.some(Boolean))
    throw Error(
      'Use a plain API base URL without credentials, query or fragment',
    )
  return endpoint
}
/**
 * Decide whether requests may be sent to an endpoint.
 * @param endpoint - Parsed API base URL.
 * @param local - Whether the endpoint is a loopback host.
 * @param allowRemote - Explicit permission to contact a remote host.
 * @returns True for loopback HTTP(S) and for permitted remote HTTPS.
 */
function trusted(
  endpoint: URL,
  local: boolean,
  allowRemote: boolean | undefined,
) {
  if (local) return ['http:', 'https:'].includes(endpoint.protocol)
  return allowRemote === true && endpoint.protocol === 'https:'
}
/**
 * Read the API key from a named environment variable.
 * @param keyEnv - Name of the credential environment variable.
 * @returns API key.
 * @throws If the variable is empty or unset.
 */
function namedKey(keyEnv: string) {
  const apiKey = process.env[keyEnv]
  if (!apiKey) throw Error('Missing credential environment variable ' + keyEnv)
  return apiKey
}
/**
 * Read the API key from the named variable, or the default one for loopback hosts.
 * @param keyEnv - Optional name of the credential environment variable.
 * @param local - Whether the endpoint is a loopback host.
 * @returns API key, or undefined when none is configured.
 */
function credential(keyEnv: string | undefined, local: boolean) {
  if (keyEnv) return namedKey(keyEnv)
  return local ? process.env.COMMIT_FIT_KEY : undefined
}
/**
 * Validate the trust boundary before constructing a chat model.
 * @param options - Provider, endpoint, model ID, key variable and explicit remote permission.
 * @returns A chat model bound to the selected endpoint.
 * @throws For invalid URLs, unauthorized remote connections or missing credentials.
 */
export const compatibleModel: ModelFactory = (options) => {
  const endpoint = plainEndpoint(options)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)
  if (!trusted(endpoint, local, options.allowRemote))
    throw Error(
      'Expected a loopback HTTP(S) endpoint. Remote HTTPS requires --allow-remote.',
    )
  const apiKey = credential(options.keyEnv, local)
  const client = createOpenAICompatible({
    name: options.provider,
    baseURL: endpoint.href,
    ...(apiKey ? { apiKey } : {}),
    /**
     * Send inference requests without forwarding credentials through redirects.
     * @param url - Model request URL.
     * @param init - Fetch options from the provider.
     * @returns The endpoint response.
     * @throws On a redirect or transport failure.
     */
    fetch: (url, init) => fetch(url, { ...init, redirect: 'error' }),
  })
  return client.chatModel(options.model)
}
