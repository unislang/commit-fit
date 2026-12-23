# Change outcomes and agent trials

## Purpose

Use **Role reports → Engineering manager** to compare a revision with the repository's recent history. Open **AI engineer → Agent trials** to compare two versions of instructions for one task. The [demo](../examples/demo.html#reports/6) has simulated trials, including a baseline failure and a candidate that consumes more tool calls.

These views answer different questions. Git records edits. A passing independent check provides evidence of behavior. Resource measurements describe the cost of obtaining that behavior. A later rollback or incident can change the assessment again.

## Structure

- [Repository measures](../packages/reporting/src/change-outcomes.ts) compare a change with earlier selected ancestors.
- [Reference bands](../packages/reporting/src/outcome-metrics.ts) classify values as below norm, in range, above norm, trade-off or insufficient data.
- [Trial comparison](../packages/reporting/src/replay-outcomes.ts) adds failure-inclusive costs to the [paired replay](../examples/replay/README.md).
- [Interactive view](../packages/dashboard/src/browser/outcome-view.ts) prioritizes concerns, lists the sample size and links back to Git. The offline export contains `outcomes` and `experiments[].outcomes` in `insights.json`.

## Expectations

### How to read the comparison

Start with the first highlighted row. **Below norm** and **Trade-off** appear before gains and typical values. Measures without enough evidence are grouped separately. **Filters** shows the selected commit count and opens the shared history controls. **On this page** jumps to other sections.

Each row has its own scale. The bar shows the current reading and the vertical tick marks its reference. Read the two numbers and expand the row for the denominator and next check. “Above norm” means favorable for that measure, so lower cost can be above norm. The labels describe a comparison, never an assessment of an author or an industry benchmark.

The history view uses the newest selected single-parent revision in report order. It walks the actual first-parent chain, traversing but excluding merges and roots. It uses the preceding 30 selected changes by default. Each metric excludes missing values independently and needs five prior measurements. The reference is the median. The outlined band covers the 25th to 75th percentiles with linear interpolation. Boundary values count as in range. A narrow band can make a small difference stand out. Filter to comparable components and commit types and inspect sample sizes. This is descriptive evidence, not a statistical significance test.

| History signal                          | What to inspect                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Immediate re-edits                      | Intersect parent additions with child removals on the same path. Divide by all eligible parent additions. Use actual parent coordinates even when the parent is outside the selected filters. A child with only generated or binary files contributes no observation. Missing parent history, a root or merge parent, or incomplete overlapping ranges can prevent comparison. Moves, formatting and renames need separate review. |
| Files edited twice in a row             | Share of current text paths also changed by the parent. A planned series can revisit a path intentionally. If the parent only touched binary or configured generated files, the comparison is unavailable.                                                                                                                                                                                                                         |
| Files with findings                     | Count distinct text files with located evidence. A single whole-commit finding should not implicate every file.                                                                                                                                                                                                                                                                                                                    |
| Complexity growth                       | Sum positive file deltas per 100 measured changed lines. A reduction in a different file cannot cancel the growth.                                                                                                                                                                                                                                                                                                                 |
| Functions crossing the complexity limit | Count functions moving from below the configured threshold to at least that threshold per 100 measured changed lines. Check added functions and changes to lexical callback identity.                                                                                                                                                                                                                                              |
| Simpler functions, no file reduction    | Of surviving functions that decreased from at least the review threshold, what share belonged to files that stayed flat or grew? Check extraction and helper complexity.                                                                                                                                                                                                                                                           |
| Generated lines                         | Share of line volume in explicitly listed generated files. These paths are excluded from the other six history measures. The raw Git totals remain intact.                                                                                                                                                                                                                                                                         |

The experiment view compares the candidate against its own baseline task. The default minimum is three attempts per variant. For counts, time and tokens, divide **all** recorded consumption on that side by accepted attempts. This includes failed retries. Zero accepted attempts give no cost per pass. When both variants have attempts but no passes, the headline directs you to the failed checks before any cost comparison. Repeated check failures can occur even without a tool error. Incomplete token reporting suppresses token comparisons. Each task stands alone. A lower pass rate turns apparent cost savings into a trade-off only when both variants meet the sample minimum. Smaller samples retain the insufficient-data label. A tie on acceptance is compatible with a cost improvement. Inspect both absolute pass counts before accepting a recommendation.

