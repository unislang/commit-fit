/** @file Test standalone bundling and an allowlisted release manifest. */
import { test, expect, vi } from 'vitest'
import { build } from 'esbuild'
import { copyFileSync, chmodSync, writeFileSync } from 'node:fs'
vi.mock('esbuild', () => ({
  build: vi.fn().mockResolvedValue({
    metafile: {
      inputs: {},
      outputs: { 'dist/index.js': {}, 'dist/chunk-one.js': {} },
    },
  }),
}))
vi.mock('node:fs', () => ({
  readFileSync: vi.fn((path: string | URL) =>
    typeof path === 'string'
      ? JSON.stringify({
          name: 'commit-fit',
          version: '1.0.0',
          type: 'module',
          author: 'Robert Lindley',
          description: 'History',
          keywords: ['git'],
          license: 'SEE LICENSE IN LICENSE',
          repository: { type: 'git', url: 'example' },
          engines: { node: '>=22.13' },
          bin: { 'commit-fit': './dist/index.js' },
          dependencies: {
            '@mastra/core': '^1.0.0',
            ai: '^6.0.0',
            '@ai-sdk/openai-compatible': '^2.0.0',
          },
          private: true,
        })
      : 'Notices',
  ),
  mkdirSync: vi.fn(),
  copyFileSync: vi.fn(),
  chmodSync: vi.fn(),
  writeFileSync: vi.fn(),
}))
test('bundles offline tools, leaves AI optional and excludes developer files', async () => {
  await import('./build.js')
  expect(build).toHaveBeenCalledWith(
    expect.objectContaining({
      external: ['@mastra/core', '@ai-sdk/openai-compatible', 'ai'],
      splitting: true,
      bundle: true,
    }),
  )
  expect(copyFileSync).toHaveBeenCalledWith(
    expect.any(URL),
    'dist/dashboard.html',
  )
  expect(chmodSync).toHaveBeenCalledWith('dist/index.js', 0o755)
  const manifest = vi.mocked(writeFileSync).mock.calls.at(-1)?.[1]
  expect(manifest).toContain('dist/chunk-one.js')
  expect(manifest).toContain('optionalDependencies')
  expect(manifest).not.toMatch(/workspace:|private|devDependencies|postinstall/)
})
