# Examples and previews

## Purpose

Try the standalone dashboard or adapt sample configuration, dependency evidence and replay tasks.

## Structure

- [Configuration](commit-fit.config.json) demonstrates discovery and inference profiles.
- [Incremental configuration](incremental.config.json) opts into local checkpoints, model result reuse, shared scheduling and private GitHub clones. Review [retention guidance](../docs/cache.md) before using it.
- [SPDX sample](dependencies.spdx.json) provides offline dependency metadata.
- [Interactive demo](demo.html) and the dashboard PNG files illustrate the report.
- [replay/](replay/README.md) Prepare controlled baseline and candidate instructions against one local PR fixture.

## Expectations

Replace example paths and model IDs locally. Keep tokens in the environment or a private `.env`. Demo values are synthetic and should stay reproducible.

## Example

Run `pnpm demo` to refresh `demo.html`. Open it directly in a browser or use `pnpm test:playwright` to validate interactions.
