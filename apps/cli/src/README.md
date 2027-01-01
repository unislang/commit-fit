# Application services

## Purpose

Coordinate local and remote input, optional inference, report generation and checkpoint persistence.

## Structure

| Change                    | Start here                                                                                                                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Register a command        | [index](index.ts) · [handlers](commands/README.md) · [paths](options.ts) · [profiles](config.ts)                                                                                                        |
| Display results           | [Presentation](presentation.ts) · [stdout](output.ts) · [diagnostics](logger.ts)                                                                                                                        |
| Read history              | [scan](repository-scan.ts) · [per revision](scan-history.ts) · [cache](cache/README.md) · [keys](fingerprint.ts)                                                                                        |
| Enrich and publish        | [evidence](evidence.ts) · [JSON input](json-file.ts) · [health](repository-health.ts) · [snapshots](health-snapshot.ts) · [store](report-store.ts) · [grade exports](../../../docs/repository-grade.md) |
| Scan several repositories | [commands](commands/github/README.md) · [runner](portfolio-runner.ts) · [GitHub](github.ts) · [metadata](github-metadata.ts)                                                                            |
| Fix transport             | [credential scope](github-environment.ts) · [REST quotas](github-rest.ts) · [clone pacing](github-clone.ts)                                                                                             |

## Expectations

Local scans must work offline. Share one REST session for a GitHub command. Publish the complete report before advancing the health baseline.

## Example

A gate may return exit code 2 after publication. Test both the exit code and the files left on disk.

Compose terminal values with `row(count(1, 'commit'), rate(2, 3))`. Send results through `output` and diagnostics through `ILogger`. Keep credentials and source contents out of log context.

**Check from root** · `pnpm exec vitest run apps/cli/src/repository-scan.test.ts apps/cli/src/report-store.test.ts`
