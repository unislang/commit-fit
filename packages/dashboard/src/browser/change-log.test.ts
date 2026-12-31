// @vitest-environment jsdom
/** @file Verify lazy detail creation, evidence association, focus and bounded pagination. */

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { analyze } from '@commit-fit/analysis'
import { ok as assertFixture } from 'node:assert/strict'
import { numbered } from './commit.fixtures.js'
import { requiredWithin as found } from './element.js'

describe('change-log.ts', async () => {
  vi.doMock('./change-files.js', () => ({ changeFiles: vi.fn() }))

  const { changeLog } = await import('./change-log.js')

  const { changeFiles } = await import('./change-files.js')

  afterAll(() => {
    vi.doUnmock('./change-files.js')
    vi.resetModules()
  })

  /**
   * Put an empty log and its paging button on the page.
   * @returns Log container and the button that loads more rows.
   */
  const mount = () => {
    const log = document.createElement('div')
    const more = document.createElement('button')
    document.body.replaceChildren(log, more)
    return { log, more }
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('changeLog', () => {
    it('should keep open rows and focus the first new summary without mixing evidence across commits', () => {
      const { log, more } = mount()
      const rows = Object.freeze(
        Array.from({ length: 52 }, (_, i) =>
          analyze({
            id: String(i),
            date: '2026-01-01',
            parents: [],
            subject: 'update ' + String(i),
            message: '',
            email: 'author@example.org',
            name: 'Author',
            files: [],
            diff: '',
          }),
        ),
      )
      const event = {
        commit: '51',
        kind: 'task' as const,
        source: 'test',
        status: 'done',
        date: '2026-01-01T00:00:00Z',
      }
      const draw = changeLog(
        log,
        more,
        [
          { ...event, label: 'first event' },
          { ...event, label: 'second event' },
          { ...event, commit: '50', label: 'unrelated' },
        ],
        String,
      )
      draw(rows, false)
      expect(more.hidden).toBe(false)
      expect(log.children).toHaveLength(50)
      expect(changeFiles).toHaveBeenCalledTimes(0)
      const first = log.querySelector('details')
      assertFixture(first, 'Missing summary')
      first.open = true
      first.dispatchEvent(new Event('toggle'))
      first.dispatchEvent(new Event('toggle'))
      expect(changeFiles).toHaveBeenCalledExactlyOnceWith(
        expect.any(HTMLElement),
        expect.any(Object),
        expect.any(Function),
      )
      expect(first.textContent).toContain('first event')
      expect(first.textContent).toContain('second event')
      expect(first.textContent).not.toContain('unrelated')
      more.click()
      expect(log.children).toHaveLength(52)
      expect(log.firstChild).toBe(first)
      expect(first.open).toBe(true)
      const revealed = found(log, 'details:nth-child(51) > summary')
      expect(document.activeElement).toBe(revealed)
      expect(revealed.textContent).toContain('update 1')
      expect(more.hidden).toBe(true)
      draw(
        rows.slice(0, 1).map((c) => ({
          ...c,
          complexity: { before: 0, after: 53, delta: 53, measured: 1 },
          baseline: { findings: [] },
        })),
        true,
      )
      expect(log.querySelectorAll('details[open]')).toHaveLength(1)
      found(log, 'details').dispatchEvent(new Event('toggle'))
      expect(log.textContent).toContain('Baseline CC 53')
      expect(log.textContent).toContain('baseline 53')
      draw([], false)
      expect(log.textContent).toContain('No changes')
      expect(more.hidden).toBe(true)
    })
    it('should move in both directions through 10,003 commits with two live pages at most', () => {
      const { log, more } = mount()
      const draw = changeLog(log, more, [], String)
      const base = analyze({
        id: '0',
        parents: [],
        name: '',
        email: '',
        date: '',
        subject: '',
        message: '',
        diff: '',
        files: [],
      })
      const rows = numbered(base, 10003)
      draw(rows, false)
      const nav = log.previousElementSibling
      assertFixture(nav, 'Missing controls')
      const newest = found(nav, 'button:nth-of-type(1)')
      const newer = found(nav, 'button:nth-of-type(2)')
      const older = found(nav, 'button:nth-of-type(3)')
      const oldest = found(nav, 'button:nth-of-type(4)')
      /**
       * Read only the visible commit IDs.
       * @returns Newest-first IDs as numbers.
       */
      const ids = () =>
        Array.from(log.querySelectorAll('summary b .mono'), (node) =>
          Number(node.textContent),
        )
      for (let i = 1; i <= 4; i++) {
        more.click()
        expect(ids()).toEqual(
          Array.from({ length: 100 }, (_, j) => 10002 - (i - 1) * 50 - j),
        )
      }
      newer.click()
      expect(ids()[0]).toBe(9902)
      expect(ids().at(-1)).toBe(9803)
      newest.click()
      expect(ids()).toHaveLength(50)
      oldest.click()
      expect(ids()).toEqual([2, 1, 0])
      expect(more.hidden).toBe(true)
      newer.click()
      expect(ids()).toHaveLength(53)
      newer.click()
      expect(ids()).toHaveLength(100)
      expect(ids()[0]).toBe(102)
      older.click()
      expect(ids().at(-1)).toBe(0)
      expect(ids()).toHaveLength(53)
      const jump = nav.querySelector('input')
      assertFixture(jump)
      jump.value = '101'
      jump.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
      expect(ids()).toHaveLength(50)
      expect(ids()[0]).toBe(5002)
      expect(document.activeElement).toBe(log.querySelector('summary'))
      draw(rows.slice(0, 5), false)
      expect(ids()).toEqual([4, 3, 2, 1, 0])
      expect(nav.hasAttribute('hidden')).toBe(true)
      draw.dispose()
      expect(log.previousElementSibling).toBeNull()
      expect(log.childElementCount).toBe(0)
      expect(more.onclick).toBeNull()
      vi.stubGlobal('matchMedia', () => ({ matches: true }))
      try {
        const mobile = changeLog(log, more, [], String)
        mobile(rows, false)
        expect(ids()).toHaveLength(10)
        more.click()
        more.click()
        expect(ids()).toHaveLength(20)
        expect(ids()[0]).toBe(9992)
        mobile.dispose()
      } finally {
        vi.unstubAllGlobals()
      }
    })
    it('should render shallow boundaries as unavailable rather than zero changed lines', () => {
      const log = document.createElement('div')
      const draw = changeLog(log, document.createElement('button'), [], String)
      const c = analyze({
        id: 'tip',
        date: 'now',
        parents: ['missing'],
        name: 'A',
        subject: 'tip',
        message: '',
        email: '',
        files: [],
        diff: '',
        diffUnavailable: 'shallow',
      })
      draw([c], true)
      log.querySelector('details')?.dispatchEvent(new Event('toggle'))
      expect(log.textContent).toContain('Diff unavailable')
      expect(log.textContent).not.toContain('0 files')
    })
  })
})
