/** @file Test manifest validation against local Git history. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { manifestSchema, prepare } from './manifest.js'
import { defaults } from '@commit-fit/domain'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

describe('manifest.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('prepare', () => {
    it('should pin PR snapshots and reject traversal, unsafe file kinds and ambiguous experiments', (t) => {
      const cwd = mkdtempSync(join(tmpdir(), 'cf-manifest-'))
      t.onTestFinished(() => {
        rmSync(cwd, { recursive: true, force: true })
      })
      /**
       * Prepare revisions for a manifest test.
       * @param args - Git argument vector.
       * @returns Command output.
       * @throws On Git failure.
       */
      const git = (...args: string[]) => execFileSync('git', args, { cwd })
      git('init', '-q')
      /**
       * Save the fixture changes in Git.
       * @throws When the commit fails.
       */
      const commit = () => {
        git('add', '-A')
        git(
          '-c',
          'user.name=Test',
          '-c',
          'user.email=test@example.org',
          '-c',
          'commit.gpgsign=false',
          'commit',
          '-qm',
          'fixture',
        )
      }
      mkdirSync(join(cwd, 'lib'))
      writeFileSync(join(cwd, 'lib', 'helper.ts'), 'helper')
      writeFileSync(join(cwd, 'x.js'), 'a')
      commit()
      writeFileSync(join(cwd, 'x.js'), 'b')
      writeFileSync(join(cwd, 'bad'), Buffer.from([0]))
      writeFileSync(join(cwd, 'notes'), 'use simple logic')
      commit()
      const task = { id: 'a', prompt: 'make b', files: ['x.js'], context: [] }
      const data = {
        pr: '12',
        base: 'HEAD~',
        head: 'HEAD',
        baseline: [],
        candidate: ['notes'],
        tasks: [task],
      }
      /**
       * Prepare a replay with a candidate manifest.
       * @param v - Manifest data.
       * @returns Prepared replay context.
       * @throws If validation fails.
       */
      const run = (v: unknown) => {
        const path = join(cwd, 'input.json')
        writeFileSync(path, JSON.stringify(v))
        return prepare(cwd, path, defaults)
      }
      expect(() => run({ ...data, base: 'HEAD', head: 'HEAD~' })).toThrow(
        /ancestor/,
      )
      expect(() => run({ ...data, head: data.base })).toThrow(/ancestor/)
      const prepared = run(data)
      expect(prepared.tasks).toMatchObject([
        {
          commits: [prepared.head],
          initial: new Map([['x.js', 'a']]),
          reference: new Map([['x.js', 'b']]),
        },
      ])
      expect(() =>
        run({ ...data, tasks: [{ ...task, context: ['lib'] }] }),
      ).toThrow('individual regular files')
      expect(() => run({ ...data, candidate: [] })).toThrow('differ')
      expect(() =>
        run({ ...data, tasks: [{ ...task, files: ['bad'] }] }),
      ).toThrow('UTF-8')
      expect(() =>
        run({ ...data, tasks: [{ ...task, files: ['none'] }] }),
      ).toThrow('map')
      expect(() =>
        run({ ...data, tasks: [{ ...task, context: ['missing'] }] }),
      ).toThrow('context')
      expect(() =>
        run({ ...data, tasks: [{ ...task, context: ['x.js'] }] }),
      ).toThrow('distinct')
      expect(() =>
        manifestSchema.parse({ ...data, tasks: [task, task] }),
      ).toThrow('unique')
      git('switch', '--quiet', '-c', 'diverged', prepared.base)
      writeFileSync(join(cwd, 'x.js'), 'side branch')
      commit()
      expect(() => run({ ...data, base: prepared.head })).toThrow(/ancestor/)
      for (const path of [
        '../x',
        'foo/../bar',
        'a/.git/config',
        'a\\b',
        'c:dir',
        '/tmp/x',
      ])
        expect(() =>
          manifestSchema.parse({
            ...data,
            tasks: [{ ...task, files: [path] }],
          }),
        ).toThrow()
    })
  })
})
