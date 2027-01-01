# Quality gates

## Staged changes

`pnpm install --frozen-lockfile` installs Husky through the root `prepare` script. `git config --get core.hooksPath` should print `.husky/_`. Run `pnpm prepare` to restore the hook after an install that skipped scripts.

Stage the intended hunks with `git add -p`. Run `pnpm check:staged` to preview the hook, then inspect `git diff --cached`. lint-staged hides unstaged hunks on partially staged files, runs Prettier on supported files, runs ESLint with fixes and zero warnings on code, and verifies the final formatting. Fix any errors and stage your corrections before retrying. Use `pnpm format` to format the workspace or `pnpm format:check` to check it without writing. Generated reports, lockfiles and replay inputs are preserved.

## Coverage inventory

The [inventory check](../scripts/coverage-inventory.ts) requires a sibling test and a coverage record for every implementation, including `.mjs` and `.cjs`. Vitest always omits its own configuration and setup entries. Keep `vitest.config.ts` and `scripts/unit.setup.ts` import-only. Their tested logic lives in [test-config.ts](../scripts/test-config.ts) and [unit-environment.ts](../scripts/unit-environment.ts).

## Purpose

Use these checks to protect the integrity of comparisons, keep dependencies acyclic and catch performance regressions in role reports. Run them from the workspace root using the pnpm version in `package.json`.

## Structure

| Command                 | Contract                                                                                                                                                                                                                            | Local evidence                        |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `pnpm test:unit`        | Run isolated cases with an in-memory filesystem.                                                                                                                                                                                    | Vitest unit project                   |
| `pnpm test:integration` | Check real Git, installed binaries, templates and repository policy.                                                                                                                                                                | Vitest integration project            |
| `pnpm check:staged`     | Format staged content, lint code and verify formatting.                                                                                                                                                                             | Git index                             |
| `pnpm check`            | Build every package, format-check, type-check, lint without warnings, find dead code, measure duplication, run Vitest and enforce 95% coverage on lines, statements, branches and functions independently in every production file. | `coverage/index.html`                 |
| `pnpm deadcode`         | Run Knip twice: once over everything, once with `--production` over shipped code only. Any unused file, dependency or export fails.                                                                                                 | Console output                        |
| `pnpm duplication`      | Run jscpd in strict mode over source and tests. More than 0.25% duplicated lines fails.                                                                                                                                             | Console output                        |
| `pnpm test:performance` | Run the isolated large-history benchmark after building.                                                                                                                                                                            | `test-results/performance.json`       |
| `pnpm test:mutation`    | Mutate paired savings, repository and replay outcomes, reference bands and diagnostics. Break below 85% overall across these five modules.                                                                                          | `test-results/mutations/report.json`  |
| `pnpm test:playwright`  | Regenerate the demo, check accessible role views, keyboard controls, charts, data bindings, narrow screens and cancellation in a 10,003-commit offline report.                                                                      | `test-results/playwright/` on failure |
| `pnpm test:replay`      | Exercise Git, the Mastra workflow, an in-process model fixture and isolated Docker acceptance. Reimport the resulting measurements, including the ordered write trace.                                                              | Vitest console output                 |

The standard CI matrix runs `pnpm check` on Windows and Linux. Ubuntu with Node 24 also runs the performance, mutation and browser checks. The replay integration suite requires a running Docker engine with the fixture image `node:24` available locally. It runs separately.

## Protecting main

[CI](../.github/workflows/ci.yml) runs on pull requests to `main`, merge groups, manual dispatch and pushes to `main`. The **CI gate** job runs after the verification matrix and integration job. It fails unless both report success. When adding a new job, add it to the gate's dependencies and check its result. The Linux Node 24 job attaches the tested package and checksum to main builds. Distribute artifacts only from successful runs.

The [main branch ruleset](../.github/rulesets/main.json) blocks deletion and force pushes, and requires a pull request and a successful, up-to-date **CI gate** check from GitHub Actions. It is active on GitHub. Committing a change to this file alone does not change enforcement. An administrator inspects the active rulesets and updates the ruleset to match.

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

ESLint limits every function to a cyclomatic complexity of 3, in production code and in tests. It counts each `if`, loop, `case`, ternary, `&&`, `||`, `??`, `?.` and default parameter value, and measures each callback separately. There are no exceptions. Split a function into named steps, or replace a chain of conditions with a lookup, when it goes over. In tests, read an optional value through a helper that fails when it is missing instead of chaining `?.` inside an assertion.

[Complexity checks](../scripts/complexity.test.ts) also apply SonarJS cognitive complexity to production TypeScript and fail above 15. The [legacy limits](../scripts/complexity-limits.json) list is empty and stays empty. These source checks are independent of the configurable Git history thresholds.

### Dead code and duplication

[Knip](../knip.json) traces imports from each package's public entry. The dashboard adds its browser entry and its role worker, which esbuild bundles and no module imports. Replay step folders are entries because the [Mastra conventions](../scripts/mastra-conventions.test.ts) require each to export its schemas. Two exceptions are deliberate:

- `packages/analysis/src/babel-structure.ts` is left out of the production run. It ships nowhere and serves as the reference the tree-sitter tests compare against.
- Dependencies that `apps/cli` only bundles or marks external, and grammars that `packages/analysis` loads by file path, are listed under `ignoreDependencies`.

Remove what Knip reports. Add an exception only for code that is loaded by name or path at runtime, and say why here. Mark an enum member that is read through `Object.values` with `@public`.

[jscpd](../.jscpd.json) counts a clone from 30 tokens and 5 lines, in TypeScript and JavaScript, tests included. jscpd 5 no longer counts whitespace and newline tokens, so 35 finds what jscpd 4 found at its default of 50, and 50 hides more than half of the clones. A sweep put the useful floor at 30. A trial at 25 found about 40 clones worth consolidating, which were fixed once, and about as many that could not be: functions that only share a parameter list, mock and hook scaffolding, and end-to-end tests that recompute an expected value on purpose. Run `pnpm exec jscpd . --min-tokens 25 --threshold 100` now and then as an advisory check. Strict mode keeps comments in the comparison. When a change pushes the total over 0.25%, share the repeated fixture or helper instead of raising the threshold.

Shared test setup lives in a `name.fixtures.ts` module beside the tests that use it. A fixtures module follows every source rule, including its own colocated `name.fixtures.test.ts`. Package builds and the Knip production run leave it out. Keep fixtures inside their package and out of its public entry.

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
