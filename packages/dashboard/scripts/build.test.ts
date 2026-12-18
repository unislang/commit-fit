/** @file Test offline HTML asset bundling. */

import { test, expect, vi } from 'vitest'
const config = vi.hoisted(() => ({
  js: 'render()',
  template: '__APP_CSS____REPORT_JSON____APP_JS__',
  write: vi.fn(),
}))
vi.mock('esbuild', () => ({
  /**
   * Substitute the bundler in the asset test.
   * @returns Simulated build result.
   */
  build: () => Promise.resolve({ outputFiles: [{ text: config.js }] }),
}))
vi.mock('node:fs', () => ({
  /**
   * Resolve template or asset fixture contents.
   * @param path - Requested filename.
   * @returns Fixture contents.
   */
  readFileSync: (path: string) =>
    path.endsWith('.css') ? 'style' : config.template,
  mkdirSync: vi.fn(),
  writeFileSync: config.write,
}))
test('inlines assets and rejects unsafe or malformed templates', async () => {
  await import('./build.js')
  expect(config.write).toHaveBeenCalledWith(
    'dist/dashboard.html',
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
})