The importer expects adjacent rounds with one baseline and one candidate in either order. Invalid rounds are rejected. [Paired savings](../packages/domain/src/paired.ts) are recomputed from the trials. A complexity pair counts only when both trials passed and measured the same nonempty, duplicate-free path set. Legacy trials missing these paths give no paired complexity comparison. The dashboard and exported insights use recomputed values. Original imported claims stay in the knowledge record for audit. Zero represents no reduction. The separate replay summary continues to show paired successful runs for time, tokens and calls. These can disagree with the all-attempt results. The failed tool-call share uses calls in failed attempts divided by calls in all attempts. It cannot distinguish a loop from necessary diagnostic work.

Each task must name at least one commit. A trial score cannot contradict `completed`, `changed`, `passed` or the exact-reference match score. Historical Docker passes without a separate check result are marked as reported. Review the original runner records before relying on those passes.

### Review signals

Only `quality` events with measurements and an eligible status drive external quality signals. The default statuses are `verified`, `completed`, `passed`, `ok`, `success` and `succeeded`. Comparisons ignore case. Set `reporting.qualityStatuses` to a nonempty list of trusted provider statuses to replace those defaults. Other events remain visible under Linked evidence.

Open **Review signals** below the comparison in Engineering manager or AI engineer. The group appears when the current filters have matching evidence. Each entry has supporting observations, a suggested investigation, a way to verify the result and a link to the commits. The full export stores these entries in `insights.json` under `diagnostics`.

| Signal                   | Trigger                                                                                                                                                                    | Interpretation                                                                                                                                                              |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Complexity displacement  | A surviving function at or above the threshold gets simpler while its file complexity stays flat or grows.                                                                 | Check whether decisions moved to helpers.                                                                                                                                   |
| Metric integrity         | An imported paired metric is unknown or its counts, wins, losses or medians disagree with the trials.                                                                      | Inspect measurement scope and provenance before relying on the claim.                                                                                                       |
| Test dilution            | A disabled check is detected, or coverage rises while mutation score or assertion count falls.                                                                             | Re-run the same behavioral suite. Fewer assertions can also mean consolidation.                                                                                             |
| Abstraction growth       | CI reports more single-use abstractions.                                                                                                                                   | Look for unnecessary indirection and real reuse.                                                                                                                            |
| Repeated failed attempts | A tool error or failed acceptance check recurs in at least `minimumTrials` attempts of a variant, or a failed attempt writes the same file at least `minimumWrites` times. | Inspect the check output. Only repeated writes provide direct evidence of repeated editing. Trial write traces keep file slot numbers and changed flags in execution order. |
| Verification debt        | A test-gap finding or a drop in independently verified behaviors.                                                                                                          | Look for an existing behavioral test and run it against the previous implementation.                                                                                        |
| Efficiency displacement  | One cost per pass improves while another grows or acceptance drops at the configured sample minimum.                                                                       | Compare all resources under the same task, budget and oracle.                                                                                                               |
| Architectural erosion    | A supplied count of dependency cycles or boundary violations increases.                                                                                                    | Inspect the new dependency edges and compare with the prior graph.                                                                                                          |

**Measured** identifies an observed difference in the supplied data. **Review signal** identifies a pattern that has several possible explanations. Neither establishes intent, defect causation or author performance. The checks do not independently authenticate CI records. Keep producer, scope, units and test population stable across readings. Missing independent evidence cannot establish that a risk is absent.

To supply independent readings, pass a JSON array to `scan --evidence quality.json`. Replace the commit placeholder with the full scanned ID. Include only available measurements. Percentages range from 0 to 100 and counters are nonnegative integers. Each included measurement requires both values.

