// @vitest-environment jsdom
/** @file Test repository and portfolio initialization and linked filters. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'

describe('main.ts', () => {
  /**
   * Require a fixture dashboard element.
   * @param selector - CSS selector.
   * @returns Matching HTML element.
   * @throws If the element is missing.
   */
  function node(selector: string) {
    const n = document.querySelector(selector)
    if (!(n instanceof HTMLElement)) throw Error(selector)
    return n
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('initialize', () => {
    it('should reject a missing payload', async () => {
      vi.resetModules()
      document.body.replaceChildren()
      await expect(import('./main.js')).rejects.toThrow('Missing report')
    })
    it('should recognize a portfolio and renders links separately from a single report', async () => {
      const portfolio = {
        generated: 'now',
        repositories: [
          {
            key: 'a'.repeat(32),
            owner: 'A',
            name: 'service',
            head: 'x',
            commits: 1,
            lines: 2,
            flagged: 0,
            contributors: 1,
            last: null,
            limited: false,
          },
        ],
      }
      const payload =
        '<script id="report" type="application/json">' +
        JSON.stringify(portfolio) +
        '</script>'
      vi.resetModules()
      document.body.innerHTML = payload
      await expect(import('./main.js')).rejects.toThrow(
        'Missing portfolio controls',
      )
      vi.resetModules()
      document.body.innerHTML =
        '<nav></nav><main><select id="persona"></select></main>' + payload
      await import('./main.js')
      expect(node('.portfolio-list a').textContent).toBe('A/service')
    })
    it('should fail clearly when the dashboard controls are missing or malformed', async () => {
      const valid =
        '<div id="filters"><input><select></select><select id="status"></select><select id="tag"></select></div><select id="dimension"></select>'
      for (const [controls, reason] of [
        [valid + '<div id="findArea"></div>', 'Expected input'],
        [
          valid +
            '<input id="findArea"><div id="areas"></div><div id="areaCount"></div><div id="prevAreas"></div>',
          'Expected button',
        ],
        ['', 'Missing element'],
        [
          '<div id="filters"><input><select id="status"></select><select id="tag"></select></div><div id="dimension"></div>',
          'Invalid controls',
        ],
      ] as const) {
        vi.resetModules()
        document.body.innerHTML =
          controls +
          '<script id="report" type="application/json">' +
          JSON.stringify({
            repo: 'test',
            head: 'a',
            generated: 'now',
            provider: 'offline',
            commits: [],
            profiles: [],
          }) +
          '</script>'
        await expect(import('./main.js')).rejects.toThrow(reason)
      }
    })
  })
})
