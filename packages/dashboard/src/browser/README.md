# Interactive dashboard

## Purpose

Trace a dashboard interaction to the smallest module that owns it.

## Structure

| Change                 | Start here                                                                                                                                                                                                                                           |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Startup and navigation | [main](main.ts) · [routes and selection](application/README.md) · [navigation](navigation.ts) · [personas](personas.ts)                                                                                                                              |
| Language and counts    | [language picker](locale.ts) · [ICU catalogs](../../../i18n/src/README.md)                                                                                                                                                                           |
| Layout and controls    | [HTML](index.html) · [CSS](styles.css) · [DOM helpers](element.ts) · [palette](palette.ts)                                                                                                                                                           |
| Large histories        | [loader](history-loader.ts) · [filter](history-filter.ts) · [scope](scope.ts) · [paging](pagination.ts) · [window](shared/README.md)                                                                                                                 |
| Background queries     | [client](role-client.ts) · [worker entry](role-entry.ts) · [handler](role-worker.ts)                                                                                                                                                                 |
| Overview               | [charts](visualization/README.md) · [tables](chart-table.ts) · [motion](chart-motion.ts) · [hotspots](hotspots.ts) · [contributor comparison](contribution-panel.ts) · [profiles](contributor-history.ts) · [period drill-down](evidence-browser.ts) |
| Activity               | [banner](activity-banner.ts) · [explorer](explorer.ts) · [map](activity-map.ts) · [monthly baseline](activity-context.ts) · [canvas](canvas.ts)                                                                                                      |
| Time explorer          | [trends](trends.ts) · [controls](time-view.ts) · [readouts](time-summary.ts) · [track](activity-track.ts) · [quality](quality-chart.ts) · [file map](file-map.ts) · [inspector](time-inspector.ts)                                                   |
| Change log             | [commits](change-log.ts) · [files](change-files.ts) · [diff](diff-timeline.ts) · [diagram](diagram.ts)                                                                                                                                               |
| Health                 | [repository grade](grade.ts) · [checks](health.ts) · [queue](review-queue.ts) · [evidence](review-evidence.ts)                                                                                                                                       |
| Role reports           | [brief](brief.ts) · [projects](projects.ts) · [project tree](project-tree.ts) · [outcomes](outcome-view.ts) · [comparison](outcome-comparison.ts) · [diagnostics](features/README.md)                                                                |
| Portfolios             | [repositories](portfolio.ts) · [coverage](portfolio-coverage.ts)                                                                                                                                                                                     |

## Expectations

Use Lit templates for new components and bind untrusted labels as text. Use stable action IDs and select values. Keep translated captions out of routing and filter logic. Publish only the newest selection. Keep pagination bounded, retain full path access and offer equivalent keyboard and table interactions. [Data ownership](../../../reporting/src/README.md) stays outside the DOM.

Check [responsive layouts](responsive.e2e.test.ts) across the six report views. Keep wide tables and graphs scrollable within their panels. Test open disclosures, long names and keyboard focus across breakpoints.

## Example

For a stale chart, trace **filter → selection → worker → panel → table**. Reproduce with quick consecutive filters and an empty selection. For responsive layout, check keyboard focus at 320 px.

**Check from root** · `pnpm test:playwright`
