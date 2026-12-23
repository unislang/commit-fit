# Distributing Commit Fit

## Build

Use Git, Node.js 22.13+ and the pinned pnpm version. From a clean source checkout run `pnpm install --frozen-lockfile`, then `pnpm check`. To build only the CLI and run the installation checks, use `pnpm package:cli`. The package version, binary name and license reference come from [the CLI manifest](../apps/cli/package.json).

The workspace is private. The build stages a separate npm manifest and an explicit file list in `dist/package`. Only generated chunks, the executable, dashboard, license, attribution text and consumer README ship. Mastra and model SDKs are optional external packages. External packages retain their own licenses. Keep the third-party notices with the archive. The report footer provides offline downloads of the personal use license and the dashboard's third-party notices. Review dependency changes and terms before distributing a new version.

## Verify and share

The [installation test](../scripts/distribution.test.ts) packs the staged directory, checks the contents, installs into a temporary folder with a fresh offline npm cache and runs a real Git scan. It exercises search, preview, version, help and licensing. A successful run writes the archive and checksum into `dist/`.

1. Update the CLI version and installation examples together. Confirm the owner, year, license, repository URL and registry namespace before any public release.
2. From `dist/` verify the archive with `sha256sum -c commit-fit-1.0.0.tgz.sha256` or compare `Get-FileHash .\commit-fit-1.0.0.tgz` with the checksum. Obtain the checksum from a trusted source.
3. Install the archive using the [consumer instructions](../apps/cli/README.md). For a registry preview run `npm publish ./commit-fit-1.0.0.tgz --dry-run --ignore-scripts` in this directory.
4. Share only a tested, authorized archive. Keep repository reports and caches private. A public registry release is a separate owner decision. CI never performs a registry login or publication.

The [license](../LICENSE) permits personal, noncommercial use. Obtain explicit written permission from Robert Lindley before corporate, enterprise or other organizational use.
