# Interactive report views

## Purpose

Explore repository history and portfolio evidence using linked filters, ECharts, canvas, Mermaid and accessible HTML.

## Structure

- [Application](application/README.md) owns routing and selection. [Shared](shared/README.md) holds independent paging logic. [Visualization](visualization/README.md) coordinates the overview and [features](features/README.md) renders diagnostic evidence.
- [role-client.ts](role-client.ts) transfers history in batches, cancels outdated requests and falls back to local queries if worker startup fails. [role-entry.ts](role-entry.ts) connects the bundled worker to [role-worker.ts](role-worker.ts).
- [HTML template](index.html) and [styles](styles.css) define the report layout.
- [activity-banner.ts](activity-banner.ts) Render report-time repository activity with sampling and timestamp caveats.
- [activity-map.ts](activity-map.ts) Build the grouped monthly activity data behind the interactive explorer.
- [activity-track.ts](activity-track.ts) Pair a compact activity histogram with a native range control.
- [brief.ts](brief.ts) Render role-based insight panels, task comparisons and project inventories.
- [canvas.ts](canvas.ts) Paint a visual layer aligned with the keyboard-accessible heatmap cells.
- [change-files.ts](change-files.ts) Paginate changed paths and exact before and after line ranges for one commit.
- [change-log.ts](change-log.ts) Keep two adjacent pages of commits, preserve overlapping open details and link indexed evidence to each revision.
- [chart-motion.ts](chart-motion.ts) Limit motion to comparable chart updates and skip missing calendar intervals. The system reduced-motion preference takes effect on the next interaction.
- [chart-table.ts](chart-table.ts) Provide a keyboard-operable table equivalent for a chart.
- [contributor-history.ts](contributor-history.ts) Display contribution history, finding patterns and evidence for linked follow-ups.
- [diagram.ts](diagram.ts) Render bounded Mermaid diagrams with a text alternative and paging.
- [diff-timeline.ts](diff-timeline.ts) Translate before and after diff counts into aligned chart and table data.
- [element.ts](element.ts) Construct text-only dashboard elements and validate the report template.
- [explorer.ts](explorer.ts) Connect the monthly activity map to selections, comparisons and revision drill-down.
- [file-map.ts](file-map.ts) Explore one period’s changed paths with a navigable treemap and text controls.
- [health.ts](health.ts) Present health outcomes and filterable dependency and automation evidence.
- [history-filter.ts](history-filter.ts) Yield during large searches, cancel obsolete work and publish only complete selections.
- [history-loader.ts](history-loader.ts) Release consumed history blocks and yield between batches while the report opens.
- [hotspots.ts](hotspots.ts) Page and search high-activity areas while preserving full path access.
- [main.ts](main.ts) Validate embedded data and coordinate shared repository dashboard interactions.
- [navigation.ts](navigation.ts) Build persistent in-page navigation from the currently visible sections.
- [outcome-comparison.ts](outcome-comparison.ts) Order metrics by review priority and reveal sample sizes and limits on demand.
- [outcome-view.ts](outcome-view.ts) Compare the selected tip with prior changes or inspect a linked experiment, including failed attempts.
- [pagination.ts](pagination.ts) Replace the current page of a filtered selection. Anchor charts to the latest complete window and pair their data tables with the same slice.
- [palette.ts](palette.ts) Share the high-contrast dashboard color palette across chart renderers.
- [personas.ts](personas.ts) Map role selections to panels and accessible navigation targets.
- [portfolio-coverage.ts](portfolio-coverage.ts) Expose portfolio omissions, failures and previous successful reports.
- [portfolio.ts](portfolio.ts) Render a sortable multi-repository overview with links to individual dashboards.
- [quality-chart.ts](quality-chart.ts) Build ECharts series for time-based quality observations.
- [review-evidence.ts](review-evidence.ts) Explain the left-edge review signal, function threshold, next action and net file change for each revision.
- [review-queue.ts](review-queue.ts) Explain priorities, link recurring evidence to earlier revisions and compare function reductions with net file changes.
- [scope.ts](scope.ts) Filter report history by date, revision and repository dimensions.
- [time-inspector.ts](time-inspector.ts) Explain the selected calendar period with linked change details.
- [trends.ts](trends.ts) Coordinate playback, calendar drill-down, quality charts and accessible time data.

## Expectations

Use the shared element helpers and text content for untrusted labels. Keep full paths available. Bound detail rendering for large commits. Changes to visual calculations require keyboard-accessible equivalents and binding assertions.

Reports with at least 500 revisions or a commit over 1,000 files use a dedicated offline worker when permitted. At most 256 commits and 1,000 file changes travel in a history message. Continuations belong to the most recent commit. The worker retains a second history index while active, with long hunk lists kept as text until requested. Snapshot memory still grows with history size. Role changes reuse an idle worker. A superseded in-flight query terminates its worker and cancels scheduled batches.

## Example

Open `examples/demo.html` after `pnpm demo`. In Time explorer, move the slider with the arrow keys or press Play. The selected point follows adjacent measured periods. A jump, a missing measurement or a new page resets it immediately. Open a changed folder and compare the data table with the selected commits. Filter the overview to compare file and line ranges. Run `pnpm test:playwright:bindings` from the workspace root.
