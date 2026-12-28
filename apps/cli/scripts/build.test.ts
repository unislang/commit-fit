/** @file Test standalone bundling and an allowlisted release manifest. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'

describe('build.ts', async () => {
  vi.doMock('esbuild', () => ({
    build: vi.fn().mockResolvedValue({
      metafile: {
        inputs: {},
        outputs: { 'dist/index.js': {}, 'dist/chunk-one.js': {} },
      },
    }),
  }))

  vi.doMock('node:fs', () => ({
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
    // Grammar packages publish their terms in a license file.
    readdirSync: vi.fn(() => [
      {
        name: 'LICENSE',
        /**
         * Report the entry as a regular file.
         * @returns True.
         */
        isFile: () => true,
      },
    ]),
    mkdirSync: vi.fn(),
    copyFileSync: vi.fn(),
    chmodSync: vi.fn(),
    writeFileSync: vi.fn(),
  }))

  const { build } = await import('esbuild')

  const { copyFileSync, chmodSync, writeFileSync } = await import('node:fs')

  afterAll(() => {
    vi.doUnmock('esbuild')
    vi.doUnmock('node:fs')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('build', () => {
    it('should bundle offline tools, leave AI optional and exclude developer files', async () => {
      await import('./build.js')
      expect(build).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          external: ['@mastra/core', '@ai-sdk/openai-compatible', 'ai'],
          splitting: true,
          bundle: true,
        }),
      )
      expect(copyFileSync).toHaveBeenCalledTimes(14)
      expect(copyFileSync).toHaveBeenCalledWith(
        expect.stringMatching(/web-tree-sitter[\\/]web-tree-sitter\.wasm$/),
        'dist/web-tree-sitter.wasm',
      )
      expect(copyFileSync).toHaveBeenCalledWith(
        expect.stringMatching(
          /tree-sitter-python[\\/]tree-sitter-python\.wasm$/,
        ),
        'dist/tree-sitter-python.wasm',
      )
      expect(copyFileSync).toHaveBeenCalledWith(
        expect.stringMatching(/tree-sitter-go[\\/]tree-sitter-go\.wasm$/),
        'dist/tree-sitter-go.wasm',
      )
      expect(copyFileSync).toHaveBeenCalledWith(
        expect.any(URL),
        'dist/dashboard.html',
      )
      expect(chmodSync).toHaveBeenCalledTimes(2)
      expect(chmodSync).toHaveBeenCalledWith('dist/index.js', 0o755)
      const manifest = vi.mocked(writeFileSync).mock.calls.at(-1)?.[1]
      expect(manifest).toContain('dist/chunk-one.js')
      expect(manifest).toContain('dist/tree-sitter-python.wasm')
      expect(manifest).toContain('dist/tree-sitter-go.wasm')
      expect(manifest).not.toContain('tree-sitter-typescript')
      expect(manifest).toContain('optionalDependencies')
      expect(manifest).not.toMatch(
        /workspace:|private|devDependencies|postinstall/,
      )
    })
  })
})
