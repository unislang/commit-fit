# Engineering review

## Goal

Keep the CLI, libraries and workspace tooling understandable, composable and defensive. Each external boundary should validate its input, expose failures clearly and keep effects local. Test the observable behavior as well as the source conventions.

## Review follow-up

The [quality gates](quality-gates.md) document the current dependency and complexity budgets, benchmarks and mutation checks. The [comparison guide](change-outcomes.md) explains how the CLI and dashboard rebuild paired metrics, handle sparse evidence and identify review signals.

## Findings and changes

| Finding | Change | Regression evidence |
| --- | --- | --- |
| Repeat GitHub scans downloaded the branch again and separate jobs could immediately repeat throttled requests. | Add optional, leased bare repositories with mandatory refresh. Coordinate separate Git and REST deadlines across local processes. | [Real Git refresh](../apps/cli/src/cache/clone.test.ts), [cross-process scheduling](../apps/cli/src/cache/quota.test.ts) and [database locks](../apps/cli/src/cache/database.test.ts) |
| An interrupted review lost the completed work. A rewritten branch or moving limit could invalidate earlier results. | Checkpoint complete measurements before aggregation. Rebuild the active graph and check first-parent inclusion. Validate and cache model responses independently with explicit consent. | [History integration](../apps/cli/src/scan-history.integration.test.ts) and [model cache tests](../apps/cli/src/cache/results.test.ts) |
| The portfolio imported a command handler and rendered its own summary. Publishing several files could leave inconsistent evidence after an ordinary write failure. | Use a shared repository scan service and a reporting projection. Stage complete bundles, roll back failed installs and advance health state last. | [Scan publication](../apps/cli/src/repository-scan.test.ts), [rollback](../apps/cli/src/report-store.test.ts) and [portfolio](../apps/cli/src/portfolio-runner.test.ts) tests |
| The dashboard mixed counting with rendering. Loading older changes rebuilt other panels and collapsed open details. | Extract selection totals, index evidence per revision and keep up to two adjacent commit pages while preserving focus and overlapping details. | [Summary tests](../packages/reporting/src/summary.test.ts), [change log](../packages/dashboard/src/browser/change-log.test.ts) and [browser checks](../packages/dashboard/src/browser/report.bindings.e2e.test.ts) |
| Large reports retained earlier pages, populated hidden views and built entire chart tables. | Consume ordered history blocks, defer long range lists, query before paging, and share the visible window between charts and tables. | [Block tests](../packages/dashboard/src/history.test.ts), [pager tests](../packages/dashboard/src/browser/pagination.test.ts) and [10,003-commit browser test](../packages/dashboard/src/browser/history.e2e.test.ts) |
| Discovery and repository verification used a separate request path from optional metadata. A subsequent target could hit the same exhausted quota. | Use a single Octokit session, repeat only the failed page, honor reset times and suspend exhausted reads. | [REST tests](../apps/cli/src/github-rest.test.ts) and [identity tests](../apps/cli/src/github.test.ts) |
| Temporary Git transfers had no pacing policy. Retrying the entire operation could repeat inference. | Bound retries to clone acquisition, isolate attempts, clean up afterwards and keep analysis outside the retry loop. | [Clone tests](../apps/cli/src/github-clone.test.ts) and [local CLI integration](../apps/cli/src/index.test.ts) |
| Repeated complexity measurement could preserve obsolete scores and duplicate findings. Inventory enrichment could expose mutable cached state. | Return new commits, remove stale measurements, preserve missing data as unknown and copy project snapshots on demand. | [Complexity tests](../packages/analysis/src/complexity.test.ts) and [inventory tests](../packages/analysis/src/inventory.test.ts) |
| Evidence, health and checkpoint preparation modified caller-owned reports. | Enrich copies. Validate health before publishing evidence. Defer baseline advancement until the scan output is written. | [Evidence](../apps/cli/src/evidence.test.ts), [health](../apps/cli/src/repository-health.test.ts) and [checkpoint](../apps/cli/src/health-snapshot.test.ts) tests |
| Malformed Git counters could become zero and incomplete batches could yield misleading source pairs. | Validate decimal counts, file alignment, header framing, object lengths and response cardinality. Preserve tabs and UTF-8 byte lengths. | [Decoder](../packages/git/src/git-output.test.ts) and [patch](../packages/analysis/src/analyze-commit.test.ts) tests |
| User-provided rule labels could collide with object keys. A zero batch size or invalid moving window could produce incorrect results. | Count labels in maps and validate iteration and measurement bounds. | [Profiles](../packages/analysis/src/contributor-profiles.test.ts) and [quality](../packages/reporting/src/quality.test.ts) tests |
| Replay relied on prior validation when materializing candidate files. | Reuse the Git path schema at the filesystem boundary. Reject escapes before writing the affected path or launching Docker. | [Acceptance tests](../packages/replay/src/acceptance.test.ts) |
| Separate UI modules repeated element construction and the hotspot list reordered a caller-owned array. | Use a shared typed DOM adapter and rank a copy of the input groups. | [DOM tests](../packages/dashboard/src/browser/element.test.ts), [frozen hotspot inputs](../packages/dashboard/src/browser/hotspots.test.ts) and [browser bindings](../packages/dashboard/src/browser/report.bindings.e2e.test.ts) |

