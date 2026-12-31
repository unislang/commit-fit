/** @file Generate a deterministic offline demonstration report with large changes and trial evidence. */

import { summarizeActivity, type Report } from '@commit-fit/domain'
import { readFileSync } from 'node:fs'
import {
  evaluateHealth,
  parseSbom,
  compareSecretDates,
} from '@commit-fit/analysis'
import { writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { compile } from '@commit-fit/analysis'
import { analyze, measureComplexity } from '@commit-fit/analysis'
import { dashboard } from '@commit-fit/dashboard'

import { inventory } from '@commit-fit/analysis'
import { defaults, type Project, type Commit } from '@commit-fit/domain'
/**
 * Enforce fixture assumptions during demo construction.
 * @param value - Possibly missing sample.
 * @returns The available fixture value.
 * @throws If the expected fixture is absent.
 */
export function required<T>(value: T | undefined): T {
  if (value === undefined) throw Error('Invalid sample')
  return value
}
const commits: Commit[] = []
const client =
  'apps/storefront/workspaces/identity/session-management/client/package.json'
const manifest = new Map([
  ['package.json', '{"dependencies":{"@mastra/core":"1","zod":"4"}}'],
  ['pnpm-workspace.yaml', ''],
  ['eslint.config.ts', ''],
  ['vitest.config.ts', ''],
  [client, '{"dependencies":{"react":"19"}}'],
  [
    'services/catalog/pom.xml',
    '<project><dependency><groupId>org.example</groupId><artifactId>search</artifactId></dependency></project>',
  ],
  ['services/etl/pyproject.toml', ''],
  ['services/etl/uv.lock', ''],
  ['services/etl/ruff.toml', ''],
  ['services/mobile/build.gradle.kts', ''],
])
let projects: Project[] = []
const enrich = inventory(
  {
    /**
     * Expose fixture manifests as a repository tree.
     * @returns Sample paths and sizes.
     */
    tree: () => [...manifest.keys()].map((path) => ({ path, bytes: 40 })),
    /**
     * Resolve requested paths from the fixture manifest map.
     * @param _ - Unused revision selector.
     * @param paths - Requested sample paths.
     * @returns Fixture source pairs.
     * @throws If a requested fixture is missing.
     */
    sources: (_, paths) =>
      new Map(
        paths.map((path) => [path, { after: required(manifest.get(path)) }]),
      ),
  },
  defaults.analysis.discovery,
)
const leadPaths = new Map([
  [79, 'services/catalog/Search.java'],
  [78, 'services/etl/orders.py'],
  [77, 'services/mobile/Payment.kt'],
  [82, client],
  [81, 'services/catalog/pom.xml'],
])
/**
 * Name one fixture of the large catalog migration.
 * @param n - File position after the first.
 * @returns Repository-relative path in one of five rotating folders.
 * @throws If the fixture folder is missing.
 */
function fixturePath(n: number) {
  const folder = ['catalog', 'store', 'mobile', 'search', 'backup'][n % 5]
  return required(folder) + '/fixtures/item-' + String(n) + '.json'
}
/**
 * Name a later file of an ordinary commit: the retry policy that accompanies
 * every fourth commit, or a numbered sibling of the area's source.
 * @param i - Commit number.
 * @param n - File position after the first.
 * @param path - Source path of the commit's area.
 * @returns Repository-relative path.
 */
function siblingPath(i: number, n: number, path: string) {
  return n === 1 && i % 4 === 0
    ? 'src/checkout/retry-policy.ts'
    : path.replace(/(\.[^.]+)$/, '-' + String(n) + '$1')
}
/**
 * Name a file after the first one of a commit.
 * @param i - Commit number.
 * @param n - File position after the first.
 * @param path - Source path of the commit's area.
 * @returns Repository-relative path.
 * @throws If a fixture is missing.
 */
function laterPath(i: number, n: number, path: string) {
  return i === 79 ? fixturePath(n) : siblingPath(i, n, path)
}
/**
 * Name the first file of a commit, which a few commits replace with a manifest
 * or a source in another language.
 * @param i - Commit number.
 * @param path - Source path of the commit's area.
 * @returns Repository-relative path.
 */
function firstPath(i: number, path: string) {
  return leadPaths.get(i) ?? path
}
/**
 * Name one changed file of a synthetic commit.
 * @param i - Commit number.
 * @param n - File position within the commit.
 * @param path - Source path of the commit's area.
 * @returns Repository-relative path.
 * @throws If a fixture is missing.
 */
function filePath(i: number, n: number, path: string) {
  if (i === 80) return 'src/checkout/payment.ts'
  return n ? laterPath(i, n, path) : firstPath(i, path)
}
const areas = [
  ['checkout', 'src/checkout/payment.ts', 'validate payment retry limits'],
  ['catalog', 'src/catalog/search.ts', 'add filters to product search'],
  ['delivery', '.github/workflows/check.yml', 'update build matrix'],
  ['accounts', 'api/session.ts', 'renew expired sessions'],
  ['checkout', 'test/payment.spec.ts', 'cover declined payments'],
  ['storage', 'db/orders.sql', 'index archived orders'],
  ['docs', 'docs/install.md', 'clarify setup requirements'],
] as const
for (let i = 0; i < 84; i++) {
  const [feature, path, action] = required(
    areas[(i * 3 + Math.floor(i / 5)) % areas.length],
  )
  const name = required(
    ['Sam Lee', 'Morgan Hill', 'Alex Quinn', 'Drew Chen'][i % 4],
  )
  const date = new Date(
    Date.UTC(2024, 10, 1 + (i < 8 ? 4 * i : 5 * i - Math.max(0, i - 79))),
  ).toISOString()
  const subject =
    i === 79
      ? 'refactor(catalog): migrate catalog fixtures'
      : (i % 9 === 0 ? 'fix' : i % 5 === 0 ? 'feat' : 'chore') +
        '(' +
        feature +
        '): ' +
        (i === 80 ? 'match pending orders to retries' : action)
  const message =
    subject +
    ([12, 24, 36, 48, 60, 72].includes(i)
      ? '\n\nFixes: ' + required(commits[i - 4]).id
      : '')
  const files = Array.from(
    {
      length:
        i === 79 ? 2504 : required([1, 1, 2, 3, 4, 6, 9, 14, 25, 54][i % 10]),
    },
    (_, n) => ({
      path: filePath(i, n, path),
      binary: false,
      added: i === 79 ? 1 : 1 + ((i * 17 + n) % 39),
      deleted: i === 79 ? 1 : (i * 7 + n) % 15,
    }),
  )
  const c = analyze({
    id: createHash('sha1').update(date).digest('hex'),
    date,
    committedAt: date,
    name,
    email: required(name.split(' ')[0]) + '@example.org',
    parents: i ? [required(commits.at(-1)).id] : [],
    subject,
    message,
    files,
    diff: files
      .map((f, n) => {
        const start = String(3 + n + i)
        return [
          'diff --git a/' + f.path + ' b/' + f.path,
          '@@ -' +
            start +
            ',' +
            String(f.deleted) +
            ' +' +
            start +
            ',' +
            String(f.added) +
            ' @@',
          '-old\n'.repeat(f.deleted) +
            '+new\n'.repeat(f.added - 1) +
            (i % 19 === 0 && !n ? '+node.innerHTML = result' : '+new'),
        ].join('\n')
      })
      .join('\n'),
  })
  /**
   * Generate source with a controlled number of decision points.
   * @param decisions - Desired decision count.
   * @returns Synthetic function source.
   */
  const code = (decisions: number) =>
    'function validate(input){' +
    'if(input) return true;'.repeat(decisions) +
    'return false;}'
  if (i % 5 !== 0) {
    c.reviewed = 'full'
    if ([4, 12, 14, 22, 34, 43, 44, 47, 52, 64, 73, 74, 78, 82].includes(i))
      c.findings.push({
        rule: 'DIFF defect signal',
        severity: 'medium',
        detail:
          'Synthetic review · Verify the empty-input case and add a test for the expected result.',
      })
  }
  if (i === 79)
    c.summary =
      'Migrate the catalog fixtures to the new product format and update the Java reader.'
  if (i === 80) {
    c.summary =
      'Match pending orders against each payment retry before validation.'
  }
  // Include reductions on both sides of the configured complexity threshold.
  const reduction = i === 1 || i === 7
  const finalDecisions = i === 7 ? 11 : i % 9
  const firstBefore = reduction
    ? 17
    : i < 79 && (i % 19 < 4 || i % 16 === 0)
      ? 6
      : 2
  const nested =
    i === 80
      ? '\n'.repeat(82) +
        'function validate(orders,retries){for(const order of orders){\nfor(const retry of retries){if(order.id===retry.id)check(order)}}}'
      : undefined
  // Only the first file of a commit carries the commit's own complexity change.
  const first = {
    before: code(firstBefore),
    after: nested ?? code(finalDecisions),
  }
  const others = { before: code(2), after: nested ?? code(2) }
  const measured = measureComplexity(
    c,
    (paths) =>
      new Map(paths.map((path, index) => [path, index ? others : first])),
  )
  const enriched = enrich(measured, message)
  projects = enriched.projects()
  commits.push(enriched.commit)
}
const target = required(commits[80])
const trial = {
  measuredPaths: ['retry.ts'],
  acceptance: 1 as const,
  referenceMatch: 1,
  tools: { edit: 1 },
  failures: [],
  tokens: 3200,
  modelCalls: 6,
  toolCalls: 9,
  elapsedMs: 86000,
  complexity: 4,
}
const report: Report = {
  activity: summarizeActivity(commits, '2025-12-19'),
  automation: {
    workflows: ['.github/workflows/check.yml'],
    dependabot: ['.github/dependabot.yml'],
    comparison: {
      captured: '2025-12-19',
      keys: compareSecretDates(
        [
          { name: 'DEMO_REGISTRY', updated_at: '2025-12-08T00:00:00Z' },
          { name: 'DEMO_BUILD', updated_at: '2025-10-04T00:00:00Z' },
        ],
        [{ name: 'DEMO_REGISTRY', updated_at: '2025-07-01T00:00:00Z' }],
      ),
    },
  },
  sbom: parseSbom(
    JSON.parse(readFileSync('examples/dependencies.spdx.json', 'utf8')),
    'Synthetic demo',
    '2025-12-19',
  ),
  repo: 'Storefront · Synthetic demo',
  head: required(commits.at(-1)).id,
  generated: '2025-12-19',
  provider: 'Sample data',
  projects,
  revisions: [{ name: 'v1.0', commit: required(commits[40]).id }],
  evidence: [
    ...commits
      .slice(1)
      .filter((c) => c.files.some((f) => f.role === 'source' && f.added > 0))
      .map((c, index) => ({
        commit: c.id,
        source: 'Demo CI',
        kind: 'quality' as const,
        label: 'Mutation analysis',
        date: c.date,
        status: 'verified',
        measurements: {
          mutationScore: { before: 82, after: 82 + (index % 7 === 0 ? -1 : 1) },
        },
      })),
    {
      commit: target.id,
      source: 'Demo CI',
      kind: 'deployment',
      label: 'Checkout preview',
      date: target.date,
      status: 'Succeeded',
    },
    {
      commit: target.id,
      source: 'Demo reviews',
      kind: 'review',
      label: 'Retry throughput',
      date: target.date,
      status: 'Benchmark requested',
    },
  ],
  experiments: [
    {
      pr: 'Synthetic PR 24',
      head: target.id,
      base: required(commits[79]).id,
      provider: 'Example',
      model: 'Sample model',
      generated: target.date,
      baselineHash: 'demo-base',
      candidateHash: 'demo-new',
      results: [
        {
          id: 'Retry matching',
          commits: [target.id],
          oracle: 'docker',
          trials: Array.from({ length: 5 }, (_, round) => [
            {
              ...trial,
              variant: 'baseline' as const,
              acceptance: round === 4 ? (0 as const) : (1 as const),
              failures: round === 4 ? ['Retry budget exceeded'] : [],
            },
            {
              ...trial,
              variant: 'candidate' as const,
              tokens: 2400,
              complexity: 3,
              modelCalls: 4,
              toolCalls: 13,
              elapsedMs: 60000,
            },
          ]).flat(),
          summary: [
            {
              metric: 'tokens',
              medianSaved: 800,
              medianPercent: 25,
              pairs: 4,
              wins: 4,
              losses: 0,
            },
            {
              metric: 'complexity',
              medianSaved: 1,
              medianPercent: 25,
              pairs: 4,
              wins: 4,
              losses: 0,
            },
          ],
        },
      ],
    },
  ],
  ...compile(commits),
}
report.health = await evaluateHealth(report)
/**
 * Keep the checked-in demo portable without altering whitespace inside bundled template literals.
 * @param html - Standalone browser report with inline JavaScript.
 * @returns Report with LF line endings and all meaningful spaces and tabs intact.
 */
export function normalizeLineEndings(html: string) {
  return html.replaceAll('\r\n', '\n')
}
writeFileSync('examples/demo.html', normalizeLineEndings(dashboard(report)))
