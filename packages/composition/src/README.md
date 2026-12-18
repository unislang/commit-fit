# Workflow compiler

## Purpose

Convert a host-supplied catalog and JSON-compatible definitions into typed Mastra workflow graphs.

## Structure

- [compile.ts](compile.ts) Compile ordered step and workflow definitions into validated Mastra graphs.
- [definition.schema.ts](definition.schema.ts) Validate workflow hierarchy, step references and field bindings.
- [index.ts](index.ts) Expose composition definitions, the word adapter and the graph compiler.
- [word.ts](word.ts) Adapt one typed Mastra step to a reusable workflow block.

## Expectations

Preserve Zod input and output contracts. Explicit bindings resolve ambiguous field names. A composite can reference only permitted, previously declared blocks.

## Example

Wrap each native step with `word(step)`, then call `compile(words, definitions)`. The [composition guide](../README.md) explains nesting and bindings.
