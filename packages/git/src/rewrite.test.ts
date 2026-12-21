/** @file Test object preservation and rewrite validation. */

import { describe, beforeEach, afterEach, it, vi } from 'vitest'
import assert from 'node:assert/strict'
import { planRewrite, validateTitle } from '@commit-fit/git'
import { analyze } from '@commit-fit/analysis'

describe('rewrite.ts', () => {
  const id = 'a'.repeat(40)

  const entry = analyze({
    id,
    subject: 'Add widget',
    name: 'Sam',
    email: 's@example.org',
    parents: [],
    message: '',
    date: '2026-01-01',
    files: [],
    diff: '',
  })

  const report = {
    head: id,
    commits: [entry],
    profiles: [],
    repo: 'test',
    generated: '2026-01-01',
    provider: 'offline',
  }

  const revision = {
    header: 'tree ' + 'c'.repeat(40),
    message: Buffer.from('original\r\n\r\nbody\n'),
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('validateTitle', () => {
    it('should reject invalid and deceptive titles', () => {
      for (const bad of [
        'bug(x): nope',
        'fix: missing scope',
        'fix(x):  ',
        'fix(x): bad\ntext',
        'fix(x): \u202E',
        'fix(x): ' + 'x'.repeat(66),
      ])
        assert.throws(() => {
          validateTitle(bad)
        })
      validateTitle('fix(ui)!: preserve body')
    })
  })

  describe('planRewrite', () => {
    it('should reject signed changes and collisions before object writes', () => {
      assert.throws(
        () =>
          planRewrite(report, [id], () => ({
            ...revision,
            header: revision.header + '\ngpgsig signature',
          })),
        /signed/,
      )
      const other = 'b'.repeat(40)
      assert.throws(
        () =>
          planRewrite(
            { ...report, commits: [entry, { ...entry, id: other }] },
            [id, other],
            () => revision,
          ),
        /collapse/,
      )
    })
    it('should preserve CRLF and verifies the object hash returned by Git', () => {
      const plan = planRewrite(report, [id], () => revision)
      plan.writeObjects((buffer) => {
        assert.ok(buffer.toString().endsWith(entry.title + '\r\n\r\nbody\n'))
        return plan.tip
      })
      assert.throws(() => {
        plan.writeObjects(() => id)
      }, /verification failed/)
    })
    it('should reject missing, reordered, incomplete and malformed ancestry', () => {
      /**
       * Supply raw revision content to the planner.
       * @returns Header and message fixture.
       */
      const read = () => revision
      assert.throws(() => planRewrite(report, [], read), /limit/)
      assert.throws(() => planRewrite(report, ['invalid'], read), /reordered/)
      assert.throws(
        () => planRewrite({ ...report, head: 'other' }, [id], read),
        /HEAD/,
      )
      assert.throws(
        () =>
          planRewrite(report, [id], () => ({
            ...revision,
            header: 'parent missing',
          })),
        /ancestor/,
      )
      assert.throws(
        () =>
          planRewrite(report, [id], () => ({
            ...revision,
            message: Buffer.from([255]),
          })),
        /UTF-8/,
      )
      const kept = planRewrite(report, [id], () => ({
        ...revision,
        message: Buffer.from(entry.title),
      }))
      assert.equal(kept.tip, id)
      const other = 'b'.repeat(64)
      const updated = planRewrite(
        { ...report, head: other, commits: [entry, { ...entry, id: other }] },
        [id, other],
        (key) =>
          key === id
            ? revision
            : {
                ...revision,
                header: 'parent ' + id,
                message: Buffer.from(entry.title),
              },
      )
      assert.equal(updated.tip.length, 64)
      assert.equal(updated.changes.length, 1)
    })
  })
})
