/** @file Extract declared dependencies from supported manifest formats without executing tooling. */

import { z } from 'zod'

const jsonManifest = z.record(z.string(), z.unknown())
const manager = z.string().regex(/^[\w.-]+@/)

/**
 * Parse recognized declarations and retain uncertainty for unsupported input.
 * @param path - Repository-relative manifest path.
 * @param body - Manifest text.
 * @returns Parse status, library names and any declared package manager.
 */
export function dependencies(path: string, body: string) {
  const name = path.slice(path.lastIndexOf('/') + 1)
  const libraries = new Set<string>()
  let declared: string | undefined
  let parsed = false
  /**
   * Keep a dependency only when its identifier fits the supported syntax.
   * @param value - Candidate library name.
   */
  function record(value: string) {
    if (/^@?[a-zA-Z0-9_.-]+(?:[/:][a-zA-Z0-9_.-]+)*$/.test(value))
      libraries.add(value)
  }
  if (name === 'package.json' || name === 'composer.json') {
    try {
      const json = jsonManifest.parse(JSON.parse(body))
      const value = manager.safeParse(json.packageManager)
      if (value.success) declared = value.data.split('@')[0]
      for (const group of [
        'dependencies',
        'optionalDependencies',
        'peerDependencies',
        'devDependencies',
        'require',
        'require-dev',
      ]) {
        const entries = jsonManifest.safeParse(json[group])
        if (entries.success)
          for (const key of Object.keys(entries.data)) record(key)
      }
      parsed = true
    } catch {
      parsed = false
    }
  } else if (name === 'pom.xml' && body.includes('<project')) {
    for (const [entry] of body
      .replace(/<!--[\s\S]*?-->/g, '')
      .matchAll(/<dependency>[^]*?<\/dependency>/g)) {
      const group = entry.match(/<groupId>\s*([^<\s]+)/)?.[1]
      const artifact = entry.match(/<artifactId>\s*([^<\s]+)/)?.[1]
      if (group && artifact) record(group + ':' + artifact)
    }
    parsed = true
  } else if (/^requirements.*\.txt$/.test(name)) {
    for (const [key] of body.matchAll(/^[\w.-]+(?=\s*(?:[=<>!~;[]|$))/gm))
      record(key)
    parsed = true
  } else if (/\.(?:cs|fs|vb)proj$/.test(name)) {
    for (const match of body.matchAll(
      /<PackageReference\s+Include=["']([^"']+)/g,
    ))
      record(String(match[1]))
    parsed = true
  }
  return { parsed, libraries: [...libraries], declared }
}
