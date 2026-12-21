/** @file Verify diagnostic routing and structured metadata independently of CLI output. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { ConsoleLogger, createLogger, LogFormat, LogLevel } from './logger.js'

describe('logger.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('ConsoleLogger.log', () => {
    it('should print readable diagnostics and suppress debug events', () => {
      const sink = { warn: vi.fn(), error: vi.fn() }
      const logger = new ConsoleLogger(sink)
      logger.log(LogLevel.Debug, 'hidden')
      logger.log(LogLevel.Info, '1/2 abc', { completed: 1, total: 2 })
      logger.log(LogLevel.Warn, 'rate\nlimited')
      logger.log(LogLevel.Error, 'bad\u001b[1m input')
      expect(sink.warn.mock.calls).toEqual([['rate limited']])
      expect(sink.error.mock.calls).toEqual([['1/2 abc'], ['bad [1m input']])
      expect(createLogger()).toBeInstanceOf(ConsoleLogger)
    })
  })

  describe('createLogger', () => {
    it('should write one contextual JSON record per event', () => {
      const write = vi.fn<(chunk: string) => void>()
      const logger = createLogger(LogFormat.Json, { write })
      logger.log(LogLevel.Debug, 'complete', {
        command: 'impact',
        commit: 'abc',
        modules: 2,
        tests: 1,
      })
      logger.log(LogLevel.Info, '1/2 abc', { completed: 1, total: 2 })
      logger.log(LogLevel.Warn, 'rate\nlimited', { waitSeconds: 12 })
      logger.log(LogLevel.Error, 'failed %s')
      expect(
        write.mock.calls.map(([line]): unknown => JSON.parse(line)),
      ).toMatchObject([
        {
          level: 20,
          msg: 'complete',
          command: 'impact',
          commit: 'abc',
          modules: 2,
          tests: 1,
        },
        { level: 30, msg: '1/2 abc', completed: 1, total: 2 },
        { level: 40, msg: 'rate limited', waitSeconds: 12 },
        { level: 50, msg: 'failed %s' },
      ])
    })
  })
})
