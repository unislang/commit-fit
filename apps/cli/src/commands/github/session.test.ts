/** @file Test the connection, client and inventory shared by the GitHub subcommands. */

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  it,
  vi,
  expect,
} from 'vitest'
import { resolve } from 'node:path'
import { defaults } from '@commit-fit/domain'
import { inventory, program } from './session.fixtures.js'

describe('session.ts', async () => {
  const exitCode = process.exitCode
  const custom = {
    ...defaults,
    github: { ...defaults.github, tokenEnv: 'DEMO_KEY', organizations: ['b'] },
  }
  const client = { discover: vi.fn(() => Promise.resolve(inventory)) }
  const mocks = {
    github: vi.fn(() => client),
    paths: vi.fn(() => ({ settings: defaults, out: 'out' })),
    save: vi.fn(),
  }

  vi.doMock('../../github.js', () => ({ github: mocks.github }))
  vi.doMock('../../options.js', () => ({ paths: mocks.paths }))
  vi.doMock('../../report-store.js', () => ({ save: mocks.save }))

  const { api, connection, discover } = await import('./session.js')

  beforeEach(() => {
    mocks.paths.mockReturnValue({ settings: defaults, out: 'out' })
  })

  afterEach(() => {
    process.exitCode = exitCode
  })

  afterAll(() => {
    vi.doUnmock('../../github.js')
    vi.doUnmock('../../options.js')
    vi.doUnmock('../../report-store.js')
    vi.resetModules()
  })

  describe('connection', () => {
    it('should return the configured connection without group options', () => {
      const context = program()
      expect(connection(context)).toEqual(defaults.github)
      expect(mocks.paths).toHaveBeenCalledExactlyOnceWith(context.cli)
    })

    it('should apply the host and token file options of the group', () => {
      const context = program()
      context.group.setOptionValue('hostname', 'example.org')
      context.group.setOptionValue('envFile', '.env')
      expect(connection(context)).toEqual({
        ...defaults.github,
        hostname: 'example.org',
        envFile: '.env',
      })
    })

    it('should keep a custom token variable on its configured host', () => {
      mocks.paths.mockReturnValue({ settings: custom, out: 'out' })
      const context = program()
      context.group.setOptionValue('hostname', defaults.github.hostname)
      expect(connection(context)).toEqual(custom.github)
    })

    it('should reject a host change with a custom token variable', () => {
      mocks.paths.mockReturnValue({ settings: custom, out: 'out' })
      const context = program()
      context.group.setOptionValue('hostname', 'example.org')
      expect(() => connection(context)).toThrow(
        'Set github.hostname in the same config as github.tokenEnv',
      )
      expect(mocks.paths).toHaveBeenCalledExactlyOnceWith(context.cli)
      expect(mocks.github).toHaveBeenCalledTimes(0)
    })

    it('should reject an invalid group option', () => {
      const context = program()
      context.group.setOptionValue('hostname', '')
      expect(() => connection(context)).toThrow(/hostname/)
      expect(mocks.paths).toHaveBeenCalledExactlyOnceWith(context.cli)
      expect(mocks.github).toHaveBeenCalledTimes(0)
    })
  })

  describe('api', () => {
    it('should construct a client from the connection and cache settings', () => {
      const context = program()
      expect(api(context)).toBe(client)
      expect(mocks.github).toHaveBeenCalledExactlyOnceWith(
        defaults.github,
        defaults.cache,
      )
    })
  })

  describe('discover', () => {
    it('should save and print the inventory of the configured organizations', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      mocks.paths.mockReturnValue({ settings: custom, out: 'out' })
      await expect(discover(program())).resolves.toBe(inventory)
      expect(mocks.github).toHaveBeenCalledTimes(1)
      expect(client.discover).toHaveBeenCalledExactlyOnceWith(['b'])
      expect(mocks.save).toHaveBeenCalledExactlyOnceWith(
        'out',
        'github-inventory.json',
        JSON.stringify(inventory, null, 2),
      )
      expect(log).toHaveBeenCalledExactlyOnceWith(
        resolve('out', 'github-inventory.json'),
      )
      expect(process.exitCode).toBe(exitCode)
    })

    it('should discover the named owners through a shared client', async () => {
      vi.spyOn(console, 'log').mockImplementation(() => {})
      const shared = { discover: vi.fn(() => Promise.resolve(inventory)) }
      await expect(discover(program(), ['a'], shared)).resolves.toBe(inventory)
      expect(shared.discover).toHaveBeenCalledExactlyOnceWith(['a'])
      expect(client.discover).toHaveBeenCalledTimes(0)
      expect(mocks.github).toHaveBeenCalledTimes(0)
    })

    it('should report owners that could not be listed and fail the invocation', async () => {
      vi.spyOn(console, 'log').mockImplementation(() => {})
      const error = vi.spyOn(console, 'error').mockImplementation(() => {})
      const partial = { ...inventory, gaps: ['missing', 'hidden'] }
      client.discover.mockResolvedValueOnce(partial)
      await expect(discover(program())).resolves.toBe(partial)
      expect(error).toHaveBeenCalledTimes(1)
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining(
          'Unable to list organizations · missing, hidden',
        ),
      )
      expect(process.exitCode).toBe(1)
    })
  })
})