## Design expectations

- **Single responsibility.** Keep transport, parsing, measurement, publication and rendering separate. A [Mastra step](../packages/replay/src/mastra/workflows/pr-replay/steps/README.md) performs one named action.
- **Extension and substitution.** Supply model factories, readers, diagnostics or workflow dependencies through their contracts. Check valid, unavailable and failing outcomes for each adapter. Keep untrusted configuration declarative.
- **Small interfaces.** A measurement needs source pairs. It does not need credentials or a Git process. Expose the smallest data or callback necessary for the operation.
- **Immutable transformations.** Return a new result for an enrichment. Scope mutable accumulators, caches, DOM state and session resources to the operation that owns them. Reuse unchanged data as read-only. No deep-freezing guarantee applies to returned reports.
- **Defensive effects.** Treat Git output, JSON, model responses and paths as boundary data. Keep secret material and raw error bodies out of public errors. Distinguish an unavailable observation from a measured zero.

## Internal API changes

The CLI commands are unchanged. Programmatic workspace callers now group related arguments. Pass `{ scanned, load }` as the fifth `analyze` argument, `{ member, metadata, history }` as the fifth `runScan` argument and `{ connection, inventory, remote }` as the fourth `publishPortfolio` argument. Supply an injected replay model factory in the profile object. Docker authorization remains explicit. Every task's check is validated against the historical control before the first trial starts.

The [scan service](../apps/cli/src/repository-scan.ts) is shared by Commander and portfolio processing. Callers of `inventory(reader, policy)` consume `{ commit, projects }` and can restore the HEAD inventory on a checkpoint hit. `measureComplexity` and `attachEvidence` return enriched values. `prepareSnapshot` returns `{ change, publish }` and `attachHealth` returns `{ report, artifacts, publish }`. GitHub lookups are asynchronous. Existing report readers can omit the optional `reuse` counters. CLI command names remain compatible.

## Verification

Run these from the workspace root after installing the pinned dependencies.

| Command | What it checks |
| --- | --- |
| `pnpm test:docs` | File descriptions, named function and method documentation, parameter order and descriptions, value returns, direct throws and domain guide headings |
| `pnpm check` | Workspace build, formatting, strict TypeScript, type-aware ESLint, sibling tests and Vitest coverage of at least 95% per implementation file for lines, statements, functions and branches |
| `pnpm test:playwright` | Regenerated dashboard, rendered interactions, accessibility checks and numeric bindings |
| `pnpm test:replay` | Separate Docker-backed replay fixture with a cached image and a loopback model service |

Use `@file` on maintained TypeScript modules. Document named implementations and local helpers with a purpose, one `@param` per argument, `@returns` for results and `@throws` for expected failure paths. Describe propagated rejections where the caller must handle them. Inline event handlers and anonymous callbacks belong to the surrounding operation. The syntax check cannot establish that prose is accurate or detect every propagated exception. Review those manually alongside code and tests.

## Findings from the local history

The initial import produced a misleading high alert on a string in a fixture. Its first sorted path also became the scope of a workspace-wide change, and the activity map attributed all 40,258 imported lines to every folder. The [review workflow](review-priorities.md) records the corrections, the measurements that motivated them and how to repeat the comparison.

## Original review results before the self-scan

The audit covered 262 authored TypeScript files and 517 named implementations, including test helpers. The workspace has 43 domain guides. The CLI resolved the sample configuration with offline review by default and separate LM Studio, Ollama and custom profiles.

- The workspace gate passed 211 tests in 128 files. Overall coverage reached 99.77% of statements, 98.58% of branches, 100% of functions and 99.92% of lines. Every measured file passed the four independent thresholds.
- All 15 Playwright checks passed in headless Edge, including role views, keyboard navigation through older commits, accessibility checks, numeric bindings and the multi-repository fixture.
- The separate PR replay integration test passed with real Git history, the Mastra workflow, a simulated model endpoint and Docker using a cached image.
- The local portfolio test used a bare Git clone, an unavailable GitHub CLI executable and a loopback model fixture. Two scans made one review request in total. GitHub throttling tests used simulated HTTP and Git responses. These checks did not use a live account or downloaded model weights.
- A separate CLI check on a generated local repository reused all 25 commit measurements on the second run. Adding one commit required one new measurement. The resulting commits, contributor profiles and project inventory matched a fresh scan.

## Remaining limits

The CLI and browser still materialize the selected report in memory. Use a bounded sample for very large histories. Report bundles use a series of replacements. A reader during installation or a sudden process termination can expose a partial update. Use separate output directories for concurrent jobs. Shared scheduling covers cooperating processes on one computer. Concurrent scans can duplicate inference before the first result becomes available. Managed Git objects persist independently of result expiry. See [local storage and recovery](cache.md) and [GitHub budgets](github-and-local-review.md).
