/** @file Verify command dispatch and early rejection without Git or disk access. */
import {
  afterAll,
  describe,
  it,
  beforeEach,
  afterEach,
  expect,
  vi,
} from 'vitest'
import { Command } from 'commander'
import { LogLevel } from '../logger.js'

describe('impact.ts', async () => {
  const inspect = vi.fn(() => ({ files: [], parents: [] }))

  vi.doMock('../options.js', () => ({
    paths: vi.fn(() => ({ repo: '.', settings: { analysis: {} } })),
  }))

  vi.doMock('@commit-fit/git', () => ({
    repository: vi.fn(() => ({ head: 'abc', inspect, tree: vi.fn(() => []) })),
  }))

  vi.doMock('@commit-fit/analysis', () => ({
    importGraph: vi.fn(() => ({})),
    patchReader: vi.fn(() => ({ result: vi.fn(() => ({ files: [] })) })),
    changeImpact: vi.fn(() => ({ modules: [], tests: [] })),
  }))

  const { registerImpact } = await import('./impact.js')

  afterAll(() => {
    vi.doUnmock('../options.js')
    vi.doUnmock('@commit-fit/git')
    vi.doUnmock('@commit-fit/analysis')
    vi.resetModules()
  })

  let cli: Command

  const diagnostics = { log: vi.fn() }

  const writer = { write: vi.fn(), json: vi.fn() }

  beforeEach(() => {
    vi.clearAllMocks()
    cli = new Command()
    registerImpact(cli, diagnostics, writer)
  })

  afterEach(vi.restoreAllMocks)

  describe('registerImpact', () => {
    it('should publish exactly one structured result for the pinned revision', async () => {
      await cli.parseAsync(['impact', '--json'], { from: 'user' })
      expect(inspect).toHaveBeenCalledExactlyOnceWith('abc', false)
      expect(writer.json).toHaveBeenCalledExactlyOnceWith({
        id: 'abc',
        base: null,
        coverageCommit: null,
        modules: [],
        tests: [],
      })
      expect(writer.write).toHaveBeenCalledTimes(0)
      expect(diagnostics.log).toHaveBeenCalledExactlyOnceWith(
        LogLevel.Debug,
        'Impact analysis complete',
        { command: 'impact', commit: 'abc', modules: 0, tests: 0 },
      )
    })
    it.each([
      ['--coverage', 'missing'],
      ['--coverage-commit', 'bad'],
    ])('should reject incomplete provenance for %s', async (flag, value) => {
      await expect(
        cli.parseAsync(['impact', flag, value], { from: 'user' }),
      ).rejects.toThrow('Pair --coverage')
      expect(writer.json).toHaveBeenCalledTimes(0)
      expect(writer.write).toHaveBeenCalledTimes(0)
      expect(diagnostics.log).toHaveBeenCalledTimes(0)
    })
  })
})
