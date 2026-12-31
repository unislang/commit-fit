/** @file Add brief entrance and counting motion that yields to the reduced-motion preference. */
import { animate, stagger } from 'animejs'

/**
 * Consult the current system preference before every animation.
 * @returns Whether motion is supported and welcome.
 */
export function motionAllowed() {
  return (
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(prefers-reduced-motion: no-preference)').matches
  )
}

/**
 * Fade and lift a group into place in reading order.
 * @param items - Elements entering together.
 */
export function reveal(items: readonly Element[]) {
  if (!items.length || !motionAllowed()) return
  animate([...items], {
    opacity: [0, 1],
    translateY: [10, 0],
    duration: 320,
    delay: stagger(45),
    ease: 'outCubic',
  })
}

/**
 * Decide whether a number should change without animation.
 * @param from - Value currently shown.
 * @param to - New value.
 * @returns True when nothing changed, the old value is unreadable or motion is reduced.
 */
function still(from: number, to: number) {
  return from === to || !Number.isFinite(from) || !motionAllowed()
}

/**
 * Move a displayed number to its new value so a change is noticed, ending on the exact text.
 * @param node - Element showing the number.
 * @param to - New value.
 * @param format - Convert a number to display text.
 */
export function countTo(
  node: HTMLElement,
  to: number,
  format: (value: number) => string,
) {
  const from = Number(node.dataset.value ?? to)
  node.dataset.value = String(to)
  if (still(from, to)) {
    node.textContent = format(to)
    return
  }
  const state = { value: from }
  animate(state, {
    value: to,
    duration: 350,
    ease: 'outCubic',
    /** Show the value reached so far. */
    onUpdate: () => {
      node.textContent = format(state.value)
    },
    /** Finish on the exact target text. */
    onComplete: () => {
      node.textContent = format(to)
    },
  })
}
