/** @file Test offline demonstration generation. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'

describe('generate-demo.ts', () => {
  const write = vi.fn()

  vi.doMock('node:fs', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    writeFileSync: write,
  }))

  afterAll(() => {
    vi.doUnmock('node:fs')
    vi.resetModules()
  })

  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
  })

  afterEach(vi.restoreAllMocks)

  describe('normalizeLineEndings', () => {
    it('should preserve whitespace in the template parser character class', async () => {
      const { normalizeLineEndings } = await import('./generate-demo.js')
      const characterClass = '[ \t\r\n]'
      expect(normalizeLineEndings(characterClass)).toBe('[ \t\n]')
    })
  })
  describe('required', () => {
    it('should generate a synthetic report with both range charts', async () => {
      const { required } = await import('./generate-demo.js')
      expect(write).toHaveBeenCalledExactlyOnceWith(
        'examples/demo.html',
        expect.stringContaining('Files changed per commit'),
      )
      expect(write).toHaveBeenCalledExactlyOnceWith(
        'examples/demo.html',
        expect.stringContaining('Lines changed per commit'),
      )
      expect(write).toHaveBeenCalledExactlyOnceWith(
        'examples/demo.html',
        expect.not.stringContaining('\r'),
      )
      expect(() => {
        required(undefined)
      }).toThrow('Invalid sample')
    })
  })
})
