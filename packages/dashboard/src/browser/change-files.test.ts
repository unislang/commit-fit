// @vitest-environment jsdom
/** @file Test large change navigation and line ranges. */

import { test, expect, vi } from 'vitest'
import { changeFiles } from './change-files.js'
import { analyze } from '@commit-fit/analysis'
import { showDiagram } from './diagram.js'
vi.mock('./diagram.js', () => ({ showDiagram: vi.fn() }))
test('bounds rows for 5,001 files, 201 hunks, alerts and functions and finds the final path', () => {
  const root = document.createElement('section')
  const c = analyze({
    name: 'Alex',
    subject: 'feat: big import',
    email: 'a',
    id: 'b',
    parents: [],
    message: '',
    date: 'now',
    diff: '',
    files: Array.from({ length: 5001 }, (_, i) => ({
      path: 'src-' + String(i % 10) + '/file-' + String(i) + '.ts',
      added: i,
      deleted: 1,
      binary: false,
    })),
  })
  const [first, second, last] = [c.files[0], c.files[1], c.files.at(-1)]
  if (!first || !second || !last) throw Error()
  first.ranges = Array.from({ length: 201 }, () => ({
    oldStart: 1,
    newStart: 4,
    added: 2,
    deleted: 0,
  }))
  first.complexity = {
    before: 10,
    after: 10,
    delta: 0,
    functions: Array.from({ length: 201 }, () => ({
      name: 'run',
      before: 3,
      after: 2,
      delta: -1,
    })),
  }
  second.binary = true
  second.unmeasured = 'binary'
  last.complexity = { before: 1, after: 4, delta: 3, functions: [] }
  last.ranges = [{ oldStart: 1, newStart: 1, deleted: 1, added: 1 }]
  c.findings = Array.from({ length: 201 }, () => ({
    rule: 'flag',
    detail: 'x',
    severity: 'medium',
  }))
  c.baseline = {
    findings: [
      { rule: 'Initial measurement', detail: 'initial', severity: 'medium' },
    ],
  }
  changeFiles(root, c, (v) => String(v.delta))
  expect(root.querySelector('.baseline')?.textContent).toContain(
    'Initial measurement',
  )
  expect(showDiagram).not.toHaveBeenCalled()
  expect(root.querySelectorAll('.fileChange')).toHaveLength(20)
  expect(root.querySelectorAll('.warn')).toHaveLength(20)
  expect(root.querySelectorAll('.range').length).toBeLessThan(44)
  expect(root.textContent).toContain('1–20 of 5,001')
  /**
   * Activate a file pagination control.
   * @param label - Visible control label.
   * @throws If the control is missing.
   */
  function click(label: string) {
    const item = [...root.querySelectorAll('button')].find(
      (n) => n.textContent === label && !n.disabled,
    )
    if (!item) throw Error(label)
    item.click()
  }
  for (const name of ['ranges', 'functions', 'paths', 'alerts']) {
    click('Next ' + name)
    click('Next ' + name)
    click('Previous ' + name)
    click('Previous ' + name)
  }
  const input = root.querySelector<HTMLInputElement>('input[type="search"]')
  const sort = root.querySelector('select')
  if (!input || !sort) throw Error('missing')
  for (const index of [1, 2, 3]) {
    sort.selectedIndex = index
    sort.dispatchEvent(new Event('input'))
    if (index !== 3)
      expect(root.querySelector('.fileChange')?.textContent).toContain(
        'file-5000',
      )
  }
  input.value = 'src-0/file-1'
  input.dispatchEvent(new Event('input'))
  click('All files')
  const folder = root.querySelector('.footprint button')
  if (!(folder instanceof HTMLButtonElement)) throw Error()
  folder.click()
  expect(root.textContent).toContain('501 matching')
  click('All files')
  for (const term of ['unknown', 'file-5000']) {
    input.value = term
    input.dispatchEvent(new Event('input'))
    expect(root.querySelectorAll('.fileChange')).toHaveLength(
      term === 'unknown' ? 0 : 1,
    )
  }
  click('Map this file')
  expect(showDiagram).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ files: [last] }),
  )
  changeFiles(root, { ...c, files: [], findings: [] }, () => '-')
})
