# Dashboard packaging

## Purpose

Combine compiled browser code, styles and the HTML template into the report asset.

## Structure

- [build.ts](build.ts) Bundle the browser entry and embed assets into the standalone report template.

## Expectations

Keep resources local and leave the report placeholder for the final serialization step. Build the browser asset before packaging the CLI.

## Example

From the workspace root run `pnpm --dir packages/dashboard build`. The template is written to `packages/dashboard/dist/dashboard.html`.
