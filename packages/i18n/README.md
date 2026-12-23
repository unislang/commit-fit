# Internationalization

## Purpose

Format offline messages for the CLI and dashboard without changing persisted data or filter values.

## Structure

[Source](src/README.md) contains message catalogs, locale selection and formatters.

## Expectations

Keep translations complete, text-only and independent of display logic. Bind values by name.

## Example

`createMessages('es')` selects the bundled Spanish catalog. Unknown languages fall back to English. For the dashboard, use the footer selector or `?lang=es`. Set `COMMIT_FIT_LOCALE=es` to preview translated CLI count and rate fields. Other CLI output remains in English. Keep JSON and CSV independent of display language.

**Check from root** · `pnpm exec vitest run packages/i18n`
