/** @file Export the repository analysis pipeline and diagnostic extension types. */

export { automationInventory, compareSecretDates } from './automation.js'
export { evaluateHealth, diagnostics, type Diagnostic } from './health.js'
export { parseSbom } from './sbom.js'
export { analyze, clean } from './analyze-commit.js'
export { patchReader } from './patch-reader.js'
export { compile, baseline } from './contributor-profiles.js'
export {
  measureComplexity,
  compareComplexity,
  type GrammarSnapshot,
} from './complexity.js'
export { inventory } from './inventory.js'
export { importGraph } from './import-graph.js'
export {
  changeImpact,
  type ImpactModule,
  type ImpactStep,
  type LinkedTest,
} from './impact.js'
export {
  CoverageStatus,
  lineCoverage,
  type LineEvidence,
} from './line-coverage.js'
export {
  cyclicComponents,
  moduleStructure,
  type ModuleCoupling,
  type ModuleLinks,
  type ModuleStructure,
} from './module-structure.js'
