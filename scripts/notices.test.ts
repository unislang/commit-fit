/** @file Verify packaging of upstream notices and rejection of missing terms. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { notices } from './notices.js'

describe('notices.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('notices', () => {
    it('should include each bundled dependency once, retaining upstream files and README licenses', (t) => {
      const dir = mkdtempSync(join(tmpdir(), 'fit-licenses-'))
      t.onTestFinished(() => {
        rmSync(dir, { recursive: true, force: true })
      })
      const root = join(dir, 'node_modules', '@example', 'core')
      mkdirSync(root, { recursive: true })
      writeFileSync(
        join(root, 'package.json'),
        JSON.stringify({ name: '@example/core', version: '1.0.0' }),
      )
      const files = [
        'src/feature.ts',
        join(root, 'dist/index.js'),
        join(root, 'lib/index.js'),
      ]
      const doc = join(root, 'README.md')
      writeFileSync(doc, 'Sample')
      expect(() => notices(files)).toThrow('Missing bundled license')
      writeFileSync(doc, '# Sample\n## License\nExample terms')
      expect(notices(files)).toBe('@example/core@1.0.0\n\nExample terms')
      writeFileSync(join(root, 'LICENSE'), 'license')
      writeFileSync(join(root, 'NOTICE.txt'), 'credit')
      expect(notices(files)).toBe('@example/core@1.0.0\n\nlicense\ncredit')
      expect(() =>
        notices(['node_modules/@mastra/core/dist/auth/ee/example.js']),
      ).toThrow('external')
    })
  })
})
