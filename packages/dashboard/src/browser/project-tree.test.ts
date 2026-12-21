// @vitest-environment jsdom
/** @file Verify lazy project paths and exact selections in nested workspaces. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { projectTree } from './project-tree.js'
import { ok as assertFixture } from 'node:assert/strict'

describe('project-tree.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('projectTree', () => {
    it('should preserve root projects, nested roots, prefixed siblings and long paths', () => {
      const host = document.createElement('div')
      const select = vi.fn()
      projectTree(host, [], select)
      expect(host.hidden).toBe(true)
      const long = 'apps/' + 'nested/'.repeat(70) + 'api'
      projectTree(
        host,
        ['.', 'apps/web', 'apps/web/client', 'app', 'api/__proto__', long],
        select,
      )
      for (const folder of host.getElementsByTagName('details')) {
        folder.dispatchEvent(new Event('toggle'))
        folder.dispatchEvent(new Event('toggle'))
      }
      expect(host.querySelectorAll('.tree-project')).toHaveLength(6)
      host
        .querySelector<HTMLButtonElement>('[title="apps/web/client"]')
        ?.click()
      expect(select).toHaveBeenLastCalledWith('apps/web/client')
      host.querySelector<HTMLButtonElement>('[title="' + long + '"]')?.click()
      expect(select).toHaveBeenLastCalledWith(long)
      expect(host.querySelector('[aria-pressed=true]')?.textContent).toContain(
        '…',
      )
      host.querySelector<HTMLButtonElement>('.tree-home')?.click()
      expect(select).toHaveBeenLastCalledWith(undefined)
    })
    it('should limit sibling groups and leaves large branches collapsed until opened', () => {
      const host = document.createElement('div')
      projectTree(
        host,
        Array.from({ length: 50 }, (_, i) => 'tools/' + String(i)),
        vi.fn(),
      )
      const folder = host.querySelector('details')
      assertFixture(folder)
      expect(host.querySelectorAll('.tree-project')).toHaveLength(0)
      folder.open = true
      folder.dispatchEvent(new Event('toggle'))
      expect(host.querySelectorAll('.tree-project')).toHaveLength(12)
      host.querySelectorAll<HTMLButtonElement>('.pager button')[1]?.click()
      expect(host.querySelector('.tree-project')?.textContent).toBe('12')
    })
  })
})
