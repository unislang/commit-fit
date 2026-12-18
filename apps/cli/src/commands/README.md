# Command registration

## Purpose

Bind user arguments to typed services using Commander.

## Structure

- [portfolio.ts](portfolio.ts) Wire Commander to local manifests, GitHub discovery and portfolio publication.
- [query.ts](query.ts) Query reports saved by a previous scan.
- [replay.ts](replay.ts) Translate PR replay arguments into a controlled experiment.
- [rewrite.ts](rewrite.ts) Preview title changes and optionally create a separate local branch.
- [scan.ts](scan.ts) Validate CLI arguments and pass them to the shared [repository scan](../repository-scan.ts).

## Expectations

Register options without performing network or repository work. Validate input before calling the application service. Use `parseAsync` in tests and surface errors through the root command.

## Example

Run `node apps/cli/dist/index.js query --alerts --json` from the workspace root after a scan. Query reads the saved report.
