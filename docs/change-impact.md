# Change impact

[All guides](README.md) · [Run](#run) · [Read the signals](#read-the-signals) · [Limits](#limits)

**Which consumers could break, and what did the tests exercise?** Follow the arrows from a changed module toward its importers. Check the evidence at each stop.

```mermaid
flowchart LR
  A["Changed library"] --> B["Package export"]
  B --> C["Checkout service"]
  B --> D["Invoice worker"]
  C --> T["Service test"]
  D --> G["No test path found"]
  style G fill:#fff1e6,stroke:#a33a12,stroke-width:3px,color:#491600
```

An edit to the service test leaves the invoice question open. Check worker integration tests and execution data before adding a test.

## Run

Use the [source build](cli.md#run-from-source) or a CLI containing `impact`. This command reads local Git objects directly. No scan, checkout, install in the target repository or project execution is required.

```sh
commit-fit impact
commit-fit impact 0059eb0 --file packages/reporting/src/review-history.ts
commit-fit impact 0059eb0 --mermaid > impact.mmd
commit-fit impact 0059eb0 --json > impact.json
```

Omit the ID for HEAD. Supply a full or abbreviated commit ID to examine history. Run in the repository root or use `--repo`. Paths use Git spelling and forward slashes.

For execution evidence, collect Istanbul JSON from a clean checkout and retain the full commit ID with the artifact. Supply that recorded ID, even if HEAD has since moved.

```sh
commit-fit impact "$TESTED_SHA" --coverage coverage/coverage-final.json --coverage-commit "$TESTED_SHA"
```

Set `--coverage-root` to the original checkout root when the artifact contains absolute paths from another directory. The CLI checks the supplied ID against the selected commit. It cannot authenticate the artifact or detect local edits in the original run. Keep the workflow ID, suite selection, runner and result alongside it.

## Read the signals

| Observation                       | Review action                                                                                   |
| --------------------------------- | ----------------------------------------------------------------------------------------------- |
| Missed added lines                | Inspect the listed lines. Exercise the changed branch and assert its outcome.                   |
| Zero executed lines               | Confirm the suite included this consumer and instrumentation worked. Run its contract tests.    |
| No test path found                | Look for external, browser or generated tests. Add a focused case if behavior lacks protection. |
| Coverage unknown                  | Recover a matching artifact or rerun in an isolated, trusted environment.                       |
| Many consumers through one export | Check which symbols actually changed before widening review.                                    |

A **candidate test** is a file matching the configured test globs with an import path to a changed source. It may be a helper. `outsideTests` counts edits beyond the selected paths. A linked test can be unchanged, unexecuted or ineffective.

In TypeScript, import `CoverageStatus` and `LineEvidence` from `@commit-fit/analysis`. Check `coverage.status !== CoverageStatus.Unknown` before reading counters. The JSON values remain `unknown`, `zero`, `partial` and `full`.

**JSON** preserves all reachable `consumers`, including edges shared by multiple changed modules. In `modules` and `tests`, follow `via` toward the closest changed source. Follow a module’s `testVia` toward its nearest candidate. Distances count edges. Each path appears once even in a cycle. The terminal samples ten rows. Mermaid shows the first 30 files and shortens long labels.

**Coverage** uses the maximum statement count per start line. `added` counts instrumented start lines inside added or replaced Git ranges. `missedAdded` lists those with zero hits. Deleted lines and non-instrumented additions have no new execution measurement. Full line execution leaves assertion quality and branch coverage open.

## Commit Fit case study

Replayed the graph on 18 revisions through `b86d328`. Excluding the root inventory and four revisions without changed source modules left 13 changes. Two had no edits to linked tests. These observations describe this sample only.

| Revision                       | Changed sources | Direct + indirect consumers | Candidate tests | Edited candidates |
| ------------------------------ | --------------: | --------------------------: | --------------: | ----------------: |
| `0059eb0` reporting refactor   |               1 |                      1 + 15 |              19 |                 0 |
| `12e7fff` keyboard focus fix   |               1 |                       1 + 0 |               2 |                 1 |
| `a44ca2e` distribution changes |              88 |                      23 + 6 |             128 |                71 |

- **Reporting** · Five existing tests in `review-history.test.ts` passed in an isolated rerun of `0059eb0`. With instrumentation limited to `review-history.ts`, the run hit 13/13 instrumented additions, 109/109 lines and 110/111 branches. The missed branch was the empty-array fallback at line 158. The traversal initializes a child list for each commit, so this result alone gives little reason to suspect a defect. Execution for the 16 consumers remains unknown. This rerun is independent of historical CI.
- **Keyboard focus** · The edited Playwright test drove the page externally. It fell outside the import graph despite exercising the feature.
- **Distribution** · Four changed files without test paths were ESLint and Vitest configuration. Verify the jobs that load them before requesting unit tests.

## Limits

- The graph uses **post-change** JavaScript and TypeScript modules. Changes are relative to the first parent. The root is inventory. A missing shallow parent stops analysis. Deleted paths, old rename paths and unsupported files appear in `unassessed`.
- Resolution covers relative imports, re-exports, literal dynamic imports and literal `require` calls. Explicit type-only edges are excluded. Computed requests and unresolved local references appear in `diagnostics`. Other bare imports are external or unknown.
- Named package manifests supply root entries. Common `src/index` and `index` fallbacks appear in `diagnostics.inferred`. Pin an alias or subpath with `{"analysis":{"importAliases":{"@shop/tax":"libs/tax/public.ts"}}}`. The graph uses `analysis.tests` and the syntax, exclusions, batch and size settings under `analysis.complexity`.
- A graph is built on demand for one tree. Broad re-exports can inflate reach. Runtime wiring, cross-service contracts and tests outside the repository can hide dependencies. Keep full-suite safeguards. The existing scan’s **Test gap** rule remains a separate commit-level heuristic.

## Research and next controls

[Nx affected](https://nx.dev/docs/features/ci-features/affected) follows project dependents. [Vitest related](https://vitest.dev/guide/cli#vitest-related) traces static module relationships. Both inform candidate selection. [Patch coverage](https://docs.codecov.com/docs/commit-status#patch-status) focuses attention on changed lines.

For stronger attribution, capture a test ID with executed locations as in [test impact analysis](https://martinfowler.com/articles/rise-test-impact-analysis.html) and [coverage contexts](https://coverage.readthedocs.io/en/latest/contexts.html). Retain results per SHA and compare selected tests with full-suite failures before using selection as a gate.

[Inozemtseva and Holmes](https://cs.uwaterloo.ca/~rtholmes/papers/icse_2014_inozemtseva.pdf) found only low to moderate correlation between coverage and fault detection after controlling for suite size in five Java systems. Use uncovered changes to direct review. Check assertions or mutation results before judging test strength.

## Module boundaries

`impact --json` includes `architecture` for the full revision, even with `--file`. The graph excludes test modules and unresolved imports. Check the reported resolution gaps before drawing conclusions.

| Field                | What to inspect                                                                                                                                 |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `cycles`             | Groups of mutually reachable modules, including self-imports. Membership does not specify traversal order.                                      |
| `files[path].fanIn`  | Distinct production importers. Changes here may affect many callers.                                                                            |
| `files[path].fanOut` | Distinct imported modules. Review whether the file has several responsibilities.                                                                |
| `crossFolderEdges`   | Imports between different immediate folders. Some crossings are intentional API calls.                                                          |
| `folderLocality`     | Share of resolved edges within a folder, or `null` without edges. A grouping proxy only. Semantic cohesion requires reviewing responsibilities. |

This graph measures static import coupling. Historical co-change in the dashboard measures files edited together. Neither observation alone establishes a defect.
