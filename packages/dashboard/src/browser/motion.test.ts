// @vitest-environment jsdom
/** @file Test entrance and counting motion with and without the reduced-motion preference. */

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

describe('motion.ts', async () => {
  type Options = {
    value?: number
    onUpdate?: () => void
    onComplete?: () => void
  }
  const cancel = vi.fn()
  const animate = vi.fn<
    (target: unknown, options: Options) => { cancel: () => void }
  >(() => ({ cancel }))
  const stagger = vi.fn((step: number) => 'stagger:' + String(step))

  vi.doMock('animejs', () => ({ animate, stagger }))

  const { countTo, motionAllowed, reveal, showText } =
    await import('./motion.js')

  /**
   * Set the system motion preference for one test.
   * @param matches - Whether motion is welcome.
   */
  const prefer = (matches: boolean) => {
    vi.stubGlobal('matchMedia', () => ({ matches }))
  }
  /**
   * Format a count for display assertions.
   * @param value - Number to show.
   * @returns Rounded text with a unit.
   */
  const format = (value: number) => String(Math.round(value)) + ' items'
  /**
   * Require the first animation that was started.
   * @returns Animated state and its options.
   * @throws When nothing was animated.
   */
  const started = () => {
    const call = animate.mock.calls[0]
    if (!call) throw Error('No animation started')
    const [state, options] = call
    return { state: state ?? {}, options }
  }

  afterAll(() => {
    vi.doUnmock('animejs')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('motionAllowed', () => {
    it('should decline motion when the browser cannot report a preference', () => {
      vi.stubGlobal('matchMedia', undefined)

      expect(motionAllowed()).toBe(false)
    })

    it.each([true, false])('should follow a preference of %s', (preference) => {
      prefer(preference)

      expect(motionAllowed()).toBe(preference)
    })
  })

  describe('reveal', () => {
    it('should skip an empty group and a reduced-motion preference', () => {
      prefer(true)
      reveal([])
      prefer(false)
      reveal([document.createElement('div')])

      expect(animate).toHaveBeenCalledTimes(0)
    })

    it('should fade and lift the group in order', () => {
      prefer(true)
      const items = [document.createElement('div'), document.createElement('p')]

      reveal(items)

      expect(stagger).toHaveBeenCalledExactlyOnceWith(45)
      expect(animate).toHaveBeenCalledExactlyOnceWith(items, {
        opacity: [0, 1],
        translateY: [10, 0],
        duration: 320,
        delay: 'stagger:45',
        ease: 'outCubic',
      })
    })
  })

  describe('countTo', () => {
    it('should show the first value immediately and remember it', () => {
      prefer(true)
      const node = document.createElement('strong')

      countTo(node, 12, format)

      expect(node.textContent).toBe('12 items')
      expect(node.dataset.value).toBe('12')
      expect(animate).toHaveBeenCalledTimes(0)
    })

    it.each([
      ['reduced motion', false, '5'],
      ['an unreadable previous value', true, 'unknown'],
    ])('should jump to the new value with %s', (_, preference, previous) => {
      prefer(preference)
      const node = document.createElement('strong')
      node.dataset.value = previous

      countTo(node, 9, format)

      expect(node.textContent).toBe('9 items')
      expect(animate).toHaveBeenCalledTimes(0)
    })

    it('should count from the previous value and finish on the exact text', () => {
      prefer(true)
      const node = document.createElement('strong')
      node.dataset.value = '4'

      countTo(node, 10, format)

      expect(animate).toHaveBeenCalledTimes(1)
      const { state, options } = started()
      expect(state).toEqual({ value: 4 })
      expect(options).toMatchObject({ value: 10, duration: 350 })
      Object.assign(state, { value: 7.4 })
      options.onUpdate?.()
      expect(node.textContent).toBe('7 items')
      options.onComplete?.()
      expect(node.textContent).toBe('10 items')
    })

    it('should stop the earlier count before starting another', () => {
      prefer(true)
      const node = document.createElement('strong')
      node.dataset.value = '4'

      countTo(node, 10, format)
      expect(cancel).toHaveBeenCalledTimes(0)
      countTo(node, 12, format)

      expect(cancel).toHaveBeenCalledTimes(1)
      expect(animate).toHaveBeenCalledTimes(2)
    })
  })

  describe('showText', () => {
    it('should stop a running count and show the text at once', () => {
      prefer(true)
      const node = document.createElement('strong')
      node.dataset.value = '4'
      countTo(node, 10, format)

      showText(node, 'none')
      showText(node, 'none')

      expect(node.textContent).toBe('none')
      expect(cancel).toHaveBeenCalledExactlyOnceWith()
    })
  })
})
