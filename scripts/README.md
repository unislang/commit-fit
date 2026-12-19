# Workspace quality and demonstration tools

## Purpose

Maintain repeatable example data and checks that span package boundaries.

## Structure

- [Distribution](distribution.test.ts) packs the release and checks an isolated offline npm installation.
- [Notices](notices.ts) gathers copyright and license text from the dependencies used by each bundle.
- [Architecture](architecture.test.ts) checks workspace dependencies and the runtime import graph.
- [Complexity](complexity.test.ts) records scores and enforces [legacy ceilings](complexity-limits.json).
- [Report benchmarks](report-performance.test.ts) compare cold, cached and filtered dashboard queries.
- [Documentation checks](documentation.test.ts) cover module and function contracts and domain guides.
- [Mastra conventions](mastra-conventions.test.ts) verify step and barrel structure.
- [generate-demo.ts](generate-demo.ts) Generate a deterministic offline demonstration report with large changes and trial evidence.

## Expectations

Run tools from the workspace root. Keep demo inputs synthetic. The documentation check inspects TypeScript syntax without importing application modules.

## Example

Use `pnpm test:docs` for documentation checks, `pnpm demo` to rebuild the example and `pnpm check` for the workspace gate. Run `pnpm test:performance` and `pnpm test:mutation` separately. See [quality gates](../docs/quality-gates.md) for budgets and evidence.
