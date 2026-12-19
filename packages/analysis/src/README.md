# Analysis pipeline

## Purpose

Compute per-change measurements and aggregate them using the scanned revision graph.

## Structure

- [analyze-commit.ts](analyze-commit.ts) Convert raw Git patches and optional model reviews into normalized commit records.
- [automation.ts](automation.ts) Identify repository automation and compare secret metadata without reading values.
- [complexity.ts](complexity.ts) Compare cyclomatic complexity and structural observations across source revisions.
- [function-contract.ts](function-contract.ts) checks declared parameter positions and JSDoc on configured implementations. Each nested function has independent return and throw evidence.
- [contributor-profiles.ts](contributor-profiles.ts) Link explicit corrective references to unambiguous ancestors and aggregate review signals.
- [dependencies.ts](dependencies.ts) Extract declared dependencies from supported manifest formats without executing tooling.
- [health.ts](health.ts) Measure repository diagnostics and apply configured JSON rules.
- [index.ts](index.ts) Export the repository analysis pipeline and diagnostic extension types.
- [inventory.ts](inventory.ts) Discover project roots and associate changes with historical tooling and language metadata.
- [patch-signals.ts](patch-signals.ts) Verify added operations against bounded post-images and retain evidence locations.
- [sbom.ts](sbom.ts) Normalize SPDX package relationships and inventory quality indicators.
- [structure.ts](structure.ts) Track structural risk indicators inside individual function scopes.

## Expectations

Consume `inventory(reader, policy)(commit, message).commit` and the return value of `measureComplexity`. Their inputs are left unchanged. A missing or excluded source has no measured score. Extension facts must have unique IDs.

## Example

Use `const enriched = inventory(reader, policy)` once per scan. For each revision call `const { commit, projects } = enriched(change, message)`. Read `projects()` only when a detached snapshot is needed.
