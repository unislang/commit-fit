/** @file Identify repository automation and compare secret metadata without reading values. */

import { Minimatch } from 'minimatch'
import type { Automation, GitHubSettings, SecretKey } from '@commit-fit/domain'
/**
 * Match tracked files against configured automation markers.
 * @param files - Repository tree entries.
 * @param config - Workflow and Dependabot glob settings.
 * @returns Matching paths grouped by service.
 */
export function automationInventory(
  files: { path: string }[],
  config: GitHubSettings,
): Automation {
  /**
   * Filter the tracked tree using dotfile-aware globs.
   * @param patterns - Patterns for a single service.
   * @returns Matching paths in tree order.
   */
  const match = (patterns: string[]) => {
    const rules = patterns.map(
      (pattern) => new Minimatch(pattern, { dot: true, nonegate: true }),
    )
    return files
      .filter((file) => rules.some((rule) => rule.match(file.path)))
      .map((file) => file.path)
  }
  return {
    workflows: match(config.workflowFiles),
    dependabot: match(config.dependabotFiles),
  }
}
type Key = { name: string; updated_at: string }

const ageStates = [
  [1, 'Dependabot older'],
  [-1, 'Actions older'],
] as const

/**
 * Order the modification dates of a secret present in both services.
 * @param actions - Actions modification timestamp.
 * @param dependabot - Dependabot modification timestamp.
 * @returns Which copy is older, or the same date when they cannot be ordered.
 */
function relativeAge(actions: string, dependabot: string) {
  const order = Math.sign(Date.parse(actions) - Date.parse(dependabot))
  return ageStates.find(([sign]) => sign === order)?.[1] ?? 'Same date'
}

/**
 * Describe where a secret exists and which copy is fresher.
 * @param actions - Actions modification timestamp, if present.
 * @param dependabot - Dependabot modification timestamp, if present.
 * @returns Key presence or relative freshness.
 */
function secretState(actions?: string, dependabot?: string) {
  if (!actions) return 'Dependabot only'
  if (!dependabot) return 'Actions only'
  return relativeAge(actions, dependabot)
}
/**
 * Compare corresponding keys across Actions and Dependabot.
 * @param actions - Actions metadata.
 * @param dependabot - Dependabot metadata.
 * @returns Key presence and relative freshness for each name.
 */
export function compareSecretDates(actions: Key[], dependabot: Key[]) {
  /**
   * Build a lookup for one service.
   * @param keys - Names and modification timestamps.
   * @returns Update dates keyed by secret name.
   */
  const index = (keys: Key[]) =>
    new Map(keys.map((k) => [k.name.toUpperCase(), k.updated_at]))
  const a = index(actions),
    d = index(dependabot)
  return [...new Set([...a.keys(), ...d.keys()])]
    .sort()
    .map((name): SecretKey => {
      const actions = a.get(name),
        dependabot = d.get(name)
      return {
        name,
        actions,
        dependabot,
        state: secretState(actions, dependabot),
      }
    })
}
