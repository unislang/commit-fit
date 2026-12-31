/** @file Validate configuration, apply workspace defaults and define model connection presets. */

import { healthPolicy } from './health.js'
import { z } from 'zod'
import { syntaxes } from './syntax.js'
import { discoverySchema } from './inventory.schema.js'
import { reportingSchema } from './reporting.schema.js'

const name = z.string().trim().min(1)
const variable = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/)
const owner = z.string().regex(/^[a-z0-9][a-z0-9-]*$/i)
export const repositoryName = z
  .string()
  .regex(
    /^[a-z0-9][a-z0-9-]*\/(?!\.{1,2}$)[a-z0-9_.-]+$/i,
    'Expected owner/repository',
  )
export const githubSchema = z.strictObject({
  hostname: z.hostname().toLowerCase().default('github.com'),
  executable: name.default('gh'),
  sbom: z.boolean().default(false),
  compareSecrets: z.boolean().default(false),
  workflowFiles: z.array(name).default(['.github/workflows/*.{yml,yaml}']),
  dependabotFiles: z.array(name).default(['.github/dependabot.{yml,yaml}']),
  retries: z.int().min(0).max(5).default(2),
  maxRetryAfterSeconds: z.int().min(0).max(3600).default(90),
  timeoutMs: z.int().positive().max(2147483647).default(60000),
  cloneIntervalMs: z.int().nonnegative().max(2147483647).default(1000),
  apiIntervalMs: z.int().nonnegative().max(60000).default(100),
  cloneTimeoutMs: z.int().nonnegative().max(2147483647).default(0),
  auth: z.enum(['auto', 'oauth', 'token']).default('auto'),
  tokenEnv: variable.optional(),
  envFile: z.union([name, z.literal(false)]).optional(),
  organizations: z.array(owner).default([]),
  includeArchived: z.boolean().default(false),
  includeForks: z.boolean().default(false),
  repositories: z.array(repositoryName).default([]),
})
export type GitHubSettings = z.infer<typeof githubSchema>
const positive = z.int().positive()
const patterns = z.array(name)
const bounds = z
  .array(z.int().nonnegative())
  .min(1)
  .refine(
    (values) => values.every((value, i) => value > (values[i - 1] ?? -1)),
    'Expected increasing bucket limits',
  )
