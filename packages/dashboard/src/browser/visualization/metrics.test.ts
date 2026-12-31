// @vitest-environment jsdom
/** @file Test translated card actions, empty states and focus targets. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { drawMetrics } from './metrics.js'
import { createMessages } from '@commit-fit/i18n'
import { ok as assertFixture } from 'node:assert/strict'
describe('metrics.ts', () => {
  const browse = vi.fn()
  beforeEach(vi.clearAllMocks)
  afterEach(() => {
    document.body.replaceChildren()
    vi.restoreAllMocks()
  })
  describe('drawMetrics', () => {
    it('should route in Spanish without inspecting the label', () => {
      const root = document.createElement('div')
      const timeline = document.createElement('div')
      const hotspots = document.createElement('div')
      timeline.id = 'historyCard'
      hotspots.id = 'hotspots'
      const scroll = vi.fn()
      timeline.scrollIntoView = scroll
      hotspots.scrollIntoView = scroll
      document.body.append(root, timeline, hotspots)
      drawMetrics(
        root,
        { authors: { size: 1 }, added: 12, deleted: 5, files: 2, flagged: 1 },
        2,
        browse,
        createMessages('es'),
      )
      const [log, flagged] = root.querySelectorAll('a')
      assertFixture(log)
      assertFixture(flagged)
      expect(log.hash).toBe('#changes')
      expect(flagged.hash).toBe('#changes/flagged')
      expect(flagged.getAttribute('aria-label')).toBe(
        'Commits marcados · 1 · Abrir registro de cambios',
      )
      const [history, files] = root.querySelectorAll('button')
      assertFixture(history)
      assertFixture(files)
      history.click()
      expect(document.activeElement).toBe(timeline)
      expect(browse).toHaveBeenCalledTimes(0)
      files.click()
      expect(document.activeElement).toBe(hotspots)
      expect(browse).toHaveBeenCalledExactlyOnceWith()
      expect(scroll).toHaveBeenCalledTimes(2)
      expect(scroll).toHaveBeenCalledWith({ block: 'start' })
    })
    it('should clear stale actions and preserve the four totals for empty selections', () => {
      const root = document.createElement('div')
      drawMetrics(
        root,
        { authors: { size: 0 }, added: 0, deleted: 0, files: 0, flagged: 0 },
        0,
        browse,
      )
      expect(root.querySelectorAll('article')).toHaveLength(4)
      expect(root.querySelector('a,button')).toBeNull()
      expect(root.textContent).toContain('No alerts')
      expect(root.textContent).toContain('No changed files')
    })
  })
})
