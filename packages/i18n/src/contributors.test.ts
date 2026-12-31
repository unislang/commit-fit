/** @file Check localized measure coverage and shared default labels. */
import { describe, it, expect } from 'vitest'
import { defaultMeasureLabels, contributorMessages } from './contributors.js'
describe('contributors.ts', () => {
  describe('defaultMeasureLabels', () => {
    it.each(Object.entries(defaultMeasureLabels))(
      'should pair %s with its catalog labels and explanation',
      (key, label) => {
        const catalog: Readonly<Record<string, readonly string[]>> =
          contributorMessages
        expect(catalog[key]?.[0]).toBe(label)
        expect(catalog[key + 'Help']).toHaveLength(2)
      },
    )
  })
})
