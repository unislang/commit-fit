# Report embedding

## Purpose

Serialize validated report data into the built browser template.

## Structure

[history.ts](history.ts) encodes revision blocks. [index.ts](index.ts) embeds a snapshot. The [browser](browser/README.md) restores it.

## Expectations

Preserve block offsets, counts and lazy range decoding. Escape untrusted data. Test both repository and portfolio payloads.

## Example

Try a title containing `</script>` and a history spanning multiple blocks. Verify the same IDs and order after decoding.

**Check from root** · `pnpm exec vitest run packages/dashboard/src/history.test.ts packages/dashboard/src/index.test.ts`
