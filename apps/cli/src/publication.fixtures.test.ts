/** @file Test the publication stand-ins and exit status restoration. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import {
  fixedDashboard,
  keepExitCode,
  silentStore,
} from './publication.fixtures.js'

describe('publication.fixtures.ts', () => {
  const original = process.exitCode

  beforeEach(vi.clearAllMocks)

  afterEach(() => {
    process.exitCode = original
    vi.restoreAllMocks()
  })

  describe('silentStore', () => {
    it('should keep other exports and silence both writers', async () => {
      const alerts = vi.fn()
      const save = vi.fn()
      const load = vi.fn(() => Promise.resolve({ alerts, save }))
      const store = await silentStore(load)
      expect(load).toHaveBeenCalledExactlyOnceWith()
      expect(store.alerts).toBe(alerts)
      expect(store.save).not.toBe(save)
      expect(store.save()).toBeUndefined()
      expect(store.saveBundle()).toBeUndefined()
    })
  })

  describe('fixedDashboard', () => {
    it('should render the marker document', () => {
      const { dashboard } = fixedDashboard()
      expect(dashboard()).toBe('<html>fixture</html>')
      expect(dashboard).toHaveBeenCalledExactlyOnceWith()
    })
  })

  describe('keepExitCode', () => {
    it('should return the current status and restore it with the scheduled cleanup', () => {
      const restore = { run: vi.fn<() => void>() }
      const onTestFinished = vi.fn((cleanup: () => void) => {
        restore.run.mockImplementation(cleanup)
      })
      process.exitCode = 7
      expect(keepExitCode({ onTestFinished })).toBe(7)
      expect(onTestFinished).toHaveBeenCalledExactlyOnceWith(
        expect.any(Function),
      )
      process.exitCode = 2
      restore.run()
      expect(process.exitCode).toBe(7)
    })
  })
})
