# Report embedding

## Purpose

Serialize validated report data into the built browser template.

## Structure

- [browser/](browser/README.md) Explore repository history and portfolio evidence using linked filters, ECharts, canvas, Mermaid and accessible HTML.
- [history.ts](history.ts) Encode and validate ordered history blocks for large offline reports. The header carries a version and commit count. Each block carries its absolute offset and up to 100 commits. Large hunk lists are decoded when opened.
- [index.ts](index.ts) Embed repository or portfolio data in a self-contained dashboard.

## Expectations

Escape untrusted markup before inserting JSON. Keep browser-only dependencies in the browser subtree. Compatibility changes need fixtures for both repository and portfolio reports.

## Example

`dashboard(report)` returns the full HTML string used by the CLI report store.
