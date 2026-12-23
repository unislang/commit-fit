# Quality gates

## Staged changes

`pnpm install --frozen-lockfile` installs Husky through the root `prepare` script. `git config --get core.hooksPath` should print `.husky/_`. Run `pnpm prepare` to restore the hook after an install that skipped scripts.

Stage the intended hunks with `git add -p`. Run `pnpm check:staged` to preview the hook, then inspect `git diff --cached`. lint-staged hides unstaged hunks on partially staged files, runs Prettier on supported files, runs ESLint with fixes and zero warnings on code, and verifies the final formatting. Fix any errors and stage your corrections before retrying. Use `pnpm format` to format the workspace or `pnpm format:check` to check it without writing. Generated reports, lockfiles and replay inputs are preserved.

## Coverage inventory

The [inventory check](../scripts/coverage-inventory.ts) requires a sibling test and a coverage record for every implementation, including `.mjs` and `.cjs`. Vitest always omits its own configuration and setup entries. Keep `vitest.config.ts` and `scripts/unit.setup.ts` import-only. Their tested logic lives in [test-config.ts](../scripts/test-config.ts) and [unit-environment.ts](../scripts/unit-environment.ts).

## Purpose

Use these checks to protect the integrity of comparisons, keep dependencies acyclic and catch performance regressions in role reports. Run them from the workspace root using the pnpm version in `package.json`.

## Structure

| Command                 | Contract                                                                                                                                                                                       | Local evidence                        |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `pnpm test:unit`        | Run isolated cases with an in-memory filesystem.                                                                                                                                               | Vitest unit project                   |
| `pnpm test:integration` | Check real Git, installed binaries, templates and repository policy.                                                                                                                           | Vitest integration project            |
| `pnpm check:staged`     | Format staged content, lint code and verify formatting.                                                                                                                                        | Git index                             |
| `pnpm check`            | Build every package, format-check, type-check, lint without warnings, run Vitest and enforce 95% coverage on lines, statements, branches and functions independently in every production file. | `coverage/index.html`                 |
| `pnpm test:performance` | Run the isolated large-history benchmark after building.                                                                                                                                       | `test-results/performance.json`       |
| `pnpm test:mutation`    | Mutate paired savings, repository and replay outcomes, reference bands and diagnostics. Break below 85% overall across these five modules.                                                     | `test-results/mutations/report.json`  |
| `pnpm test:playwright`  | Regenerate the demo, check accessible role views, keyboard controls, charts, data bindings, narrow screens and cancellation in a 10,003-commit offline report.                                 | `test-results/playwright/` on failure |
| `pnpm test:replay`      | Exercise Git, the Mastra workflow, an in-process model fixture and isolated Docker acceptance. Reimport the resulting measurements, including the ordered write trace.                         | Vitest console output                 |

The standard CI matrix runs `pnpm check` on Windows and Linux. Ubuntu with Node 24 also runs the performance, mutation and browser checks. The replay integration suite requires a running Docker engine with the fixture image `node:24` available locally. It runs separately.

## Protecting main

[CI](../.github/workflows/ci.yml) runs on pull requests to `main`, merge groups, manual dispatch and pushes to `main`. The **CI gate** job runs after the verification matrix and integration job. It fails unless both report success. When adding a new job, add it to the gate's dependencies and check its result. The Linux Node 24 job attaches the tested package and checksum to main builds. Distribute artifacts only from successful runs.

The [main branch ruleset](../.github/rulesets/main.json) requires a pull request and a successful, up-to-date **CI gate** check from GitHub Actions. The repository must support private repository rulesets for GitHub to enforce it. Committing this file alone does not activate merge protection. An administrator can inspect existing rulesets and apply the definition once if absent.

```sh
gh api repos/unislang/commit-fit/rulesets
gh api --method POST repos/unislang/commit-fit/rulesets --input .github/rulesets/main.json
gh api repos/unislang/commit-fit/rules/branches/main
```

Confirm the active branch rules include both the required check and the pull request rule. For changes to an existing ruleset, update its ID with PUT instead of creating a duplicate.

## Expectations

[Architecture checks](../scripts/architecture.test.ts) parse source imports, literal dynamic imports, barrel exports and literal require calls. The package dependency table governs type-only imports too. Runtime cycles, private cross-package paths, reverse dependencies on the dashboard application and imports from shared UI into features fail the build. Add any new package explicitly and keep its public exports narrow. Computed module names and runtime plugin loading need separate review.

### Source limits

ESLint limits production files to 350 code lines and functions to 35. Blank lines and comments do not count. Test files have no file limit. The [test structure check](../scripts/test-structure.integration.test.ts) exempts only suite and case callbacks from the function limit.

The [remaining oversized functions](../scripts/function-size-limits.json) have individual ceilings. Staged lint uses the largest outstanding ceiling for each affected file. The workspace check measures every function, including anonymous callbacks, and rejects new, larger, duplicate or obsolete exceptions. Remove a ceiling when its function reaches 35 lines. Run `pnpm exec vitest run scripts/complexity.test.ts` to inspect the readings.

[Complexity checks](../scripts/complexity.test.ts) use ESLint cyclomatic complexity and SonarJS cognitive complexity on production TypeScript. Review cyclomatic scores above 10 in `test-results/complexity.json`. New scores over 15 in either measure fail. The [legacy limits](../scripts/complexity-limits.json) identify individual readings by path, declaration line and rule. An increased score, duplicate use of an allowance or a stale exception fails the gate. Lower the corresponding limit when simplifying a legacy function and delete it once the score reaches 15 or less. These source checks are independent of the configurable Git history thresholds.

Production TypeScript under each app or package source tree is limited to five declared parameters by `@typescript-eslint/max-params`. The documentation suite also checks exported interfaces, getters and setters. These workspace rules complement the history scanner, which reports changes to measured JavaScript and TypeScript functions in other repositories.

Property tests use fast-check to exercise interval overlap against a line-by-line reference, check paired trial eligibility and guard co-change limits. Stryker runs fresh mutations against the selected calculations. Inspect survivors for untested changes to denominators, guard conditions and missing measurements. Review equivalent mutations individually.

[Benchmarks](../scripts/report-performance.test.ts) compare full insights with the default Delivery and AI engineering views at 10,000, 20,000, 100,000 and 200,000 revisions. A linear history changes one of 100 rotating files per revision. Cold measurements include indexing. Repeated queries copy the selection, verify cached panel identity and take the median of seven runs. A final request changes the selection to the last 1,000 commits. The cold budget in milliseconds is 500 plus the revision count divided by 80. The repeat and filtered budgets are 100 and 250 ms respectively. The full export is a reference timing. Timings exclude fixture generation, Git operations, worker transport and browser rendering.

The same benchmark exercises the Engineering and Development panels with 600 commits of 30 files plus one commit just over the default cap. Disjoint paths must produce zero pairs. Repeated paths must yield all 435 pairs with 600 supporting IDs each. Each cold query has a two-second limit and a 64 MiB observed heap growth limit. `test-results/performance.json` records each delta. Garbage collection can produce a negative value, so this measurement cannot establish peak memory use.

## Example

Run the following after a clean install. Use `BROWSER_CHANNEL=msedge` in the environment to run the browser checks with a local Edge installation.

```sh
pnpm check
pnpm test:performance
pnpm test:mutation
pnpm test:playwright
pnpm test:replay
```

For a local self-scan use a separate output directory and compare the second scan with an uncached one. Verify the same selected commit IDs, findings, outcomes and diagnostics. Time of generation and cache counters can differ. Uncommitted files need an isolated snapshot to be part of a Git scan.
