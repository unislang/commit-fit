/** @file Test GitHub identity, session sharing and partial discovery. */

import { expect, test, vi, afterEach } from 'vitest'
import { githubSchema } from '@commit-fit/domain'
import { github } from './github.js'
import { downloadSbom, downloadKeyDates } from './github-metadata.js'
const invoke = vi.hoisted(() => vi.fn())
vi.mock('node:child_process', () => ({ spawnSync: invoke }))
vi.mock('./github-metadata.js', () => ({
  downloadSbom: vi.fn(),
  downloadKeyDates: vi.fn(),
}))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  invoke.mockReset()
})
const config = githubSchema.parse({ auth: 'oauth', retries: 0 })
test('browser OAuth and paginated discovery share the credential without printing it', async () => {
  const api = github(config)
  invoke.mockReturnValue({ status: 0, stdout: 'oauth-test\n' })
  api.login()
  expect(invoke.mock.calls[0]?.[1]).toContain('--web')
  const repos = [
    { full_name: 'Lab/App' },
    { full_name: 'ops/App' },
    { full_name: 'else/App' },
  ]
  const http = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ login: 'octo' }))
    .mockResolvedValueOnce(Response.json([{ login: 'lab' }]))
    .mockResolvedValueOnce(Response.json(repos))
    .mockResolvedValueOnce(Response.json(repos))
  vi.stubGlobal('fetch', http)
  expect(await api.status()).toBe('octo')
  expect(await api.organizations()).toEqual(['lab'])
  expect(await api.repositories([])).toHaveLength(3)
  expect(await api.repositories(['lab', 'ops'])).toEqual(['Lab/App', 'ops/App'])
  expect(invoke).toHaveBeenCalledTimes(2)
  invoke.mockReturnValue({ status: 1 })
  expect(() => {
    api.login()
  }).toThrow('login failed')
  await expect(github(config).status()).rejects.toThrow('requires')
  expect(() => githubSchema.parse({ hostname: 'token@host/path' })).toThrow()
})
test('skips disabled downloads and uses the configured token for optional metadata', async () => {
  expect(await github(config).metadata('one/two')).toEqual({})
  vi.stubEnv('TEST_DEMO_TOKEN', 'demo')
  const api = github({
    ...config,
    sbom: true,
    compareSecrets: true,
    auth: 'token',
    tokenEnv: 'TEST_DEMO_TOKEN',
  })
  await api.metadata('one/two')
  expect(invoke).not.toHaveBeenCalled()
  expect(downloadSbom).toHaveBeenCalledWith(
    expect.anything(),
    'one/two',
    'github.com',
  )
  expect(downloadKeyDates).toHaveBeenCalledWith(
    vi.mocked(downloadSbom).mock.calls[0]?.[0],
    'one/two',
  )
  invoke.mockReturnValue({ stdout: 'demo' })
  await github({ ...config, sbom: true }).metadata('one/two')
  await github({ ...config, compareSecrets: true }).metadata('one/two')
  expect(downloadSbom).toHaveBeenCalledTimes(2)
  expect(downloadKeyDates).toHaveBeenCalledTimes(2)
})
test('validates remote identity, deduplicates inventory and preserves visibility gaps', async () => {
  const api = github(config)
  invoke.mockReturnValue({ stdout: 'demo' })
  const repo = {
    id: 'R1',
    ownerId: 'O1',
    name: 'one/app',
    branch: 'main',
    private: true,
    archived: false,
    disabled: false,
    fork: false,
  }

  const row = {
    ...repo,
    node_id: repo.id,
    owner: { node_id: repo.ownerId },
    full_name: repo.name,
    default_branch: repo.branch,
  }
  const user = { login: 'alice' }
  const http = vi
    .fn()
    .mockResolvedValueOnce(Response.json(user))
    .mockResolvedValueOnce(Response.json([row, row]))
    .mockResolvedValueOnce(
      Response.json({ message: 'forbidden' }, { status: 403 }),
    )
    .mockResolvedValueOnce(Response.json([row]))
    .mockResolvedValueOnce(
      Response.json({ message: 'unauthorized' }, { status: 401 }),
    )
    .mockImplementation(() => Promise.resolve(Response.json(row)))
  vi.stubGlobal('fetch', http)
  const inventory = await api.discover(['ONE', 'one', 'two'])
  expect(await api.status()).toBe('alice')
  expect(http).toHaveBeenCalledTimes(3)
  expect(inventory.repositories).toEqual([repo])
  expect(inventory.gaps).toEqual(['two'])
  expect(http.mock.calls[2]?.[0]).toContain(
    'orgs/two/repos?per_page=100&page=1',
  )
  expect((await api.discover([])).repositories).toHaveLength(1)
  await expect(api.discover([])).rejects.toThrow('HTTP 401')
  await api.verify(repo)
  for (const change of [
    { id: 'R2' },
    { ownerId: 'O2' },
    { name: 'one/b' },
    { branch: 'next' },
    { archived: true },
    { disabled: true },
    { private: false },
    { fork: true },
  ]) {
    await expect(api.verify({ ...repo, ...change })).rejects.toThrow('Refresh')
  }
})
