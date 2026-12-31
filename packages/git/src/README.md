# Local Git object access

## Purpose

Read patch metadata, streamed diffs and source pairs while keeping rewrite planning separate from process execution.

## Structure

[repository.ts](repository.ts) runs Git through [connection.ts](connection.ts), streams large diffs with [patch-stream.ts](patch-stream.ts) and reads file contents in batches with [source-batches.ts](source-batches.ts). [git-output.ts](git-output.ts) parses bytes. [rewrite.ts](rewrite.ts) plans title replacements. [index.ts](index.ts) exports the adapter.

## Expectations

Preserve NUL-delimited paths, object lengths and first-parent semantics. Reject truncated batches. Keep replacement objects disabled and report shallow boundaries.

## Example

When modifying `sources`, test a missing side, a large blob and a path containing a tab. Verify that adjacent blobs remain aligned.

**Check from root** · `pnpm exec vitest run packages/git/src/git-output.test.ts packages/git/src/repository.test.ts`
