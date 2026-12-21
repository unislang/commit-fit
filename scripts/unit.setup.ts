/** @file Isolate unit tests from the host filesystem, processes and network. */
import { beforeEach, afterEach, vi } from 'vitest'
import { tmpdir } from 'node:os'
import { vol } from 'memfs'

vi.mock('node:fs', async () => {
  const { fs } = await import('memfs')
  return { ...fs, default: fs }
})
vi.mock('node:fs/promises', async () => {
  const { fs } = await import('memfs')
  return { ...fs.promises, default: fs.promises }
})
vi.mock('node:child_process', () => ({}))

beforeEach(() => {
  vol.reset()
  vol.mkdirSync(tmpdir(), { recursive: true })
  vol.mkdirSync(process.cwd(), { recursive: true })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vol.reset()
})