export const rangesSchema = z.strictObject({
  files: bounds.default([0, 1, 3, 5, 10, 20, 50, 100, 250, 500, 1000, 5000]),
  lines: bounds.default([
    0, 10, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 50000, 100000,
  ]),
})
export type RangeBuckets = z.infer<typeof rangesSchema>
/** Which functions must carry documentation. */
export const documentationModeSchema = z.enum(['off', 'exports', 'named'])
export type DocumentationMode = z.infer<typeof documentationModeSchema>
/** A glob of files and the language that parses them. */
export const languageRuleSchema = z.strictObject({
  match: name,
  syntax: z.enum(syntaxes),
})
export type LanguageRule = z.infer<typeof languageRuleSchema>
/** Complexity measurement: languages, limits and pattern thresholds. */
export const complexitySchema = z.strictObject({
  enabled: z.boolean().default(true),
  languages: z.array(languageRuleSchema).default([
    { match: '**/*.{js,mjs,cjs,jsx}', syntax: 'jsx' },
    { match: '**/*.{ts,mts,cts}', syntax: 'ts' },
    { match: '**/*.tsx', syntax: 'tsx' },
    { match: '**/*.py', syntax: 'python' },
    { match: '**/*.go', syntax: 'go' },
  ]),
  exclude: patterns.default(['**/*.d.ts', '**/*.min.js']),
  batchFiles: positive.max(1000).default(32),
  warnIncrease: positive.default(5),
  longMethodLines: positive.default(50),
  maxParameters: z.int().nonnegative().default(5),
  documentation: documentationModeSchema.default('exports'),
  switchCases: positive.default(5),
  nestedConditions: positive.default(3),
  cascadeBranches: positive.default(2),
  maxBytes: positive.default(1000000),
})
export type ComplexitySettings = z.infer<typeof complexitySchema>
export const analysisSchema = z.strictObject({
  discovery: discoverySchema.prefault({}),
  importAliases: z.record(name, name).default({}),
  rootPolicy: z.enum(['inventory', 'review']).default('inventory'),
  activityDays: positive.max(36500).default(30),
  tagRules: z.record(name, patterns).default({
    'Node manifest': ['**/package.json'],
    'Maven manifest': ['**/pom.xml'],
    'Dependency lock': [
      '**/{package-lock.json,pnpm-lock.yaml,yarn.lock,bun.lock,Cargo.lock,poetry.lock,composer.lock,go.sum}',
    ],
    CI: ['**/.github/workflows/**', '**/.gitlab-ci.yml', '**/Jenkinsfile'],
    Container: ['**/Dockerfile*', '**/{docker-compose,compose}.{yml,yaml}'],
    Database: ['**/*.sql', '**/migrations/**'],
    'Security-sensitive': [
      '**/{auth,security,oauth,permissions,credentials}/**',
      '**/{auth,permissions,security,session}.*',
    ],
    Infrastructure: ['**/*.{tf,tfvars}', '**/{helm,k8s,kubernetes}/**'],
    'API contract': [
      '**/*.{proto,graphql,graphqls}',
      '**/{openapi,swagger}.{yaml,yml,json}',
    ],
  }),
  complexity: complexitySchema.prefault({}),
  tooling: patterns.default([
    '**/.github/**',
    '**/.gitlab-ci*',
    '**/Dockerfile*',
    '**/Makefile',
    '**/package.json',
    '**/{*.lock,*-lock.json,*-lock.yaml,*.lockb}',
    '**/*.config.*',
    '**/tsconfig*',
    '**/pom.xml',
    '**/Cargo.toml',
    '**/go.mod',
  ]),
  tests: patterns.default([
    '**/{test,tests,spec,specs,__tests__}/**',
    '**/*.{spec,test}.*',
    '**/{test,spec}_*',
    '**/*_{test,spec}.*',
  ]),
  docs: patterns.default(['**/*.{md,rst,txt}']),
  code: patterns.default([
    '**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts,py,rb,rs,go,java,cs,cpp,c,php,swift,kt,vue,sql}',
  ]),
  components: z
    .array(
      z.strictObject({
        match: name,
        feature: name,
        scope: z.string().regex(/^[a-z0-9._-]{1,20}$/),
        area: name.optional(),
      }),
    )
    .default([]),
  folderDepth: positive.default(1),
  featureRoots: patterns.default(['src', 'lib', 'packages', 'apps']),
  largePatch: positive.default(400),
  testGap: positive.default(80),
  dynamicExecution: z.boolean().default(true),
  disabledChecks: z.boolean().default(true),
  pairing: z
    .strictObject({
      minimumCommits: positive.default(5),
      minimumLinked: positive.default(2),
      minimumShare: z.number().min(0).max(1).default(0.2),
    })
    .prefault({}),
})
export type AnalysisSettings = z.infer<typeof analysisSchema>
export const gitSchema = z.strictObject({
  executable: name.default('git'),
  context: z.int().nonnegative().default(2),
  maxBuffer: positive.default(128 * 1024 * 1024),
})
export type GitSettings = z.infer<typeof gitSchema>
const profileSchema = z.strictObject({
  url: z
    .url()
    .refine((value) => {
      const url = new URL(value)
      return (
        ['http:', 'https:'].includes(url.protocol) &&
        [url.username, url.password, url.search, url.hash].every(
          (part) => part === '',
        )
      )
    }, 'Expected a plain HTTP(S) API base URL')
    .optional(),
  model: name.optional(),
  keyEnv: variable.optional(),
  timeoutMs: positive.max(2147483647).optional(),
  maxDiffChars: positive.optional(),
  temperature: z.number().min(0).max(2).optional(),
})
export const presets = new Map([
  ['lmstudio', 'http://127.0.0.1:1234/v1'],
  ['ollama', 'http://127.0.0.1:11434/v1'],
])
export const inferenceDefaults = {
  timeoutMs: 120000,
  maxDiffChars: 16000,
  temperature: 0,
}
export const cacheSchema = z.strictObject({
  directory: name,
  analysis: z.boolean().default(true),
  reviews: z.boolean().default(false),
  clones: z.boolean().default(false),
  coordinate: z.boolean().default(true),
  quotaGroup: name.default('shared'),
  revision: name.default('1'),
  ttlHours: positive.max(87600).default(168),
  lockTimeoutMs: positive.max(60000).default(5000),
})
export type CacheSettings = z.infer<typeof cacheSchema>
export const settingsSchema = z.strictObject({
  cache: cacheSchema.optional(),
  health: healthPolicy.prefault({}),
  github: githubSchema.prefault({}),
  reporting: reportingSchema.prefault({}),
  provider: name.default('offline'),
  providers: z.record(name, profileSchema).default({}),
  analysis: analysisSchema.prefault({}),
  ranges: rangesSchema.prefault({}),
  git: gitSchema.prefault({}),
  limit: positive.optional(),
  failOn: z.enum(['medium', 'high']).optional(),
  out: name.default('.commit-fit'),
})
export type Settings = z.infer<typeof settingsSchema>
export type ReviewOptions = z.infer<typeof profileSchema> & {
  provider: string
  allowRemote?: boolean
}
export const defaults = settingsSchema.parse({})
