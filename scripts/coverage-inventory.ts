/** @file Compare the workspace's implementation files with the coverage provider's actual output. */
import { resolve } from 'node:path'
import { z } from 'zod'

const extension = /\.(?:[cm]?[jt]s|[jt]sx)$/
const entries = new Set([
  resolve('vitest.config.ts'),
  resolve('scripts/unit.setup.ts'),
])

/**
 * Get the instrumented files from the Vitest coverage provider.
 * @param map - Istanbul coverage map supplied to the reporter.
 * @returns Absolute source paths with coverage data.
 * @throws If the provider returns an incompatible report.
 */
function measuredFiles(map: unknown) {
  if (
    !map ||
    typeof map !== 'object' ||
    !('files' in map) ||
    typeof map.files !== 'function'
  )
    throw Error('Expected an Istanbul coverage map')
  const paths: unknown = Reflect.apply(map.files, map, [])
  return new Set(
    z
      .array(z.string())
      .parse(paths)
      .map((path) => resolve(path)),
  )
}

/**
 * Fail discovery on a missing sibling and fail coverage on a missing implementation.
 * @param files - Source, configuration and test files under the maintained workspace roots.
 * @returns Vitest reporter comparing the measured inventory against the source set.
 * @throws If a JavaScript or TypeScript module lacks a colocated test.
 */
export function coverageInventory(files: readonly string[]) {
  const paths = new Set(files.map((file) => resolve(file)))
  const required: string[] = []
  for (const path of paths) {
    if (!extension.test(path) || /\.(?:test|d)\.ts$/.test(path)) continue
    const sibling = path.replace(extension, '.test.ts')
    if (!paths.has(sibling)) throw Error(`Missing colocated test ${sibling}`)
    if (!entries.has(path)) required.push(path)
  }
  return {
    /**
     * Verify the provider emitted every expected record before accepting percentages.
     * @param map - Coverage data collected by Vitest.
     * @throws If a module is absent or the map is invalid.
     */
    onCoverage(map: unknown) {
      const measured = measuredFiles(map)
      const missing = required.filter((path) => !measured.has(path))
      if (missing.length)
        throw Error(`Missing coverage for ${missing.join(', ')}`)
    },
  }
}
