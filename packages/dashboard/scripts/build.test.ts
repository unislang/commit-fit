/** @file Test offline HTML asset bundling. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'

describe('build.ts', () => {
  const config = {
    js: 'render()',
    worker: 'worker()',
    template:
      '__LICENSE_TEXT____VENDOR_NOTICES____APP_CSS____REPORT_JSON____APP_JS__',
    write: vi.fn(),
  }

  vi.doMock('esbuild', () => ({
    /**
     * Substitute the bundler in the asset test.
     * @param options - Presence of worker define identifies the app build.
     * @returns Simulated build result.
     */
    build: (options: { define?: unknown }) =>
      Promise.resolve({
        metafile: { inputs: {} },
        outputFiles: [{ text: options.define ? config.js : config.worker }],
      }),
  }))

  vi.doMock('node:fs', () => ({
    /**
     * Resolve template or asset fixture contents.
     * @param path - Requested filename.
     * @returns Fixture contents.
     */
    readFileSync: (path: string) =>
      path.endsWith('.css')
        ? 'style'
        : path.endsWith('LICENSE')
          ? '<terms>'
          : config.template,
    mkdirSync: vi.fn(),
    writeFileSync: config.write,
  }))

  afterAll(() => {
    vi.doUnmock('esbuild')
    vi.doUnmock('node:fs')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('build', () => {
    it('should inline assets and rejects unsafe or malformed templates', async () => {
      await import('./build.js')
      expect(config.write).toHaveBeenCalledTimes(2)
      expect(config.write).toHaveBeenCalledWith(
        'dist/dashboard.html',
        Buffer.from('<terms>').toString('base64') +
          'style__REPORT_JSON__render()',
      )
      config.template = ''
      vi.resetModules()
      await expect(import('./build.js')).rejects.toThrow('placeholder')
      for (const js of ['', '</script>']) {
        config.js = js
        vi.resetModules()
        await expect(import('./build.js')).rejects.toThrow('bundle')
      }
      config.worker = ''
      vi.resetModules()
      await expect(import('./build.js')).rejects.toThrow('worker bundle')
    })
  })
})
