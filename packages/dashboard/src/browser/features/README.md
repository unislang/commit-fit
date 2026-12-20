# Report features

## Purpose

Present analytical results without changing the underlying measurements.

## Structure

[screenings.ts](screenings.ts) renders diagnostic rows. [Reporting](../../../../reporting/src/diagnostics.ts) supplies the measurements and verification criteria.

## Expectations

Preserve confidence, record limits and links to supporting commits. Change detection logic upstream.

## Example

Expand **Review signals** and follow **Inspect changes**. Verify the rendered list contains the same commit IDs as the finding.

**Check from root** · `pnpm exec vitest run packages/dashboard/src/browser/features`
