/** @file Check reusable CLI display fields, separators and safety boundaries. */
import { expect, test } from 'vitest'
import {
  lines,
  count,
  tally,
  rate,
  ratio,
  row,
  transition,
  words,
} from './presentation.js'

test('builds a compact summary with labels for zero, one and many', () => {
  expect(
    row(
      count(0, 'alert'),
      count(1, 'commit'),
      count(3, 'entry', 'entries'),
      words(ratio(2, 3), 'lines'),
    ),
  ).toBe('0 alerts · 1 commit · 3 entries · 2/3 lines')
})

test('distinguishes a measured zero rate from missing evidence', () => {
  expect(rate(0, 0)).toBe('No observations')
  expect(rate(0, 4)).toBe('0/4 (0.0%)')
  expect(rate(2, 3)).toBe('2/3 (66.7%)')
})

test('normalizes untrusted fields and preserves intentional line breaks', () => {
  expect(
    lines([
      row('Complexity', transition(20, 7), 'src/\na.ts'),
      words('abc', transition('old\u001b', 'new')),
      '  a --> b',
    ]),
  ).toBe('Complexity · 20 → 7 · src/ a.ts\nabc old → new\n  a --> b')
})

test('groups repeated labels in first-seen order even on a large commit', () => {
  const items = Array.from({ length: 150_000 }, (_, i) =>
    i === 1 ? 'New path' : 'Long Method',
  )
  expect(tally(items, (label) => label)).toBe('Long Method ×149999, New path')
  expect(tally([], String)).toBe('')
})
