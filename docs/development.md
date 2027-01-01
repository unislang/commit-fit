# Workspace development

[All guides](README.md) · [Workspace](#workspace) · [Mastra conventions](#mastra-conventions) · [Verification](#verification) · [Playwright dashboard checks](#playwright-dashboard-checks)

## Workspace

| Directory              | Responsibility                                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `apps/cli`             | Commander entry point, commands, scan orchestration and report storage                                               |
| `packages/domain`      | Report and AI schemas, search and range definitions                                                                  |
| `packages/git`         | Git access, title validation, rewrite planning and branch creation                                                   |
| `packages/analysis`    | Patch parsing, historical inventory, [change impact](change-impact.md), structural analysis and contributor profiles |
| `packages/reporting`   | Role views, entropy, co-change graphs and report data                                                                |
| `packages/ai`          | Mastra and AI SDK adapter                                                                                            |
| `packages/composition` | [Workflow DSL](../packages/composition/README.md), contract inference and Mastra graph generation                    |
| `packages/replay`      | PR task manifests, scoped agent tools, workflow execution and paired evaluation                                      |
| `packages/dashboard`   | HTML report, browser TypeScript, ECharts, Mermaid and CSS                                                            |
| `scripts`              | Generate synthetic examples and check workspace conventions                                                          |

pnpm links internal packages with `workspace:*`. Each package exports its compiled public API. Build one package and its dependencies with `pnpm --filter @commit-fit/dashboard... build`. The CLI bundles workspace code and ships its dashboard template alongside the executable. The build leaves the AI integrations as optional dependencies.

## Command layout

Each CLI command owns a folder under [apps/cli/src/commands](../apps/cli/src/commands/README.md) named for the command, so the tree mirrors what `--help` prints. `command.ts` registers the command and `index.ts` re-exports it. A subcommand nests as a subfolder of its group, as in `commands/github/scan`. Supporting modules sit beside the command that owns them. The [architecture test](../scripts/architecture.test.ts) requires both files in every command folder and keeps each barrel to re-exports of `./command.js`.

## Mastra conventions

Use [Mastra's documentation index](https://mastra.ai/llms.txt) and check the installed `@mastra/core` declarations when changing framework calls. Commit Fit uses the following layout for each [workflow step](https://mastra.ai/reference/workflows/step) under `src/mastra/workflows/<workflow>/steps/<step>/`. See [compare-reference](../packages/replay/src/mastra/workflows/pr-replay/steps/compare-reference) and [score-acceptance](../packages/replay/src/mastra/workflows/pr-replay/steps/score-acceptance).

| File                | Responsibility                                                                                  |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| `inputs.schema.ts`  | Declare the Zod input contract or re-export the previous step's output contract when identical. |
| `outputs.schema.ts` | Declare the serializable result and infer its TypeScript type where needed.                     |
| `step.ts`           | Define the step with `createStep`, bind its dependencies and validate its return value.         |
| `index.ts`          | Re-export the step and both schemas. Keep execution logic out of the barrel.                    |

Give each step one responsibility. Use a literal action and object ID such as `measure-complexity` and match its folder name. Add a sibling `*.test.ts` for each file. The [layout test](../scripts/mastra-conventions.test.ts) checks IDs, step modules and barrels during `pnpm check`. Review the scope of each step in code review.

The [replay plan](../packages/replay/src/mastra/workflows/pr-replay/workflow.ts) composes five steps into [Mastra dynamic workflows](https://mastra.ai/docs/workflows/dynamic-workflows). The [runtime](../packages/replay/src/mastra/index.ts) registers the graph in memory per task, creates a run per trial and accepts only successful results. Evaluation reconstructs the files from the base and rejects edits outside the task before running checks and [custom scorers](https://mastra.ai/docs/evals/custom-scorers).

Each trial initializes a dedicated [AgentController](https://mastra.ai/docs/harness/agent-controller) with a scoped Agent and in-memory file tools. Only evaluation sees the historical solution. The [patch reviewer](../packages/ai/src/mastra/agents/patch-reviewer.ts) is a standalone agent. It uses [structured output](https://mastra.ai/docs/agents/structured-output) with the review schema in the system prompt so local providers can use ordinary chat completions.

## Verification

See [quality gates](quality-gates.md) for dependency rules, complexity ceilings, randomized tests, mutation testing and role-query performance budgets. Run `pnpm test:performance` and `pnpm test:mutation` after the workspace build.

Run `pnpm check` for a dependency-ordered build, formatting, strict TypeScript, type-aware ESLint, dead-code and duplication checks, Vitest and coverage. The CI matrix checks Windows and Linux with Node 22 and 24. Run `pnpm test` for the build and coverage suite, or `pnpm coverage` after a build. View `coverage/index.html` for details.

Every implementation file has a sibling test, for example `packages/git/src/rewrite.ts` and `packages/git/src/rewrite.test.ts`. Vitest measures source TypeScript directly. The V8 gate requires **95% each for lines, branches, statements and functions in every file** across app and package source and build/demo scripts. Unimported source counts. Test files, type declarations, generated files and tool configuration are outside the gate. The CLI subprocess tests exercise a temporary repository and the provider tests use loopback mock responses.

## Playwright dashboard checks

Install a browser once with `pnpm exec playwright install chromium`. On Windows with Edge installed, set `$env:BROWSER_CHANNEL='msedge'` to use it. The [Playwright configuration](../playwright.config.ts) uses offline Chromium contexts, UTC and US number formatting. The tests run separately from the Vitest unit coverage gate.

| Command                                                          | Purpose                                                                                                                                                                                            |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test:playwright`                                           | Build the demo and run the full browser suite, including accessibility, mobile layouts, canvas interactions and local Git portfolios. CI runs this on Linux. `pnpm test:browser` remains an alias. |
| `pnpm test:playwright:bindings`                                  | Rebuild and run the report and time explorer binding tests.                                                                                                                                        |
| `pnpm exec playwright test --list`                               | List individual tests.                                                                                                                                                                             |
| `pnpm exec playwright test trends.bindings.e2e.test.ts --headed` | Watch the controlled history test after a build.                                                                                                                                                   |

#### Validate an existing repository scan

After `pnpm build`, point the following test at a trusted directory produced by `scan`. A portfolio member's directory also works. Supply the folder containing both `index.html` and `knowledge.json`. The test reads the files in place and leaves them unchanged. Without the variable it reads `examples/demo.html`.

```powershell
$env:COMMIT_FIT_REPORT_DIR = (Resolve-Path .\.commit-fit).Path
try {
  pnpm exec playwright test report.bindings.e2e.test.ts
} finally {
  Remove-Item Env:COMMIT_FIT_REPORT_DIR
}
```

The [report tests](../packages/dashboard/src/browser/report.bindings.e2e.test.ts) read the embedded JSON with page scripts disabled, validate its Zod schema and compare it with the saved snapshot when a directory is supplied. They open the interactive page separately and check active routes, IDs, control references, chart labels, data tables, author filtering, project cards, commit details, diagnostic evidence and available package and key metadata. Counts and ranges are recalculated from the report. The tests sample a commit and its first page of files and ranges. The [time explorer tests](../packages/dashboard/src/browser/trends.bindings.e2e.test.ts) use a fixed history with a UTC date boundary, offsetting complexity changes, missing observations, a merge, duplicate findings and a partial review.

For demo failures, inspect the screenshot and trace in `test-results/playwright` before rerunning. Open a trace with `pnpm exec playwright show-trace <path-to-trace.zip>`. Automatic screenshots and traces are disabled when `COMMIT_FIT_REPORT_DIR` is set. Treat assertion output and failure context as potentially sensitive.

The accessibility target is [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/). Automated axe and keyboard checks cover part of that target. Manual assistive technology testing and a review of the deployment are still needed for an accessibility assessment.
