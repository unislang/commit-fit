# Workspace quality and demonstration tools

## Purpose

Maintain repeatable example data and checks that span package boundaries.

## Structure

| Change                     | Start here                                                                                                                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Format staged files        | [pre-commit checks](staged-files.integration.test.ts) · [hook](../.husky/pre-commit)                                                                                               |
| Enforce contracts          | [architecture](architecture.test.ts) · [documentation](documentation.test.ts) · [Mastra layout](mastra-conventions.test.ts) · [test structure](test-structure.integration.test.ts) |
| Review quality             | [complexity](complexity.test.ts) · [limits](complexity-limits.json) · [performance](report-performance.test.ts)                                                                    |
| Build examples or releases | [demo](generate-demo.ts) · [credits](notices.ts) · [installation](distribution.test.ts)                                                                                            |

The [test configuration](test-config.ts) validates [coverage inventory](coverage-inventory.ts). The [unit environment](unit-environment.ts) isolates filesystem calls and subprocesses.

## Expectations

Run from the workspace root. Use synthetic fixtures. Keep thresholds strict. Remove obsolete complexity exceptions when a function improves.

## Example

For a new domain, register the public dependency edges and add its README and sibling tests. Run [extra suites](../docs/quality-gates.md) when changing measured behavior.

**Check from root** · `pnpm exec vitest run scripts/architecture.test.ts scripts/documentation.test.ts`
