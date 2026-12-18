/** @file Test discovery configuration. */

import { expect, test } from 'vitest'
import { discoverySchema } from './inventory.schema.js'
test('ecosystems can be independently extended or replaced', () => {
  const config = discoverySchema.parse({
    languages: { Custom: ['*.xt'] },
    managers: [],
  })
  expect(config.languages).toEqual({ Custom: ['*.xt'] })
  expect(config.managers).toEqual([])
  expect(config.manifests.JVM).toContain('pom.xml')
})
