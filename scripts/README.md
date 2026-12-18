# Workspace quality and demonstration tools

## Purpose

Maintain repeatable example data and checks that span package boundaries.

## Structure

- [Documentation checks](documentation.test.ts) cover module and function contracts and domain guides.
- [Mastra conventions](mastra-conventions.test.ts) verify step and barrel structure.
- [generate-demo.ts](generate-demo.ts) Generate a deterministic offline demonstration report with large changes and trial evidence.

## Expectations

Run tools from the workspace root. Keep demo inputs synthetic. The documentation check inspects TypeScript syntax without importing application modules.

## Example

Use `pnpm test:docs` for documentation checks, `pnpm demo` to rebuild the example and `pnpm check` for the full workspace gate.
