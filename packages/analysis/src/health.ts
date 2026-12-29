/** @file Measure repository diagnostics and apply configured JSON rules. */

import { Engine } from 'json-rules-engine'
import {
  defaults,
  observationSchema,
  type Check,
  type HealthObservations,
  type HealthSettings,
  type ObservationResult,
  type Report,
} from '@commit-fit/domain'

/** Compute a named health fact from the immutable report. Use a null value when evidence is insufficient. */
export interface Diagnostic {
  id: string
  measure: (
    report: Readonly<Report>,
  ) => ObservationResult | Promise<ObservationResult>
}
/**
 * Find the largest positive function complexity change.
 * @param report - Scanned repository report.
 * @returns Peak increase with evidence or an unknown value.
 */
function complexity(report: Readonly<Report>) {
  let peak = 0,
    measured = false
  const examples: { label: string; commit: string }[] = []
  for (const c of report.commits)
    for (const file of c.files) {
      if (c.baseline || c.parents.length > 1 || !file.complexity) continue
      measured = true
      for (const fn of file.complexity.functions) {
        if (fn.delta <= peak) continue
        peak = fn.delta
        examples[0] = {
          label: file.path + ' · ' + fn.name + ' (+' + String(peak) + ')',
          commit: c.id,
        }
      }
    }
  return { value: measured ? peak : null, examples }
}
export const diagnostics: readonly Diagnostic[] = [
  {
    id: 'older-dependabot-keys',
    /**
     * Count shared keys with an older Dependabot timestamp.
     * @param r - Repository automation evidence.
     * @returns Count or unknown when comparison was unavailable.
     */
    measure: (r) => ({
      value:
        r.automation?.comparison?.keys?.filter(
          (k) => k.state === 'Dependabot older',
        ).length ?? null,
    }),
  },
  {
    id: 'days-since-change',
    /**
     * Read elapsed time since the latest observed change.
     * @param r - Repository activity report.
     * @returns Days since last change or unknown.
     */
    measure: (r) => ({ value: r.activity?.daysSince ?? null }),
  },
  {
    id: 'high-priority',
    /**
     * Count commits with high-severity findings.
     * @param r - Scanned repository report.
     * @returns Count and up to five recent examples.
     */
    measure: (r) => {
      const hits = r.commits.filter((c) =>
        c.findings.some((f) => f.severity === 'high'),
      )
      return {
        value: hits.length,
        examples: hits.slice(-5).map((c) => ({ label: c.title, commit: c.id })),
      }
    },
  },
  { id: 'complexity-rise', measure: complexity },
  {
    id: 'manifest-gaps',
    /**
     * Identify manifests whose declarations could not be read.
     * @param r - Report with optional project inventory.
     * @returns Gap count and sample paths.
     */
    measure: (r) => {
      const gaps = r.projects?.flatMap((p) => p.unparsed)
      return {
        value: gaps?.length ?? null,
        examples: gaps?.slice(0, 5).map((label) => ({ label })),
      }
    },
  },
  {
    id: 'license-gaps',
    /**
     * Read the count of packages with unknown licenses.
     * @param r - Report with optional SBOM.
     * @returns License gap count or unknown.
     */
    measure: (r) => ({ value: r.sbom?.unknownLicenses ?? null }),
  },
  {
    id: 'multiple-versions',
    /**
     * Read the count of packages with multiple versions.
     * @param r - Report with optional SBOM.
     * @returns Version conflict count or unknown.
     */
    measure: (r) => ({ value: r.sbom?.multipleVersions ?? null }),
  },
  {
    id: 'commits',
    /**
     * Count commits in the selected history.
     * @param r - Scanned repository report.
     * @returns Number of scanned commits.
     */
    measure: (r) => ({ value: r.commits.length }),
  },
  {
    id: 'flagged',
    /**
     * Count each commit with findings once.
     * @param r - Scanned repository report.
     * @returns Number of flagged commits.
     */
    measure: (r) => ({
      value: r.commits.filter((c) => c.findings.length).length,
    }),
  },
]

/**
 * Run configured checks with one validated observation per fact and preserve missing evidence as unknown.
 * @param report - Report to evaluate.
 * @param policy - Health rule configuration.
 * @param extensions - Optional additional diagnostic providers.
 * @returns Check outcomes with underlying evidence.
 * @throws For duplicate or unknown providers, invalid readings or rule execution errors.
 */
export async function evaluateHealth(
  report: Report,
  policy: HealthSettings = defaults.health,
  extensions: readonly Diagnostic[] = [],
): Promise<Check[]> {
  const registry = new Map<string, Diagnostic>()
  for (const provider of [...diagnostics, ...extensions]) {
    if (registry.has(provider.id))
      throw Error('Duplicate diagnostic ' + provider.id)
    registry.set(provider.id, provider)
  }
  const cache = new Map<string, ReturnType<typeof observationSchema.parse>>()
  const checks: Check[] = []
  const engine = new Engine()
  for (const rule of policy.rules) {
    const terms =
      'all' in rule.conditions ? rule.conditions.all : rule.conditions.any
    const observations: HealthObservations = {}
    let missing = false
    for (const term of terms) {
      const provider = registry.get(term.fact)
      if (!provider) throw Error('Unknown diagnostic ' + term.fact)
      const reading =
        cache.get(term.fact) ??
        observationSchema.parse(await provider.measure(report))
      cache.set(term.fact, reading)
      observations[term.fact] = reading
      if (reading.value === null) missing = true
    }
    if (!missing)
      engine.addRule({ conditions: rule.conditions, event: { type: rule.id } })
    checks.push({
      ...rule,
      observations,
      status: missing ? 'unknown' : 'clear',
    })
  }
  const result = await engine.run(
    Object.fromEntries([...cache].map(([key, item]) => [key, item.value])),
  )
  const matches = new Set(result.events.map((e) => e.type))
  for (const check of checks) if (matches.has(check.id)) check.status = 'review'
  return checks
}
