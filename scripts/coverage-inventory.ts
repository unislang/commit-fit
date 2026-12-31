/** @file Compare the workspace's implementation files with the coverage provider's actual output. */
import { resolve } from 'node:path'
import { z } from 'zod'

const extension = /\.(?:[cm]?[jt]s|[jt]sx)$/
const entries = new Set([
  resolve('vitest.config.ts'),
  resolve('scripts/unit.setup.ts'),
])

/**
 * Tell an object from null and from primitive values.
 * @param value - Candidate value.
 * @returns Whether the value can carry properties.
 */
function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null
}

/**
 * Tell whether an object offers the method that lists instrumented files.
 * @param map - Candidate coverage map.
 * @returns Whether `files` can be called on the object.
 */
function listsFiles(map: object): map is { files: () => unknown } {
  return 'files' in map && typeof map.files === 'function'
}

/**
 * Tell an implementation module from tests, declarations and other files.
 * @param path - Absolute workspace path.
 * @returns Whether the file needs a colocated test and coverage.
 */
function isImplementation(path: string) {
  return extension.test(path) && !/\.(?:test|d)\.ts$/.test(path)
}

/**
 * Require the colocated test of one implementation module.
 * @param path - Absolute implementation path.
 * @param paths - Every file under the maintained workspace roots.
 * @throws If the sibling test is missing.
 */
function requireSibling(path: string, paths: ReadonlySet<string>) {
  const sibling = path.replace(extension, '.test.ts')
  if (!paths.has(sibling)) throw Error(`Missing colocated test ${sibling}`)
}

/**
 * Get the instrumented files from the Vitest coverage provider.
 * @param map - Istanbul coverage map supplied to the reporter.
 * @returns Absolute source paths with coverage data.
 * @throws If the provider returns an incompatible report.
 */
function measuredFiles(map: unknown) {
  if (!isObject(map) || !listsFiles(map))
    throw Error('Expected an Istanbul coverage map')
  const paths = map.files()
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
  const sources = [...paths].filter(isImplementation)
  for (const path of sources) requireSibling(path, paths)
  const required = sources.filter((path) => !entries.has(path))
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
