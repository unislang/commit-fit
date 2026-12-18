# Local Git object access

## Purpose

Read patch metadata, streamed diffs and source pairs while keeping rewrite planning separate from process execution.

## Structure

- [git-output.ts](git-output.ts) Decode Git counters and length-prefixed object batches without losing literal path characters.
- [index.ts](index.ts) Expose local repository access and title rewrite planning.
- [repository.ts](repository.ts) Read a pinned local Git history and optionally write a new branch.
- [rewrite.ts](rewrite.ts) Plan and verify title-only commit replacements while preserving parent topology.

## Expectations

Keep path delimiters and bytes intact. Reject truncated batches and invalid counts. Preserve parent ordering and avoid touching the working tree or moving the original ref.

## Example

`const repo = repository(path)` resolves HEAD. `repo.inspect(repo.head, false)` reads metadata without retaining the patch. Pass it to `repo.streamDiff` for incremental processing.
