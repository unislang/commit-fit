# Explore a report

[All guides](README.md) · [Overview story](#read-the-overview-story) · [Counts](#follow-a-count) · [Activity map](#read-the-activity-map) · [Prioritize review work](#prioritize-review-work) · [Walk through time](#walk-through-time) · [Repository health](#repository-health) · [Read the commit size charts](#read-the-commit-size-charts)

### Language

Use **Language / Idioma** in the footer or open the report with `?lang=es` before the page fragment. Switching languages reloads the current page and resets unsaved filters. The Spanish preview covers navigation, counts, grades, the activity map, contributor history and paging controls. Other panels, source data and report text may still appear in English. Both catalogs ship with the report.

Open **[Grade details](repository-grade.md)** on Overview or Health to compare the last two periods. Select a concern or evidence gap to see the underlying commits. The repository grade stays fixed when history filters change.

On phones, open **More filters** to choose an author, period or Git tag. Active filters stay visible as removable chips when you collapse the controls. In **Role reports** and **Time explorer**, open **Filters** to reach those controls directly. Use **On this page** to jump to [Contributors](contributors.md) or any other visible section.

Change maps fit the panel width by default. Select **Enlarge** to inspect labels, then swipe inside the map or focus it and press the arrow keys. Select **Fit width** to see the connections together.

[Dashboard audit](dashboard-audit.md) covers layout decisions and test cases.

## Read the overview story

The overview reads top to bottom, and one chosen concern runs through its chart and map. Every panel follows the history filters and opens the commits behind its numbers.

1. **Is the work getting riskier?** _Vital signs_ compares the latest window with the equal window before it, ending on the newest commit day. A window is half the selected history, up to 30 days. Each of the five tiles states the value, the difference in words with an arrow, a trend line and a link to the matching commits.

   **Follow one concern.** The buttons under the vital signs choose what the trend chart and the codebase map show. The chart draws the running amount above what each period added. The time scale adapts to the history: days up to about three months, months up to about ten years, then years.

2. **Where does it concentrate, and how did it get there?** The _Codebase map_ sizes each folder or file by lines and colors it by the followed concern, either through the selected period or inside it. Press **Play**, drag the slider or use the arrow buttons to move through time. Select a folder to open it and use the folder trail to go back up. Choose **Ranked files · bottom up** to start from the most affected files under the open folder, then **Show its folder on the map**. The panel beside the map gives the numbers for the selection and opens its commits. **Browse this folder as a list** offers every tile as a button. A folder shows its 60 largest entries and the ranked list its top 20 files; **Show more** adds the next page.
3. **What changed, and who changed it?** The activity map, timeline, size charts, hotspots and contributor history follow.

Select a point on the trend chart to move the map to that period, or use **Show that period on the codebase map** to jump to the heaviest period. Changing the concern keeps the period, folder and selection.

| Concern          | Trend chart counts                                             | Codebase map counts                         |
| ---------------- | -------------------------------------------------------------- | ------------------------------------------- |
| Complexity       | Measured complexity added and removed                          | Each file's latest measured complexity      |
| Review findings  | Findings raised on commits                                     | Findings tied to a file                     |
| Corrective work  | Commits typed as a fix, revert, regression or defect           | How often such a commit changed each file   |
| Untested changes | Commits that changed source files without changing a test file | The source files those commits changed      |
| Change volume    | Lines added plus lines deleted                                 | Lines added plus lines deleted in each file |

**How to read the numbers**

- Every concern replays the commits in the current selection, excluding merges and commits without a diff. Inventory baselines describe existing content, so they count toward no concern.
- A file's lines are its additions minus deletions in the scan, so a limited or shallow scan undercounts files that existed earlier. Files the scan never saw change are absent.
- A file's complexity is the latest measured total of its functions. The measured level adds those totals. Baselines and files first seen with existing complexity raise the level without counting as change, so the level can differ from the net change.
- Map totals for a folder add its files. A corrective or untested commit that touches three files counts three times there and once on the trend chart. Findings without a file appear on the chart only.
- Untested changes show whether tests moved with the code. They need file roles and cannot show whether the code is covered.
- Change volume is neutral. Read it beside another concern to see where heavy change meets findings or fixes.
- These are descriptive measurements of changes. Open the commits before drawing conclusions.

The repository grade above the story shows a letter for each graded dimension, so the weakest one is visible before you open **Grade details**.

## Follow a count

| Select a card   | Inspect                                                                                 |
| --------------- | --------------------------------------------------------------------------------------- |
| Commits         | The current selection in the change log                                                 |
| Flagged commits | [Revisions with alerts](../examples/demo.html#changes/flagged), counted once per commit |
| Lines changed   | The timeline, including additions, deletions and net lines                              |
| Unique files    | File hotspots for this selection                                                        |

The flagged log retains author, project, period and high-priority filters. Remove **With alerts** to widen the log. Returning to Overview removes a filter applied by the card. A fresh link opens with the report's default filters.

The timeline follows the chart slider and pages. It compares lines added in two adjacent, equal UTC periods ending on the last visible date. Each covers up to 30 days. The table lists the entire chart page. The overview cards count the whole selection.

The change log opens with 10 commits on screens up to 720 pixels wide and 50 on larger screens. It keeps at most two adjacent pages mounted. Type a page number to jump in long histories. Rotating the screen keeps open details in place.

## Read the activity map

On narrow panels, select the button beside **Activity map** (for example, **Commits by folder**) to change grouping, measure or color. Open **How to read the map** for keyboard controls and comparison details.

**Normal range** compares a cell to the same group's median over its previous three to six active months in this selection. Select a cell for its count, median and sample size. Paging keeps the same comparison.

| Symbol | Interpretation                      |
| ------ | ----------------------------------- |
| ·      | Too little history or a zero median |
| ↓      | Below 50% of the median             |
| =      | 50% through 150%                    |
| ↑      | Above 150% and below double         |
| ↑↑     | At least double                     |
| –      | No matches                          |

These are descriptive thresholds. A partial month, a small baseline or an unusually large release can change the color. Check the underlying commits before drawing conclusions about quality. Choose **Volume** to compare raw amounts within the visible page.

**Projects** groups detected roots by folder. Select a project to see its manifests, tools and libraries, then **Explore changes**. **All projects** restores the search results. The tree shows directory structure. It cannot establish dependency relationships.

In **Role reports → Hotspot matrix**, select a count for the corresponding commits. Open **Explore example paths** for up to three samples per group. Expand a filename to read or select the full path.

## Prioritize review work

Open **Role reports → Engineering manager** for first-parent re-edits, paths with findings, complexity and artifact churn. In **AI engineer → Agent trials**, compare acceptance and costs including failed attempts. The report puts **Below norm** and **Trade-off** rows first. Expand a row for evidence. Use **Filters** to narrow the commit selection. The [outcome guide](change-outcomes.md) explains local baselines, configuration, limits and the agent development patterns to investigate. [Try the synthetic replay](../examples/demo.html#reports/6).

Open **Health → Review priorities** to inspect ranked findings, follow earlier matches and compare subsequent decreases. Choose **Complexity reductions** and filter by **Still needs review** or **Below threshold**. The dashed line shows when a function warrants review. Check the function, other code and net file change together. The [review guide](review-priorities.md) explains how to read the charts, repeat a self-scan and distinguish initial inventory from new alerts.

```sh
node apps/cli/dist/index.js --config examples/incremental.config.json --repo . scan --provider offline
node apps/cli/dist/index.js query --priorities
node apps/cli/dist/index.js query "scan-history.ts" --priorities --json
```

## Walk through time

Open the [Time explorer](../examples/demo.html#trends) in a browser. It uses the report's local data. The demo has 84 synthetic commits and simulated review evidence. **On this page** jumps to sections from the persistent header.

1. Start with **Year**, pick a year, then choose **Explore months** and **Explore days**. Choose **All dates** to remove the zoom boundary. Changing the time scale keeps the selection anchored to the same date when possible.
2. Drag across the commit volume bars, use the arrow keys, or press **Play**. The slider visits active periods. Dense histories group the volume bars while retaining a stop for every period. Use the date picker for an exact stop.
3. Switch between the [trend](../examples/dashboard-trends.png), [file map](../examples/dashboard-file-map.png) and **Data table**. The map groups changed paths one directory at a time. Click a folder and move through time to follow that folder, even across periods when it had no changes. Click a file to see its commits. **Browse paths and line counts** gives keyboard access to the full names and totals. Pages contain up to 24 entries ordered by churn. Areas are relative to the current page and use at least one unit for binary and zero-line changes.
4. Choose **On this page** and jump to **Changes** for the [period breakdown](../examples/dashboard-period.png). The timeline stays in reach on taller screens while you follow the files, additions, deletions, contributors and review evidence. Open any row or the full period to inspect the diffs and recorded line ranges. Use browser Back to return. Search and author filters select commits. The map includes all paths in those commits. Opening a directory only changes the map.

**How to read the chart**

- Dates use UTC commit time, falling back to the author timestamp. The time explorer excludes merges and invalid dates. Empty periods are skipped. The overview's activity chart groups by author month and includes merges.
- Cyclomatic complexity starts at zero and adds the measured deltas in the filtered history. Zooming carries the earlier balance forward. This is a trajectory of measured changes. It cannot establish whole-repository complexity at a revision. A candle connects opening and closing balances and its wick shows the extremes. **Largest offset** jumps to the largest amount of growth canceled by reductions within one period. For example, +9 and −8 give a net increase of 1, total movement of 17 and an offset of 8.
- [DIFF defect signals](../examples/dashboard-defects.png) counts model-reviewed commits with a suspected behavior error, including partial reviews. A commit counts at most once. Rule-only commits are ineligible. Check the coverage and verify the patch before treating a signal as a defect. **Review findings** includes both rules and model findings. **Corrective changes** uses commit labels. These measures describe changes and should never be used as individual performance scores.
- The dashed line uses 3, 6 or 12 consecutive measured calendar periods. Complexity averages closing balances. Rates divide affected by eligible commits across the window. A dash means the observation or comparison is unavailable. The data table shows the underlying counts and rates rounded to two decimal places.

## Repository health

Open [Health in the demo](../examples/demo.html#health) or see [the screenshot](../examples/dashboard-health.png). Each repository has a `manifest.json` containing its scanned revision, project roots and tooling, workflow paths, Dependabot configuration, diagnostic checks and available dependency counts. `knowledge.json` and `insights.json` include the measurements. Expand a check for the rule, observed values, recommended action and available evidence. Following a commit clears historical filters. **Review** means the rule matched. **Unknown** means the scan lacked data. **Clear** means only that the measured condition did not match. A limited scan can miss earlier issues.

To try this locally, run the following in the workspace root with your own repository path.

```sh
node apps/cli/dist/index.js scan --repo ../my-service --provider offline --sbom-file examples/dependencies.spdx.json
```

The example is synthetic. Supply your own SPDX 2.x JSON file or omit the flag for a history-only scan. Repeat the scan in the same output directory to compare check status with the last compatible run. Set `--fail-on-health medium` or `--fail-on-health high` to return exit code 2 on matching health reviews. This gate operates independently of `--fail-on` for commit alerts. See [diagnostic rules and extension points](repository-health.md) for the configuration contract and phases.

## Read the commit size charts

The HTML embeds Apache ECharts and works offline. The [overview](../examples/demo.html#overview) and [change log](../examples/demo.html#changes) have separate routes in one report. Navigation preserves filters during the session. Use **View data** for a keyboard-accessible table with the same filters as the bars. Combine a file range with a line range, month or contributor. Remove a filter using its chip or choose Reset.

**Last commit** uses the newest valid Git committer timestamp in the scan, regardless of dashboard filters. Age is measured at report generation in elapsed 24-hour days. Counts compare the last `analysis.activityDays` days (default 30) with the preceding equal period. Timestamps after the scan and invalid dates are excluded and counted. Older records without a committer timestamp fall back to author dates. The knowledge file stores the result under `activity`. Limited scans and shallow clones can undercount activity. A quiet interval alone cannot establish abandonment.

A shallow boundary retains its real parent IDs and carries `diffUnavailable: "shallow"`. The empty file list and zero counts are placeholders. The scanner skips model review, change alerts and contributor scoring for this revision. Deepen the clone and scan again to recover its diff. A true root still follows `analysis.rootPolicy`.

**Hotspots** supports search across complete paths. Compact rows show the filename first. Choose **Show full names and paths** to read or select wrapped paths, including the omitted middle of a long directory. Use **Filter** to select the exact path and **View change log** to inspect matching commits.

**Change tags** describe which kinds of files a commit touched, independently of the conventional title. A commit can have several tags. The defaults recognize Node and Maven manifests, lockfiles, CI, containers and database changes. A manifest tag does not imply a dependency upgrade. The existing code, test, documentation and tooling globs also produce tags. Set `analysis.tagRules` to a map such as `{ "Build manifest": ["**/pom.xml", "**/package.json"] }` to replace the specialized rules. Search by tag, group hotspots by Tag, or use `node apps/cli/dist/index.js query --tag "Maven manifest"` for an exact match.

| Measure per commit       | Default inclusive ranges                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Changed paths            | 0, 1, 2–3, 4–5, 6–10, 11–20, 21–50, 51–100, 101–250, 251–500, 501–1,000, 1,001–5,000, 5,001+                                         |
| Lines added plus deleted | 0, 1–10, 11–50, 51–100, 101–250, 251–500, 501–1,000, 1,001–2,500, 2,501–5,000, 5,001–10,000, 10,001–50,000, 50,001–100,000, 100,001+ |

Replacing one line counts as two changed lines. Binary files and mode-only changes count toward paths and contribute zero text lines. The Unique files metric counts distinct paths across the selection. Expand a commit to see each path's additions, deletions and contiguous edits. Old and new line ranges are one-based and exclude unchanged context. A dash means that side has no affected lines. The JSON stores each range in `files[].ranges` using old and new starting lines plus deleted and added counts. Only read a starting line when its corresponding count is positive.
