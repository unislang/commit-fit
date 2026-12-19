// @vitest-environment jsdom
/** @file Test health and dependency evidence filters. */

import { test, expect, vi } from 'vitest'
import { showHealth } from './health.js'
import { defaults, type Report } from '@commit-fit/domain'
test('exposes screening thresholds, linked evidence, unmatched keys and paged packages', () => {
  HTMLElement.prototype.scrollIntoView = vi.fn()
  const root = document.createElement('section')
  const open = vi.fn()
  const report: Report = {
    head: 'tip',
    repo: 'repo',
    provider: 'offline',
    generated: 'now',
    profiles: [],
    commits: [],
  }
  showHealth(root, report, open)
  const baseline = { previousHead: 'previous', previousScan: 'yesterday' }
  showHealth(
    root,
    { ...report, healthChange: { ...baseline, changes: [] } },
    open,
  )
  showHealth(
    root,
    {
      ...report,
      healthChange: {
        ...baseline,
        changes: [
          { id: 'sample', title: 'test', from: 'review', to: 'unknown' },
        ],
      },
    },
    open,
  )
  expect(root.textContent).toContain('Review → Unknown')
  expect(root.textContent).toContain('No checks')
  const automation = { workflows: ['build.yml'], dependabot: ['bot.yml'] }
  for (const item of [
    automation,
    { ...automation, comparison: { captured: 'now', keys: null } },
  ])
    showHealth(root, { ...report, automation: item }, open)
  root.replaceChildren()
  const rule = defaults.health.rules[0]
  if (!rule || !('all' in rule.conditions)) throw Error()
  const facts = {
    [rule.id]: {
      value: 1,
      examples: [{ label: 'fix', commit: 'one' }, { label: 'config' }],
    },
  }
  showHealth(
    root,
    {
      ...report,
      health: [
        { ...rule, status: 'review', observations: facts },
        {
          ...rule,
          status: 'unknown',
          conditions: { any: rule.conditions.all },
          observations: {},
        },
      ],
      automation: {
        ...automation,
        comparison: {
          captured: 'now',
          keys: [
            {
              name: 'A',
              state: 'Dependabot older',
              actions: 'new',
              dependabot: 'old',
            },
            { name: 'B', state: 'Actions only', actions: 'new' },
            { name: 'C', state: 'Dependabot only', dependabot: 'old' },
          ],
        },
      },
      sbom: {
        source: 'local',
        captured: 'now',
        format: 'spdx',
        direct: 1,
        relationships: 1,
        unknownLicenses: 1,
        multipleVersions: 1,
        packages: Array.from({ length: 24 }, (_, i) => ({
          name: 'sample' + String(i),
          ecosystem: 'npm',
          version: i ? '1' : undefined,
          license: i ? 'MIT' : undefined,
          direct: i === 0,
          requires: 2,
          requiredBy: 2,
          versions: 2,
        })),
      },
    },
    open,
  )
  root.querySelector('details button')?.dispatchEvent(new Event('click'))
  expect(open).toHaveBeenCalledWith('one')
  const inventory = root.querySelectorAll('article')[2]
  expect(inventory?.querySelectorAll('tbody tr')).toHaveLength(20)
  inventory?.querySelectorAll('button')[1]?.click()
  expect(inventory?.querySelectorAll('tbody tr')).toHaveLength(4)
  expect(root.textContent).toContain('sample23')
  for (const control of root.querySelectorAll('select'))
    for (const option of control.options) {
      control.value = option.value
      control.dispatchEvent(new Event('change'))
    }
  for (const control of root.querySelectorAll('input')) {
    control.value = 'sample0'
    control.dispatchEvent(new Event('input'))
  }
  expect(root.textContent).toContain('sample0')
})
