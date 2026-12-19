# Compare guidance on a historical change

## Purpose

Prepare controlled baseline and candidate instructions against one local PR fixture.

## Structure

- [Experiment](experiment.json) binds the task and selected revisions.
- [Baseline](before/AGENTS.md) supplies common guidance.
- [Candidate instructions](after/llm.txt) and [skill](after/SKILL.md) add guidance.

## Expectations

Review every prompt, file and command before authorizing a replay. Preserve resource limits and keep reference files outside the agent context.

## Example

Follow the fixture procedure below to run a paired experiment.

This is a template for a two-revision CommonJS fixture. The base exports a function that passes negative inputs through, the head fixes it, and the base contains a check script that exercises both failure and success cases. The automated demonstration creates this repository temporarily, serves deterministic tool calls on loopback, and runs the compiled CLI. With Docker running and the `node:24` image already cached, use `pnpm test:replay` from the workspace root. No model weights are needed for the demonstration.

## Run an experiment

1. Copy [experiment.json](experiment.json) and the guidance files to a trusted directory. Set `pr` to a stable PR identifier and pin `base` and `head` to local full commit IDs. Use a strict ancestor of `head` as `base`. When branches have diverged, use their original branch point. Preparation rejects reversed or equal revisions, divergent tips and tasks without a mapped revision before any model call or container run. The example uses relative refs for convenience.
2. Enter each original task prompt and its editable Git paths under `files`. Use `context` for additional read-only text files from the base, including unchanged tests. Tasks start independently at base. Use separate manifests for tasks with different starting revisions.
3. Supply two ordered lists of guidance files relative to the manifest. Files can include AGENTS.md, llm.txt, SKILL.md and rule documents. The agent receives their concatenated text. Skill scripts and editor-specific rule engines are never executed. Keep task scope, model, settings and tests constant. Change one guidance element at a time to isolate its effect.
4. Choose a model with streaming chat and tool-call support. Review all guidance, selected files and test commands. Do not include secrets. Run the following from the workspace root after building.

```sh
node apps/cli/dist/index.js replay examples/replay/experiment.json --repo ../clamp --provider ollama --model YOUR_MODEL --allow-docker --out ./results/clamp
```

A run writes `replay.json` under the output directory. Use a distinct directory for each experiment. Generated edits are stored in full as text or null for deletion. They are never applied to the checkout. Keep the report private. The PR head is used for scoring only. The agent receives the task, guidance, path lists and whatever base files it requests. It cannot access Git, the host shell, the hidden head or arbitrary paths.

## Acceptance

The optional `check` runs its argument array in an already cached Docker image. Preinstall required dependencies in the image and pin its digest for reproducibility. Only selected files are mounted under /work, read-only. The container runs without network, with a read-only root, temporary scratch space and resource limits. Commands run outside the agent and require explicit `--allow-docker`. The base must fail and the reference must pass. A failed agent implementation is retained in results and causes CLI exit code 2. A configuration or infrastructure error aborts the experiment.

Omit `check` and `--allow-docker` to require exact agreement with every editable file at head. This mode rejects valid alternative implementations. Prefer independent acceptance tests when comparing different algorithms. The exact-file match scorer is still recorded in Docker mode.

## Reading the evidence

Each repetition alternates which variant runs first. Both start with a fresh Mastra controller, session and in-memory files. Trials record inputs by hash, resolved Git revisions and matching commits, implementation time, evaluation time, model invocations, tool invocations by name, token usage, generated edits, measured paths and complexity relative to the same base. `elapsedMs` measures the agent run. `evaluationMs` is the remaining trial time, including checks, scoring and workflow overhead. Neither metric measures human development time. Token counts come from provider usage reports.

Check pass rates before comparing costs. Each pair contributes savings only if both trials pass. Positive savings equal baseline minus candidate. A zero denominator has no percentage, missing token usage is excluded, and complexity requires the same measured paths. Each metric has its own comparable sample count, median paired savings, median paired percentage and win/loss counts. The per-task reference score measures exact file agreement, not functional quality. An accepted alternative can have low exact agreement.

Use multiple independent tasks and repeated pairs with the same model revision, provider, cache conditions and test image. Keep a held-out set of PRs to test generalization. Inspect failures and individual edits alongside medians. These are measurements of the selected experiment. A scripted fixture or one successful pair cannot establish that a guidance change improves real-world performance.
