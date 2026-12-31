/** @file Measure repository diagnostics and apply configured JSON rules. */

import { Engine } from 'json-rules-engine'
import {
  defaults,
  observationSchema,
  type Check,
  type HealthObservations,
  type HealthSettings,
  type Commit,
  type FunctionComplexity,
  type HealthObservation,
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
type MeasuredFile = {
  commit: string
  path: string
  functions: readonly FunctionComplexity[]
}
type Rise = { delta: number; name?: string; file?: MeasuredFile }

/**
 * Check whether a commit's measurements describe an ordinary change.
 * @param c - Scanned commit.
 * @returns False for baseline inventories and merges.
 */
function isOrdinary(c: Commit) {
  return !c.baseline && c.parents.length <= 1
}

/**
 * List the files of a commit that have complexity measurements.
 * @param c - Scanned commit.
 * @returns Function changes of each measured file with their origin.
 */
function measuredFiles(c: Commit): MeasuredFile[] {
  return c.files.flatMap((file) =>
    file.complexity
      ? [
          {
            commit: c.id,
            path: file.path,
            functions: file.complexity.functions,
          },
        ]
      : [],
  )
}

/**
 * Keep the first function whose increase exceeds the best so far.
 * @param best - Largest increase found in earlier files.
 * @param file - Measured file to search.
 * @returns The larger of the earlier peak and this file's peak.
 */
function peakIn(best: Rise, file: MeasuredFile) {
  let top = best
  for (const fn of file.functions)
    if (fn.delta > top.delta) top = { delta: fn.delta, name: fn.name, file }
  return top
}

/**
 * Cite the function behind a peak increase.
 * @param top - Largest increase found.
 * @returns One example, or none when no function grew.
 */
function examplesOf(top: Rise) {
  const { file, name, delta } = top
  if (!file) return []
  const label = file.path + ' · ' + String(name) + ' (+' + String(delta) + ')'
  return [{ label, commit: file.commit }]
}

/**
 * Find the largest positive function complexity change.
 * @param report - Scanned repository report.
 * @returns Peak increase with evidence or an unknown value.
 */
function complexity(report: Readonly<Report>) {
  const files = report.commits.filter(isOrdinary).flatMap(measuredFiles)
  const top = files.reduce(peakIn, { delta: 0 })
  return { value: files.length ? top.delta : null, examples: examplesOf(top) }
}

/**
 * Count the shared keys whose Dependabot timestamp is older.
 * @param keys - Compared secret keys, if the comparison listed any.
 * @returns Count, or null when no keys were compared.
 */
function olderKeys(keys: readonly { state: string }[] | null | undefined) {
  return keys ? keys.filter((k) => k.state === 'Dependabot older').length : null
}
export const diagnostics: readonly Diagnostic[] = [
  {
    id: 'older-dependabot-keys',
    /**
     * Count shared keys with an older Dependabot timestamp.
     * @param r - Repository automation evidence.
     * @returns Count or unknown when comparison was unavailable.
     */
    measure: (r) => ({ value: olderKeys(r.automation?.comparison?.keys) }),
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
      if (!gaps) return { value: null, examples: undefined }
      const examples = gaps.slice(0, 5).map((label) => ({ label }))
      return { value: gaps.length, examples }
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

type Rule = Omit<Check, 'observations' | 'status'>

type Evidence = {
  report: Report
  registry: ReadonlyMap<string, Diagnostic>
  /** One validated reading per measured fact. */
  cache: Map<string, HealthObservation>
}

/**
 * Index the built-in and additional diagnostics by fact.
 * @param extensions - Additional diagnostic providers.
 * @returns Providers keyed by identifier.
 * @throws For a duplicate provider identifier.
 */
function register(extensions: readonly Diagnostic[]) {
  const registry = new Map<string, Diagnostic>()
  for (const provider of [...diagnostics, ...extensions]) {
    if (registry.has(provider.id))
      throw Error('Duplicate diagnostic ' + provider.id)
    registry.set(provider.id, provider)
  }
  return registry
}

/**
 * Measure a fact once and reuse its validated reading afterwards.
 * @param fact - Diagnostic identifier named by a rule.
 * @param evidence - Report, providers and earlier readings.
 * @returns Validated reading of the fact.
 * @throws For an unknown provider or an invalid reading.
 */
async function observe(fact: string, evidence: Evidence) {
  const provider = evidence.registry.get(fact)
  if (!provider) throw Error('Unknown diagnostic ' + fact)
  const reading =
    evidence.cache.get(fact) ??
    observationSchema.parse(await provider.measure(evidence.report))
  evidence.cache.set(fact, reading)
  return reading
}

/**
 * List the conditions of a rule, whether all or any of them must hold.
 * @param rule - Configured health rule.
 * @returns Conditions in configured order.
 */
function termsOf(rule: Rule) {
  const { conditions } = rule
  return 'all' in conditions ? conditions.all : conditions.any
}

/**
 * Observe every fact of a rule, in order, before any rule is applied.
 * @param rule - Configured health rule.
 * @param evidence - Report, providers and earlier readings.
 * @returns A clear check, or an unknown one when any fact has no value.
 * @throws For an unknown provider or an invalid reading.
 */
async function inspect(rule: Rule, evidence: Evidence): Promise<Check> {
  const observations: HealthObservations = {}
  for (const term of termsOf(rule))
    observations[term.fact] = await observe(term.fact, evidence)
  const missing = Object.values(observations).some((o) => o.value === null)
  return { ...rule, observations, status: missing ? 'unknown' : 'clear' }
}

/**
 * Observe the facts of each rule in configured order.
 * @param rules - Configured health rules.
 * @param evidence - Report, providers and earlier readings.
 * @returns One clear or unknown check per rule.
 * @throws For an unknown provider or an invalid reading.
 */
async function inspectAll(rules: readonly Rule[], evidence: Evidence) {
  const checks: Check[] = []
  for (const rule of rules) checks.push(await inspect(rule, evidence))
  return checks
}

/**
 * Apply the rules whose evidence is complete to the measured facts.
 * @param checks - Checks with their observations.
 * @param cache - One validated reading per measured fact.
 * @returns Identifiers of the rules whose conditions matched.
 * @throws For rule execution errors.
 */
async function matched(
  checks: readonly Check[],
  cache: ReadonlyMap<string, HealthObservation>,
) {
  const engine = new Engine()
  for (const { id, conditions, status } of checks)
    if (status === 'clear') engine.addRule({ conditions, event: { type: id } })
  const result = await engine.run(
    Object.fromEntries([...cache].map(([key, item]) => [key, item.value])),
  )
  return new Set(result.events.map((e) => e.type))
}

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
  const cache = new Map<string, HealthObservation>()
  const evidence = { report, registry: register(extensions), cache }
  const checks = await inspectAll(policy.rules, evidence)
  const matches = await matched(checks, cache)
  return checks.map((check) =>
    matches.has(check.id) ? { ...check, status: 'review' } : check,
  )
}
