# Git hooks

## Purpose

Run fast checks on staged files before each commit, so formatting and lint problems never reach a pull request.

## Structure

| Path                     | Contents and responsibility                                                                                                  |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| [pre-commit](pre-commit) | Runs `pnpm check:staged`, which applies the [lint-staged rules](../.lintstagedrc.json): Prettier and ESLint on staged files. |
| `_/`                     | Husky's generated runtime, created by `pnpm install`. It is not tracked.                                                     |

Husky runs only files named after Git hooks, so this README is never executed.

## Expectations

Keep hooks fast and limited to staged files. Full verification belongs in `pnpm check` and [CI](../.github/workflows/README.md). Never bypass a hook with `--no-verify`. Fix the reported problem instead.

## Example

Stage a TypeScript file and commit. The hook formats it, runs ESLint with zero warnings allowed, and stops the commit on a failure.

**Check from root** · `pnpm exec vitest run --project integration scripts/staged-files.integration.test.ts`
