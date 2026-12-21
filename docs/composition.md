# Compose Mastra workflows

[All guides](README.md) · [Compiler](../packages/composition/src/README.md) · [Author a composition](#author-a-composition)

`@commit-fit/composition` compiles ordered, JSON-compatible definitions into [Mastra dynamic workflow graphs](https://mastra.ai/reference/workflows/dynamic-workflow-definition). Mastra runs the graphs. Definitions name operations from a catalog supplied by the host. Only the host binds models, check commands, snapshots and other dependencies.

| Unit      | Contains                                              | Example                                |
| --------- | ----------------------------------------------------- | -------------------------------------- |
| Word      | A single native Mastra step with Zod object contracts | `compare-reference`                    |
| Paragraph | Words in execution order                              | `check-solution`                       |
| Page      | Words, paragraphs or earlier pages                    | `pr-replay`                            |
| Story     | Pages or earlier stories                              | A process invoking the same page twice |

## Follow the data

The [replay page](../packages/replay/src/mastra/workflows/pr-replay/workflow.ts) gives the agent an isolated environment. The historical solution is accessible only to the reference comparison. The acceptance scorer receives just three booleans.

| Step                    | Inputs                        | Result                                        |
| ----------------------- | ----------------------------- | --------------------------------------------- |
| `implement-task`        | Guidance variant              | Proposed edits, change flag and agent metrics |
| `compare-reference`     | Edits                         | Fraction of paths matching the reference      |
| `verify-implementation` | Edits and reference agreement | Whether the configured check passed           |
| `score-acceptance`      | Completed, changed and passed | Binary acceptance score                       |
| `measure-complexity`    | Edits                         | Complexity, delta and measured paths          |

For example, the following definition exports two results from a paragraph. `verify-implementation` receives `referenceMatch` from the preceding step and `edits` from the original paragraph input. The comparison step has no need to forward the edits.

```json
[
  {
    "kind": "paragraph",
    "id": "check-solution",
    "sequence": ["compare-reference", "verify-implementation"],
    "returns": ["referenceMatch", "passed"]
  }
]
```

## Author a composition

1. Create and test each word as a [native step](https://mastra.ai/reference/workflows/step). Use the [four-file layout](development.md#mastra-conventions). Give each word one independently testable outcome. Bind dependencies through its factory. A word should be usable without knowing which step runs before or after it.
2. Wrap each step in `word(step)`. This reads the schema metadata and registers the step as a one-step workflow when the host calls `register`.
3. Declare children before parents. Use `compile(words, definitions)` to validate the DSL and generate graphs. Register the words on a fresh Mastra instance and pass the graphs to `await mastra.addDynamicWorkflows(graphs)`. Mastra validates the connections against the live component schemas. Create runs with `mastra.getWorkflow(id).createRun()` and call `mastra.shutdown()` when finished.

The first call defines the input. Later calls receive matching fields from earlier outputs, falling back to the original input. A required field must have a guaranteed source. An ambiguous match requires a binding such as `{ "use": "scale", "bind": { "amount": "increment.count" } }`. An alias such as `{ "use": "double-next", "as": "again" }` lets a composition invoke one block twice. The last call defines the output by default. Use `returns` for a projection of uniquely named fields.

See the [runnable nested story and incompatible-schema tests](../packages/composition/src/index.test.ts). Run them with `pnpm exec vitest run packages/composition`.

## Scope

The current language supports sequential composition and top-level field mappings. Use separately named words for conversions. Keep values JSON-compatible and schemas within [Mastra's dynamic workflow support](https://mastra.ai/docs/workflows/dynamic-workflows), currently marked beta. Contract refinements stay in native steps. The compiler converts constrained nullable numeric fields to equivalent JSON Schema type arrays. Test each new contract through registration and execution.

The replay CLI uses a trusted plan in application code. Its experiment manifest selects tasks and guidance. It cannot install extra words or submit arbitrary workflow graphs.
