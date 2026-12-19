/** @file Expose common schemas, report types, defaults and metric helpers. */

export * from './discovery.js'
export * from './automation.js'
export * from './health.js'
export * from './sbom.js'
export * from './portfolio.js'
export * from './report.js'
export * from './metrics.js'
export * from './settings.js'
export * from './reporting.schema.js'
export * from './inventory.schema.js'
export { summarizeActivity } from './activity.js'
export { compare, summarize, verifyPairs } from './paired.js'
