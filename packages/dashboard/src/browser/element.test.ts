// @vitest-environment jsdom
/** @file Test text-only DOM construction. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { el } from './element.js'

describe('element.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('el', () => {
    it('should create typed children with optional class and plain text content', () => {
      const parent = document.createElement('div')
      const group = el(parent, 'section')
      const title = el(group, 'h3', '<name>', 'heading')
      expect(title.textContent).toBe('<name>')
      expect(title.children.length).toBe(0)
      expect(parent.querySelector('.heading')).toBe(title)
      expect(el(group, 'span', 0).textContent).toBe('0')
    })
  })
})
