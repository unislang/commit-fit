/** @file Extract declared dependencies from supported manifest formats without executing tooling. */

import { z } from 'zod'

const jsonManifest = z.record(z.string(), z.unknown())
const manager = z.string().regex(/^[\w.-]+@/)
const supported = /^@?[a-zA-Z0-9_.-]+(?:[/:][a-zA-Z0-9_.-]+)*$/
const groups = [
  'dependencies',
  'optionalDependencies',
  'peerDependencies',
  'devDependencies',
  'require',
  'require-dev',
]

type Manifest = {
  readonly parsed: boolean
  readonly names: readonly string[]
  readonly declared: string | undefined
}
type JsonManifest = z.infer<typeof jsonManifest>
const unparsed: Manifest = { parsed: false, names: [], declared: undefined }

/**
 * Describe a manifest that was read without a package manager declaration.
 * @param names - Candidate library names in declaration order.
 * @returns A parsed manifest.
 */
function parsedNames(names: readonly string[]): Manifest {
  return { parsed: true, names, declared: undefined }
}

/**
 * List the keys of one dependency group when it is an object.
 * @param json - Parsed manifest.
 * @param group - Dependency group name.
 * @returns Declared names, or none for a missing or malformed group.
 */
function groupNames(json: JsonManifest, group: string) {
  const entries = jsonManifest.safeParse(json[group])
  return entries.success ? Object.keys(entries.data) : []
}

/**
 * Read the tool name from a `name@version` package manager declaration.
 * @param json - Parsed manifest.
 * @returns The declared manager, or undefined when absent or malformed.
 */
function declaredManager(json: JsonManifest) {
  const value = manager.safeParse(json.packageManager)
  return value.success ? value.data.split('@')[0] : undefined
}

/**
 * Read npm and Composer dependency groups.
 * @param body - Manifest text.
 * @returns Declared names and manager, or an unparsed result for invalid JSON.
 */
function readJson(body: string): Manifest {
  try {
    const json = jsonManifest.parse(JSON.parse(body))
    return {
      parsed: true,
      names: groups.flatMap((group) => groupNames(json, group)),
      declared: declaredManager(json),
    }
  } catch {
    return unparsed
  }
}

/**
 * Combine the group and artifact of one Maven dependency element.
 * @param entry - Text of a `dependency` element.
 * @returns The coordinate, or nothing when either part is missing.
 */
function coordinate(entry: string) {
  const group = /<groupId>\s*([^<\s]+)/.exec(entry)
  const artifact = /<artifactId>\s*([^<\s]+)/.exec(entry)
  return group && artifact ? [String(group[1]) + ':' + String(artifact[1])] : []
}

/**
 * Read Maven dependency coordinates outside comments.
 * @param body - Manifest text.
 * @returns Declared coordinates, or an unparsed result without a project element.
 */
function readPom(body: string): Manifest {
  if (!body.includes('<project')) return unparsed
  const entries = body
    .replace(/<!--[\s\S]*?-->/g, '')
    .matchAll(/<dependency>[^]*?<\/dependency>/g)
  return parsedNames(
    Array.from(entries, ([entry]) => entry).flatMap(coordinate),
  )
}

/**
 * Read the package names that start pip requirement lines.
 * @param body - Manifest text.
 * @returns Declared package names.
 */
function readRequirements(body: string): Manifest {
  const lines = body.matchAll(/^[\w.-]+(?=\s*(?:[=<>!~;[]|$))/gm)
  return parsedNames(Array.from(lines, ([key]) => key))
}

/**
 * Read the package references of a .NET project file.
 * @param body - Manifest text.
 * @returns Referenced package names.
 */
function readProject(body: string): Manifest {
  const references = body.matchAll(/<PackageReference\s+Include=["']([^"']+)/g)
  return parsedNames(Array.from(references, (match) => String(match[1])))
}

const formats = [
  { name: /^(?:package|composer)\.json$/, read: readJson },
  { name: /^pom\.xml$/, read: readPom },
  { name: /^requirements.*\.txt$/, read: readRequirements },
  { name: /\.(?:cs|fs|vb)proj$/, read: readProject },
]

/**
 * Parse recognized declarations and retain uncertainty for unsupported input.
 * @param path - Repository-relative manifest path.
 * @param body - Manifest text.
 * @returns Parse status, library names and any declared package manager.
 */
export function dependencies(path: string, body: string) {
  const name = path.slice(path.lastIndexOf('/') + 1)
  const format = formats.find((candidate) => candidate.name.test(name))
  const manifest = format ? format.read(body) : unparsed
  const libraries = new Set(manifest.names.filter((n) => supported.test(n)))
  return {
    parsed: manifest.parsed,
    libraries: [...libraries],
    declared: manifest.declared,
  }
}
