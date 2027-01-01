/** @file Test the portfolio command and its manifest. */

import { afterAll, describe, it, vi, expect } from 'vitest'
import { parse } from '../program.fixtures.js'
import { resolve } from 'node:path'

describe('command.ts', async () => {
  const context = { repo: '.', out: 'out', settings: {} }
  const mocks = {
    publish: vi.fn(),
    read: vi.fn(),
    paths: vi.fn(() => context),
  }

  vi.doMock('../../portfolio-runner.js', () => ({
    publishPortfolio: mocks.publish,
  }))
  vi.doMock('../../json-file.js', () => ({ readJson: mocks.read }))
  vi.doMock('../../options.js', () => ({ paths: mocks.paths }))

  const { registerPortfolio } = await import('./command.js')

  afterAll(() => {
    vi.doUnmock('../../portfolio-runner.js')
    vi.doUnmock('../../json-file.js')
    vi.doUnmock('../../options.js')
    vi.resetModules()
  })

  describe('registerPortfolio', () => {
    it('should register only the portfolio command with the shared scan options', async () => {
      mocks.read.mockReturnValueOnce({
        repositories: [{ name: 'a/b', path: '.' }],
      })
      const cli = await parse(registerPortfolio, 'portfolio', 'repos.json')
      expect(cli.commands.map((command) => command.name())).toEqual([
        'portfolio',
      ])
      expect(cli.commands[0]?.description()).toBe(
        'Scan local repositories listed in a JSON manifest',
      )
      expect(cli.commands[0]?.options.map((option) => option.long)).toEqual([
        '--fail-on-health',
        '--provider',
        '--limit',
      ])
    })

    it('should resolve manifest paths from the manifest directory and publish them', async () => {
      mocks.read.mockReturnValueOnce({
        repositories: [{ name: 'local/widget', path: '../sample' }],
      })
      const cli = await parse(
        registerPortfolio,
        'portfolio',
        'list/repos.json',
        '--limit',
        '10',
      )
      expect(mocks.read).toHaveBeenCalledExactlyOnceWith('list/repos.json')
      expect(mocks.paths).toHaveBeenCalledExactlyOnceWith(cli)
      expect(mocks.publish).toHaveBeenCalledExactlyOnceWith(
        context,
        [{ name: 'local/widget', path: resolve('sample') }],
        { limit: 10 },
      )
    })

    it.each([
      ['an empty list', { repositories: [] }, /repositories/],
      [
        'an unqualified name',
        { repositories: [{ name: 'a', path: '.' }] },
        /name/,
      ],
      ['an empty path', { repositories: [{ name: 'a/b', path: '' }] }, /path/],
      [
        'an unknown key',
        { repositories: [{ name: 'a/b', path: '.' }], extra: 1 },
        /extra/,
      ],
    ])(
      'should reject a manifest with %s',
      async (_label, manifest, message) => {
        mocks.read.mockReturnValueOnce(manifest)
        await expect(
          parse(registerPortfolio, 'portfolio', 'repos.json'),
        ).rejects.toThrow(message)
        expect(mocks.read).toHaveBeenCalledExactlyOnceWith('repos.json')
        expect(mocks.publish).toHaveBeenCalledTimes(0)
      },
    )
  })
})