```json
[
  {
    "kind": "quality",
    "source": "CI",
    "status": "completed",
    "label": "Checkout regression suite",
    "date": "2026-03-12T13:00:00Z",
    "commit": "<full commit ID>",
    "measurements": {
      "coverage": { "before": 95, "after": 97 },
      "mutationScore": { "before": 90, "after": 86 },
      "assertions": { "before": 54, "after": 53 },
      "singleUseAbstractions": { "before": 4, "after": 5 },
      "dependencyCycles": { "before": 0, "after": 1 },
      "boundaryViolations": { "before": 0, "after": 0 },
      "verifiedBehaviors": { "before": 12, "after": 11 }
    }
  }
]
```

### Patterns worth checking in agentic development

| Pattern                                                 | Evidence available now                                                      | Additional check before changing guidance                                                                                                          |
| ------------------------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Early edits mistaken for wasted effort                  | Immediate overlaps, repeated paths and Git ranges                           | Compare moved blocks and formatting. Use equal follow-up windows and exclude recent work that has not had time to fail.                            |
| Repeated cleanup after agent changes                    | Linked fixes, reverts, review history, task and agent records               | Attribute only with explicit task and agent provenance. Measure human correction time and reopened tasks.                                          |
| High activity with little new behavior                  | Generated lines, line volume, tags and dispersion                           | Replay a frozen acceptance suite before and after. Check duplicate implementations, dead paths and feature adoption.                               |
| Complexity moved into helpers                           | Threshold crossings, offset reductions and function history                 | Track symbol moves and compare call depth, dependency cycles and execution cost.                                                                   |
| Costs hidden by successful runs                         | Attempt counts, cost per pass, tool calls in failures and paired savings    | Record abandoned attempts and intervention time outside the agent runtime.                                                                         |
| Correctness traded for speed                            | Both pass rates and the trade-off guard                                     | Use held-out behavior checks, mutation tests and independent review. Verify the tests were not weakened.                                           |
| Test or reference leakage                               | Oracle kind, reference similarity and trial failures                        | Keep hidden acceptance cases inaccessible during implementation. Compare independent functional equivalence with exact-match scoring.              |
| Excessive search, tool loops or duplicate subagent work | Aggregate tool counts, per-tool totals and repeated writes in failed trials | Collect ordered action names and redacted input and output fingerprints, retry causes, cache hits and parent spans.                                |
| Context or prompt inflation                             | Token cost per pass and usage completeness                                  | Separate input, output, cached tokens, context resets, model versions and prices.                                                                  |
| Task drift and unauthorized side effects                | Task file lists, linked revisions, changed paths and tags                   | Compare actual writes with allowed scope. Review new dependencies, permissions, network access and untracked changes.                              |
| Brittle instructions or environment bias                | Guidance hashes, provider, model, oracle and repeated trials                | Hold tool versions, budgets and workload fixed. Alternate trial order. Repeat on unseen tasks and inspect tail latency and run-to-run variability. |
| Outcome deterioration after merge                       | Deployment, release and incident evidence when supplied                     | Compare matched exposure windows for rollbacks, incidents, support work and error budgets.                                                         |
| Tooling blind spots                                     | Missing measurements, skipped co-change pairs and incomplete token usage    | Audit parser coverage, artifact rules, sample selection and checkpoint invalidation. Compare warm and fresh scans.                                 |

Trace-level signals in the last column require independent records. Git commit labels cannot establish agent use, developer productivity, defect causality or customer value. Keep credentials and raw private prompts out of shared reports.

## Example

Merge this fragment into the trusted settings file for this repository. Paths are exact, repository-relative and case-sensitive. The default list is empty.

```json
{
  "reporting": {
    "outcomes": {
      "window": 30,
      "minimumHistory": 5,
      "minimumTrials": 3,
      "minimumWrites": 3,
      "artifactPaths": ["examples/demo.html"]
    }
  }
}
```

With five baseline attempts using 3,200 tokens each and four passes, cost is 4,000 tokens per pass. Five successful candidate attempts using 2,400 tokens each cost 2,400 per pass, a 40% reduction. Comparing only matched successful attempts yields a 25% reduction. Both are correct for their respective denominators. Check all other measures and task acceptance before promoting a guidance change.
