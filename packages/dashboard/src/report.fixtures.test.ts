/** @file Test the shared empty report and undetected project fixtures. */

import { describe, expect, it } from 'vitest'
import { bareProject, emptyReport } from './report.fixtures.js'

describe('report.fixtures.ts', () => {
  describe('emptyReport', () => {
    it('should describe an offline scan without revisions or profiles', () => {
      expect(emptyReport()).toEqual({
        repo: 'example',
        head: 'a',
        provider: 'offline',
        generated: 'now',
        profiles: [],
        commits: [],
      })
    })

    it('should let stated fields replace defaults and add fields', () => {
      expect(emptyReport({ head: 'tip', projects: [] })).toMatchObject({
        repo: 'example',
        head: 'tip',
        projects: [],
      })
    })

    it('should give every report its own lists', () => {
      expect(emptyReport().commits).not.toBe(emptyReport().commits)
    })
  })

  describe('bareProject', () => {
    it('should record the root and detect nothing', () => {
      expect(bareProject('packages/app')).toEqual({
        root: 'packages/app',
        ecosystems: [],
        managers: [],
        manifests: [],
        tools: [],
        libraries: [],
        unparsed: [],
      })
    })

    it('should let overrides replace defaults', () => {
      expect(bareProject('.', { libraries: ['x'] })).toMatchObject({
        root: '.',
        libraries: ['x'],
        unparsed: [],
      })
    })
  })
})
