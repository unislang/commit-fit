# Workflow compiler

## Purpose

Convert a host-supplied catalog and JSON-compatible definitions into typed Mastra workflow graphs.

## Structure

[definition.schema.ts](definition.schema.ts) validates the DSL. [word.ts](word.ts) adapts steps. [compile.ts](compile.ts) wires inputs. Export through [index.ts](index.ts).

## Expectations

Reject missing, forward or ambiguous references. Keep trusted runtime bindings separate from JSON data.

## Example

When changing auto-wiring, exercise one unambiguous field, duplicate sources and an explicit binding in [compiler tests](compile.test.ts).

**Check from root** · `pnpm exec vitest run packages/composition/src/compile.test.ts`
