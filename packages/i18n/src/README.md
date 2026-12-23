# Message catalog

## Purpose

Share locale-aware presentation across browser and terminal views.

## Structure

[index.ts](index.ts) exports the formatter. [messages.ts](messages.ts), [counts.ts](counts.ts) and [contributors.ts](contributors.ts) contain paired English and Spanish ICU messages.

## Expectations

Use stable identifiers. Translate complete messages including plural cases and accessible labels. Never interpret translations as HTML. Keep dates in UTC and identifiers unchanged.

## Example

`createMessages('es').text('viewChanges', { count: 1 })` returns “Ver 1 cambio”.

**Check from root** · `pnpm exec vitest run packages/i18n`
