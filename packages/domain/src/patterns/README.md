# Structural patterns

## Purpose

Hold one file set per structural pattern. A new pattern is a reviewed contribution to this folder, not a runtime setting. Every scan of every user runs the catalog, so each pattern must be precise, explain its threshold and prove its matches on both parsers.

## Structure

Each pattern uses the slug of its persisted identifier, from `patternSlug('Long Parameter List')`, as the prefix for three files:

| File                   | Holds                                                                              |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `<slug>.ts`            | The definition: summary, signature, threshold, rationale, remediation and Spanish. |
| `<slug>.test.ts`       | Its anchor role, measure, threshold and chart metric.                              |
| `<slug>.examples.json` | Source samples with the findings a scan reports for each, under both parsers.      |

Register the definition in the [catalog](../patterns.ts): append its identifier to `patternIds` and map it in `definitions`. Released identifiers are stored in reports, so never rename or reorder them. [Long Parameter List](long-parameter-list.ts) is a compact model to copy.

## Expectations

A contribution may use only what the current release defines. Anything else is a maintainer change to the [schema](../pattern-schema.ts), both parser bindings and the configuration, and needs an issue first.

- **Roles:** `function`, `parameter`, `loop`, `conditional`, `branch`, `switch`, `case` and `documentation`. A `branch` is an `else if` or `elif` that continues the chain of the first conditional. Its count covers the whole chain, and it adds no conditional depth.
- **Measures:** `span` and `depth` of the root capture, and `count` or `missing` of a direct child capture.
- **Thresholds:** a fixed `value`, or one of `longMethodLines`, `maxParameters`, `switchCases`, `nestedConditions` and `cascadeBranches` plus an optional offset.
- **Query depth:** evaluation reads the query root and its direct children. Deeper children are validated but ignored.
- **Direct children follow each grammar.** A child pair the catalog does not use yet can count differently. Tree-sitter wraps an `else` branch in `else_clause`, so `if (a) {} else while (a) {}` has a direct `loop` child in Babel and none in tree-sitter. The examples suite fails on such a split, and resolving it takes a layout entry in the tree-sitter binding.

The `rationale` says why the threshold sits where it does. Spanish text covers the same fields as English, and the schema rejects a translation that adds or drops `metric` or `review`.

Examples need at least one sample that reports and one that does not. Each report pins the line of the matched node and the measured value. A sample may override threshold settings to stay short, and may set the `documentation` mode. Prefer near misses for no-match samples, such as five parameters at a limit of five.

The [examples suite](../../../analysis/src/pattern-examples.integration.test.ts) runs each sample through the tree-sitter evaluator for its `syntax`, which must report the pinned findings. JavaScript and TypeScript samples also run through Babel, and both evaluators must measure every function alike. Python and Go have no second parser, so write their expected findings by hand before running the suite, and give each pattern at least one Python and one Go sample. The [tree-sitter suite](../../../analysis/src/tree-sitter.test.ts) checks that the printed query compiles for the TypeScript, Python and Go grammars, and that TypeScript queries anchor on the same nodes as the evaluator. One exception: a query cannot tell the `if` of an `else if` from a nested `if`, so a conditional query also matches branches, and `@branch` captures only the first link of a chain. The evaluator skips branches as anchors and counts the whole chain. The printed Go switch query does not compile, because a type switch holds only type cases and a query cannot pair each switch with its own case types. Python and Go do not measure missing documentation yet. The evaluators are authoritative. A printed query is checked for compiling and anchoring only.

A reviewer also asks whether the pattern is worth a note in most codebases, whether its advice is actionable, and whether a scan of a real project is quiet enough.

## Example

Long Parameter List counts `@parameter` children of each function and reports one above `maxParameters`. Its examples show six parameters reporting `{ "line": 1, "value": 6 }`, five parameters and a TypeScript `this` parameter staying quiet, and `maxParameters: 1` making two parameters report.

**Check from root** · `pnpm exec vitest run packages/domain/src/patterns packages/analysis/src/pattern-examples.integration.test.ts packages/analysis/src/tree-sitter.test.ts`
