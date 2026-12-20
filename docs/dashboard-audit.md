# Dashboard usability audit

[Explore the report](dashboard.md) · [Interactive demo](../examples/demo.html) · [Browser checks](../packages/dashboard/src/browser/density.e2e.test.ts)

## What should I see first?

| View | First question | Path to evidence |
| --- | --- | --- |
| Overview | How much changed? | Select a count to inspect the matching revisions, timeline or files. |
| Time explorer | Is the measure moving? | Compare the selected period with the previous one, then switch to the file map or table. |
| Health | What needs review first? | Choose a priority and open the underlying revision. Expand the guide for bar meanings. |
| Role reports | Which findings matter to this role? | Review outcomes or the first configured panels before exploring the map. |
| Projects | Where is the work? | Search the repository tree, choose a project and explore its changes. |
| Change log | Which revision caused it? | Search, jump to a page and expand a commit for file and line ranges. |

## Findings and changes

| Problem | Change | Before → after on a phone |
| --- | --- | --- |
| Navigation and filters displaced counts | Put counts first and use the persistent section menu | First card at 572 → 277 px |
| Controls filled the first screen | Fold history filters and show the selected value above the chart | Time explorer frame at 935 → 720 px |
| Security opened with map configuration | Lead with control warnings and sensitive surfaces | First data panel at 901 → 300 px |
| Long lists obscured navigation | Use 10 commits per phone page and keep direct jumps | Initial page length 11.4 → 3.0 screens |
| Review instructions competed with priorities | Keep action labels visible and expand methods on demand | Priority filters at 478 → 456 px |

Measurements use the same synthetic 84-commit report in headless Edge with reduced motion. Positions are CSS pixels from the top of a 390 × 844 viewport at scroll position zero. The security comparison measures the first map grid before and the first role card after. Page length is document height divided by viewport height. At 1366 × 768, the first overview card moved from 350 to 148 px and the time frame from 572 to 407 px.

These are layout checks. They cannot establish whether people understand a signal faster. The engineering manager report still runs about nine phone screens. Test whether reviewers can find an unusual outcome and trace it to a revision before adding more panels. Keep the project tree and search visible together.

## Regression checks

Run `pnpm exec playwright test density navigation drilldowns` against the generated demo. Check keyboard access, scope changes, priority explanations, visible counts, pager size, open details after rotation and the accessible alternatives to charts. Automated checks cover a subset of accessibility needs. Include keyboard and screen reader users in task testing.

## Proposed repository grade

A grade should answer **how urgently does this repository need review?** Keep the grade separate from contributor comparisons. Show the time window, evidence confidence, movement since the prior comparable window and the two main reasons. Link each reason to affected changes.

| Grade | Proposed interpretation |
| --- | --- |
| A | Strong verification and stable outcomes across the assessed areas |
| B | Isolated gaps with limited impact |
| C | Recurring gaps worth a planned review |
| D | Material exposure requiring a prioritized fix |
| F | Confirmed critical failure requiring immediate action |
| Unrated | Insufficient comparable history or verification evidence |

Assess change safety, verification and maintainability separately. Count affected eligible revisions once per signal. Use observed regressions and executed test evidence where available. Treat static findings, churn, missing test edits and complexity growth as review prompts. Missing evidence stays unknown. Always surface confirmed critical issues, even when other results look healthy.

Before enabling grades, compare proposed thresholds with known outcomes in held-out time windows across projects. Inspect false alarms and missed regressions, publish the rubric version and avoid comparing unlike scan scopes. The dashboard currently shows the underlying evidence without assigning a grade.
