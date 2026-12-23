# Examples and previews

## Purpose

Try the standalone dashboard or adapt sample configuration, dependency evidence and replay tasks.

## Structure

[Scan configuration](commit-fit.config.json) · [cache settings](incremental.config.json) · [SPDX](dependencies.spdx.json) · [demo](demo.html) · [replay](replay/README.md).

## Expectations

Use synthetic data only. Edit the [demo generator](../scripts/generate-demo.ts) or dashboard source and regenerate the HTML. Keep private reports and tokens out of examples.

## Example

To change a sample chart, run `pnpm demo` and compare the plotted values with the table in `demo.html`.

**Check from root** · `pnpm test:playwright:bindings`
