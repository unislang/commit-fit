# Git repository adapter

## Purpose

Expose local Git history reads and controlled title-only rewriting to application code.

## Structure

- [Package manifest](package.json) defines dependencies and build targets.
- [src/](src/README.md) Read patch metadata, streamed diffs and source pairs while keeping rewrite planning separate from process execution.

## Expectations

Read pinned Git objects with replacement objects disabled. Preview by default. Branch creation requires complete matching history and a new branch name.

## Example

Run `node apps/cli/dist/index.js --repo ../service rewrite` after a full scan of the same HEAD to preview proposed titles.
