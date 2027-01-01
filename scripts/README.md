# Workspace quality and demonstration tools

## Purpose

Hold the checks that span package boundaries, the ratchets that keep size and complexity from growing, and the tools that generate the demo and release notices. Package-specific tests live beside their source instead.

## Structure

| Change                     | Start here                                                                                                                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Format staged files        | [pre-commit checks](staged-files.integration.test.ts) · [hook](../.husky/README.md)                                                                                                |
| Enforce contracts          | [architecture](architecture.test.ts) · [documentation](documentation.test.ts) · [Mastra layout](mastra-conventions.test.ts) · [test structure](test-structure.integration.test.ts) |
| Review quality             | [complexity](complexity.test.ts) · [complexity limits](complexity-limits.json) · [function size limits](function-size-limits.json) · [performance](report-performance.test.ts)     |
| Build examples or releases | [demo](generate-demo.ts) · [credits](notices.ts) · [installation](distribution.test.ts)                                                                                            |
| Configure unit tests       | [test configuration](test-config.ts) · [coverage inventory](coverage-inventory.ts) · [setup](unit.setup.ts) · [environment](unit-environment.ts)                                   |
| Narrow unknown values      | [object guard](is-object.ts), shared by the coverage inventory, the architecture check and the [ESLint configuration](../eslint.config.ts)                                         |

The test configuration validates the coverage inventory. The unit setup loads the unit environment, which isolates filesystem calls and subprocesses before any test module imports them. Every module here has a colocated `*.test.ts`. [AGENTS.md](AGENTS.md) holds the test rules for this folder.

## Expectations

Run from the workspace root. Use synthetic fixtures. Keep thresholds strict. When a function improves, remove its entry from the limits files: the ratchet only allows existing exceptions to shrink.

## Example

For a new domain, register the public dependency edges and add its README and sibling tests. Run the [extra suites](../docs/quality-gates.md) when changing measured behavior.

**Check from root** · `pnpm exec vitest run scripts/architecture.test.ts scripts/documentation.test.ts`
