# Review priorities

## Run a comparison

Build with `pnpm build`. Run the following from the repository root with a complete checkout. Keep the output private. It contains authorship data and source paths.

```sh
node apps/cli/dist/index.js --config examples/incremental.config.json --out .commit-fit/before --repo . scan --provider offline
node apps/cli/dist/index.js --out .commit-fit/before query --priorities --json
```

1. Open the report under **Health → Review priorities**. Follow **Open** and **Earlier match**. Inspect the diff and check the current file before treating a historical finding as active.
2. Write a failing test for the observed behavior. If the evidence concerns complexity, identify a concrete responsibility to separate. Preserve the test that covers the original behavior.
3. Run `pnpm check` and `pnpm test:playwright`. Commit the correction locally. A scan reads committed history. Repeat the commands above with `.commit-fit/after` as the output directory.
4. Check the finding and test result together. Compare **Complexity reductions** with the net file change. Follow **Later reduction** if available. An extraction can make one function much easier to follow while increasing complexity across the file.

## Read the evidence

| Priority | What to do |
| --- | --- |
| High | Check the impact of high-severity findings first. Trace inputs for executable code and verify any text-only matches manually. |
| Elevated | Inspect defect and follow-up signals, repeated source findings, and complexity growth reaching the configured threshold. |
| Review | Check coverage and inspect new changes. Method length alone stays here even if it increased several times. |
| Context | Verify test setup and examine complexity increases followed by a measured decrease below the configured threshold. High-severity test findings still come first. |

The count is the number of matching revisions. Each ancestor counts once per rule, path and optional function. A match can include the initial inventory. Different branches do not lend evidence to one another. The count stops at missing first parents. Filtering changes the visible rows, retaining comparisons from the scanned history. Ties use occurrence count, then complexity after an increase, then reverse scan order.

The reductions list requires a single parent and a surviving named function with a previous score at least `reporting.functionComplexity` (default 10). The parser uses lexical names. Anonymous callbacks and numbered duplicates are unstable and excluded. A later link follows consecutive score changes on the linear history ending at the scan tip. It compares the warning with the latest connected measurement, including changes too small to trigger warnings. For example, a function that goes from 23 to 24 to 10 retains a link to the reduction even when the one-point rise produces no alert. Missing measurements for that file, mismatched scores, deletions and merge boundaries break the comparison. A decrease that still meets the threshold retains its previous priority. Verify renames and moves in Git.

## Policy and exports

- The default `analysis.rootPolicy` is `inventory`. On a complete clone, a root has no parent against which to measure growth. Structural findings, patch size and test-gap observations on that root go to `commits[].baseline.findings`. They remain visible in the change log. Execution, disabled checks and other review signals stay eligible for alerting. Set the policy to `review` to apply all rules to the initial import. Shallow repositories use review behavior. A truncated scan preserves the actual parent IDs.
- `analysis.complexity.warnIncrease` controls which increases produce findings (default 5). `reporting.functionComplexity` controls priority and the reductions list. Ranking preserves original alert severity. A previous warning can still affect `--fail-on` after a later reduction. Health gates are separate.
- The scanner checks candidate added lines against bounded Git source images in configured JavaScript and TypeScript dialects. Evidence uses `location.basis` values of `syntax`, `pattern` or `measurement`. Unsupported, unavailable and unparseable code can yield pattern-only evidence. Syntax checks do not prove exploitability. A file outside the configured code and test globs with no supported syntax is skipped for these checks.
- `insights.json` exposes `review.queue`, `review.inventory` and `review.improved`. Use the same structure with `query --priorities --json`. The queue measures code observations. A team should verify causes before assigning responsibility or drawing conclusions about contributors.

## What Commit Fit found in itself

| Observed evidence | Correction and check |
| --- | --- |
| An example containing an execution call blocked the initial high gate. A skipped-test string also triggered an alert. | [Syntax tests](../packages/analysis/src/patch-signals.test.ts) distinguish fixtures from real executable calls, including calls in tests. |
| A 377-file import was labeled with the first path. It had 376 structural and size observations. | Repository-wide scope and a bounded summary describe the change. The initial inventory remains accessible separately from three test-context alerts. |
| The activity map assigned 40,258 lines to a folder containing 25. | [Activity tests](../packages/dashboard/src/browser/activity-map.test.ts) cover path grouping, project boundaries, language, binary files and drill-down. |
| The review queue elevated a one-line length increase above decision growth. The scanner repeated progress and inventory logic. | Length remains visible at review priority. Commit `47532b0` separated revision measurement from traversal. The score for `collect` fell from 21 to 12, with a net file change of −2. The score for `patchSignals` fell from 24 to 9, with a net file change of +1. |

The local history starts with an import. It cannot establish historical defect rates, long-term maintainership or the original authorship of those files.
