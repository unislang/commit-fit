/** @file Adapt OpenAI-compatible local inference services to the AI SDK. */

import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { presets, type ReviewOptions } from '@commit-fit/domain'
import type { wrapLanguageModel } from 'ai'

export type ModelFactory = (
  options: ReviewOptions & { model: string },
) => Parameters<typeof wrapLanguageModel>[0]['model']
/**
 * Validate the trust boundary before constructing a chat model.
 * @param options - Provider, endpoint, model ID, key variable and explicit remote permission.
 * @returns A chat model bound to the selected endpoint.
 * @throws For invalid URLs, unauthorized remote connections or missing credentials.
 */
export const compatibleModel: ModelFactory = ({
  provider,
  url,
  model,
  keyEnv,
  allowRemote,
}) => {
  const base = url ?? presets.get(provider)
  if (!base)
    throw Error(
      'No endpoint for ' + provider + '. Set --url or configure a profile.',
    )
  const endpoint = new URL(base)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)
  if (
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash
  )
    throw Error(
      'Use a plain API base URL without credentials, query or fragment',
    )
  if (
    !(local && ['http:', 'https:'].includes(endpoint.protocol)) &&
    !(allowRemote && endpoint.protocol === 'https:')
  )
    throw Error(
      'Expected a loopback HTTP(S) endpoint. Remote HTTPS requires --allow-remote.',
    )
  const apiKey = keyEnv
    ? process.env[keyEnv]
    : local
      ? process.env.COMMIT_FIT_KEY
      : undefined
  if (keyEnv && !apiKey)
    throw Error('Missing credential environment variable ' + keyEnv)
  const client = createOpenAICompatible({
    name: provider,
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
  return client.chatModel(model)
}
