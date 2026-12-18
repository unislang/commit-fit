# Application services

## Purpose

Coordinate local and remote input, optional inference, report generation and checkpoint persistence.

## Structure

- [cache/](cache/README.md) Manage optional local measurements, reviews, clone leases and shared retry deadlines.
- [commands/](commands/README.md) Bind user arguments to typed services using Commander.
- [config.ts](config.ts) Resolve validated settings and model profiles at the CLI boundary.
- [evidence.ts](evidence.ts) Validate links between external evidence and scanned commits.
- [fingerprint.ts](fingerprint.ts) Derive opaque keys for local repository, analysis and transport state.
- [github-clone.ts](github-clone.ts) Pace Git transfers and manage the lifetime of temporary and reusable bare clones.
- [github-environment.ts](github-environment.ts) Keep host-specific GitHub credentials out of unrelated child processes.
- [github-metadata.ts](github-metadata.ts) Collect optional dependency and automation evidence over the shared REST session.
- [github-rest.ts](github-rest.ts) Apply a shared REST quota and retry policy to sequential GitHub reads.
- [github.ts](github.ts) Keep GitHub identity, discovery and optional evidence in one command session.
- [health-snapshot.ts](health-snapshot.ts) Compare health results only across compatible repository and policy identities.
- [index.ts](index.ts) Start the command-line application and route errors to the process exit status.
- [options.ts](options.ts) Resolve shared command paths independently of individual subcommands.
- [portfolio-runner.ts](portfolio-runner.ts) Scan repositories sequentially while retaining per-repository failures and prior reports.
- [report-store.ts](report-store.ts) Stage and install report bundles, roll back failed replacements and derive the alert stream.
- [repository-health.ts](repository-health.ts) Combine local analysis and optional GitHub evidence before evaluating health.
- [repository-scan.ts](repository-scan.ts) Run the shared single-repository and portfolio analysis and publication pipeline.
- [scan-history.ts](scan-history.ts) Stream local Git history through analysis, optional model review and aggregation.

## Expectations

One remote command owns one REST session and one sequential clone transport. A local manifest needs neither. Read the [transport guide](../../../docs/github-and-local-review.md) before changing credential selection or retry behavior.

## Example

Trace a scan from `commands/scan.ts` through `repository-scan.ts` into `scan-history.ts`, `evidence.ts` and `repository-health.ts`. Measurements can be reused after interruption. The health baseline advances only once the report files have been saved.
