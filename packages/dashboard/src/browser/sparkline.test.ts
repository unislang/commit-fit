// @vitest-environment jsdom
/** @file Test trend line geometry and rendering. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'lit-html'
import { sparkline, sparkPoints } from './sparkline.js'

describe('sparkline.ts', () => {
  /**
   * Read one attribute of an element inside a host.
   * @param host - Element searched.
   * @param selector - CSS selector of the element.
   * @param name - Attribute name.
   * @returns Attribute value, null when unset, or undefined when the element is absent.
   */
  function attribute(host: Element, selector: string, name: string) {
    return host.querySelector(selector)?.getAttribute(name)
  }

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('sparkPoints', () => {
    it.each([[[]], [[5]]])('should draw nothing for %j', (values) => {
      expect(sparkPoints(values)).toBeUndefined()
    })

    it('should place the lowest value at the bottom and the highest at the top', () => {
      expect(sparkPoints([0, 10, 5])).toEqual({
        line: ['4.0,28.0', '60.0,4.0', '116.0,16.0'],
        last: { x: 116, y: 16 },
      })
    })

    it('should center a flat series', () => {
      expect(sparkPoints([3, 3])?.line).toEqual(['4.0,16.0', '116.0,16.0'])
    })
  })

  describe('sparkline', () => {
    it('should render a decorative line that marks the latest value', () => {
      const host = document.createElement('div')

      render(sparkline([1, 2, 4]), host)

      expect(attribute(host, 'svg', 'aria-hidden')).toBe('true')
      expect(attribute(host, 'svg', 'viewBox')).toBe('0 0 120 32')
      expect(attribute(host, 'polyline', 'points')).toBe(
        '4.0,28.0 60.0,20.0 116.0,4.0',
      )
      expect(attribute(host, 'circle', 'cx')).toBe('116.0')
      expect(attribute(host, 'circle', 'cy')).toBe('4.0')
    })

    it('should render nothing without a trend', () => {
      const host = document.createElement('div')

      render(sparkline([7]), host)

      expect(host.querySelector('svg')).toBeNull()
    })
  })
})
