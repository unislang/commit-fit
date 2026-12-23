# PR replay experiments

## Purpose

Compare baseline and candidate instruction sets on the same historical task using controlled agent trials.

## Structure

[Fixture](../../examples/replay/README.md) → [orchestration](src/README.md) → [runtime](src/mastra/README.md) → [outcomes](../reporting/src/replay-outcomes.ts).

```mermaid
flowchart LR
  T[Same task and base] --> B[Baseline]
  T --> C[Candidate]
  B --> A{Both accepted?}
  C --> A
  A -->|Yes| P[Compare paired costs]
  A -->|No| F[Keep failure evidence]
```

## Expectations

Keep the reference hidden. Require explicit permission for Docker checks. Include failed attempts in totals. Missing usage stays unknown.

## Example

Hold model, task and acceptance fixed when comparing guidance. Check [paired results](../../docs/replay.md#reading-the-evidence) before interpreting savings.

**Check from root** · `pnpm exec vitest run packages/replay`
