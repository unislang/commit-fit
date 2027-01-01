# GitHub scan

## Purpose

Register `github scan [repositories...]`, which scans repositories chosen by name, by organization or from a saved inventory and publishes one portfolio.

## Structure

[Registration](command.ts) → [portfolio runner](../../../portfolio-runner.ts) · [barrel](index.ts) · [session](../session.ts) · [shared scan limits](../../scan-limits.ts) · [JSON input](../../../json-file.ts)

## Expectations

Accept one source of repositories: arguments, `--org` or `--inventory`. Fall back to `github.repositories`. Let an explicit flag override the configured fork, archive, secret comparison and SBOM policy. Share one client between discovery and the scan.

## Example

`github scan a/name --inventory saved.json` fails with `Choose one source of repositories` before a client is built. `github scan --org a` discovers `a` and scans its inventory through the same client.

**Check from root** · `pnpm exec vitest run apps/cli/src/commands/github/scan`
