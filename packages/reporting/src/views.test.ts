/** @file Test default report views. */

import { expect, test } from 'vitest'
import { viewSchema } from '@commit-fit/domain'
import { views, labels } from './views.js'
test('each built-in layout has labeled panels', () => {
  expect(views).toHaveLength(6)
  for (const view of views)
    for (const key of viewSchema.parse(view).panels)
      expect(labels[key][0]).toBeTruthy()
})
