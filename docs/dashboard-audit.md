# Dashboard usability audit

[Explore the report](dashboard.md) · [Interactive demo](../examples/demo.html) · [Browser checks](../packages/dashboard/src/browser/density.e2e.test.ts)

## What should I see first?

| View          | First question                      | Path to evidence                                                                         |
| ------------- | ----------------------------------- | ---------------------------------------------------------------------------------------- |
| Overview      | How much changed?                   | Select a count to inspect the matching revisions, timeline or files.                     |
| Time explorer | Is the measure moving?              | Compare the selected period with the previous one, then switch to the file map or table. |
| Health        | What needs review first?            | Choose a priority and open the underlying revision. Expand the guide for bar meanings.   |
| Role reports  | Which findings matter to this role? | Review outcomes or the first configured panels before exploring the map.                 |
| Projects      | Where is the work?                  | Search the repository tree, choose a project and explore its changes.                    |
| Change log    | Which revision caused it?           | Search, jump to a page and expand a commit for file and line ranges.                     |

## Findings and changes

| Problem                                      | Change                                                           | Before → after on a phone              |
| -------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------- |
| Navigation and filters displaced counts      | Put counts first and use the persistent section menu             | First card at 572 → 277 px             |
| Controls filled the first screen             | Fold history filters and show the selected value above the chart | Time explorer frame at 935 → 720 px    |
| Security opened with map configuration       | Lead with control warnings and sensitive surfaces                | First data panel at 901 → 300 px       |
| Long lists obscured navigation               | Use 10 commits per phone page and keep direct jumps              | Initial page length 11.4 → 3.0 screens |
| Review instructions competed with priorities | Keep action labels visible and expand methods on demand          | Priority filters at 478 → 456 px       |

Measurements use the same synthetic 84-commit report in headless Edge with reduced motion. Positions are CSS pixels from the top of a 390 × 844 viewport at scroll position zero. The security comparison measures the first map grid before and the first role card after. Page length is document height divided by viewport height. At 1366 × 768, the first overview card moved from 350 to 148 px and the time frame from 572 to 407 px.

These are layout checks. They cannot establish whether people understand a signal faster. The engineering manager report still runs about nine phone screens. Test whether reviewers can find an unusual outcome and trace it to a revision before adding more panels. Keep the project tree and search visible together.

## Regression checks

Run `pnpm exec playwright test density navigation drilldowns` against the generated demo. Check keyboard access, scope changes, priority explanations, visible counts, pager size, open details after rotation and the accessible alternatives to charts. Automated checks cover a subset of accessibility needs. Include keyboard and screen reader users in task testing.

## Repository grade follow-up

[Grade details](repository-grade.md) now precede the overview counts and health priorities. The earlier measurements above describe the layout before this addition. With grading enabled in the same phone fixture, the first card starts at 468 px, all four counts still fit, and the time frame begins at 650 px. Run `pnpm exec playwright test grade density` to check the drill-down and first screen.

## Overview story

The overview previously led with counts and eleven equally weighted panels. It showed complexity only as per-commit bars, so growth had to be inferred, and a short history collapsed into a single monthly bar. The page now opens with a reading order. See [Read the overview story](dashboard.md#read-the-overview-story).

| Guidance                                                                           | Source                                                                                                                            | Applied as                                                                                                         |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| A number needs another number to be interpreted                                    | [NN/g · Choosing chart types](https://www.nngroup.com/articles/choosing-chart-types/)                                             | Each vital sign states the prior window and the difference in words                                                |
| Pair a value with a delta and a small trend. Never signal status by color alone    | [Smashing · UX strategies for real-time dashboards](https://www.smashingmagazine.com/2025/09/ux-strategies-real-time-dashboards/) | Arrow, wording and tone together. Trend lines mark the latest point and carry no axes                              |
| Prefer lines for trends and bars for comparisons. Avoid dual axes                  | [NN/g · Choosing chart types](https://www.nngroup.com/articles/choosing-chart-types/)                                             | Net complexity change as a line above separate added and removed bars on a shared period axis                      |
| Length and position read more precisely than area                                  | [NN/g · Dashboards and preattentive attributes](https://www.nngroup.com/articles/dashboards-preattentive/)                        | The map is for exploration. Ranked bars and the detail panel carry the exact values                                |
| Show the essentials first and make the next level obvious. Keep disclosure shallow | [NN/g · Progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/)                                         | One map changes folder in place with a visible trail, instead of nested pages                                      |
| Keep controls beside what they act on                                              | [NN/g · Closeness of actions and objects](https://www.nngroup.com/articles/closeness-of-actions-and-objects-gui/)                 | Time, color and view controls sit on the map. Commit links sit in the panel that names the selection               |
| Decide the hierarchy first. Group with space, use containers sparingly             | [NN/g · Visual hierarchy](https://www.nngroup.com/articles/visual-hierarchy-ux-definition/)                                       | Three numbered chapters. One gutter, card inset and gap shared by every overview block                             |
| Motion should clarify. Update values in 200 to 400 ms and respect reduced motion   | [Smashing · UX strategies for real-time dashboards](https://www.smashingmagazine.com/2025/09/ux-strategies-real-time-dashboards/) | Numbers count to their new value in 350 ms and tiles enter once. Both are skipped when reduced motion is requested |

Complexity is one concern among several, so the chart and the map follow whichever concern the reader chooses: complexity, review findings, corrective work, untested changes or change volume. One control changes both views. This keeps a single chart and a single map on screen instead of five of each.

The two sources disagree on stacked bars. The added and removed bars share one axis because they are two signed parts of a single movement. These are design decisions checked against layout and behavior. They cannot establish that people read the page faster, so test the three chapter questions with reviewers.

Run `pnpm exec playwright test story` to check the story's drill-down, keyboard path and narrow layout.
