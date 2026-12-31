// @vitest-environment jsdom
/** @file Test Mermaid output and diagram navigation. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'
import { analyze, measureComplexity } from '@commit-fit/analysis'
import { ok as assertFixture } from 'node:assert/strict'
import { requiredWithin as found } from './element.js'

describe('diagram.ts', async () => {
  const mock = vi.fn<() => Promise<{ svg: string }>>()

  vi.doMock('mermaid', () => ({
    default: { initialize: vi.fn(), render: mock },
  }))

  const { diagram, showDiagram, showCoupling } = await import('./diagram.js')

  afterAll(() => {
    vi.doUnmock('mermaid')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('diagram', () => {
    it('should diagram quote hostile input, page large commits and handle failed or stale draws', async () => {
      let c = analyze({
        id: 'a',
        parents: [],
        name: '',
        email: '',
        date: '',
        subject: 'a',
        message: '',
        diff: '',
        files: ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts'].map((path) => ({
          path,
          binary: false,
          added: 1,
          deleted: 0,
        })),
      })
      c.summary = 'x"]\nclick A "javascript:bad" %%{evil}%%'
      c = measureComplexity(
        c,
        () =>
          new Map([
            [
              'a.ts',
              { before: '', after: 'function f(){for(;;)for(;;)break;}' },
            ],
            ['b.ts', { before: '', after: 'x()' }],
          ]),
      )
      const [a, b] = c.files
      assertFixture(a, 'fixture')
      assertFixture(b, 'fixture')
      a.ranges = Array.from({ length: 3 }, () => ({
        oldStart: 1,
        newStart: 1,
        added: 1,
        deleted: 0,
      }))
      b.path = '<>'
      b.binary = true
      const source = diagram(c, 0)
      expect(source).not.toMatch(/%%|\nclick/)
      expect(source).toContain('O(n × m)')
      expect(source).toContain('other ranges')
      const graph = document.createElement('div')
      mock.mockResolvedValue({ svg: '<svg/>' })
      showCoupling(graph, [{ path: 'abc', edges: [{ path: 'def', count: 5 }] }])
      await vi.waitFor(() => {
        expect(graph.textContent).toContain('Hub 1')
      })
      expect(graph.textContent).toContain('H ---|5|')
      expect(graph.textContent).toContain('Shotgun Surgery')
      a.path = 'a'.repeat(90)
      const root = document.createElement('div')
      mock.mockResolvedValue({ svg: '<svg/>' })
      showDiagram(root, c)
      await vi.waitFor(() => {
        expect(root.textContent).toContain('Files 1–4')
      })
      const [prev, next, code, zoom] = root.querySelectorAll('button')
      assertFixture(prev)
      assertFixture(next)
      assertFixture(code)
      assertFixture(zoom)
      expect(zoom.hidden).toBe(false)
      zoom.click()
      expect(root.querySelector('.enlarged')).toBeInstanceOf(HTMLImageElement)
      expect(zoom.textContent).toBe('Fit width')
      zoom.click()
      expect(root.querySelector('.enlarged')).toBeNull()
      expect(zoom.textContent).toBe('Enlarge')
      code.click()
      expect(found(root, 'pre').hidden).toBe(false)
      next.click()
      prev.click()
      await vi.waitFor(() => {
        expect(root.textContent).toContain('Files 1–4')
      })
      mock.mockRejectedValueOnce(Error())
      next.click()
      await vi.waitFor(() => {
        expect(root.textContent).toContain('unavailable')
      })
      expect(zoom.hidden).toBe(true)
      showDiagram(root, { ...c, summary: '', files: [] })
      await vi.waitFor(() => {
        expect(root.textContent).toContain('No changed paths')
      })
    })
  })
})
