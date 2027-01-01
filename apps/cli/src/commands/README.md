# Command registration

## Purpose

Bind user arguments to typed services using Commander. The folder tree mirrors the command hierarchy that `--help` prints.

## Structure

| Command                          | Registers                                                                  |
| -------------------------------- | -------------------------------------------------------------------------- |
| [scan](scan/README.md)           | `scan` for one local repository                                            |
| [portfolio](portfolio/README.md) | `portfolio <manifest>` for local repositories                              |
| [github](github/README.md)       | `github` and its `discover`, `login`, `status`, `orgs`, `repos` and `scan` |
| [replay](replay/README.md)       | `replay <manifest>` for guidance trials                                    |
| [query](query/README.md)         | `query [text]` over a saved report                                         |
| [impact](impact/README.md)       | `impact [commit]` for dependents and test evidence                         |
| [rewrite](rewrite/README.md)     | `rewrite` for title previews and branches                                  |
| [verify](verify/README.md)       | `verify` of a saved report against Git                                     |

Each command owns a folder named for it. `command.ts` registers the command and `index.ts` is its barrel. A subcommand nests as a subfolder of its group with the same two files. Supporting modules sit beside the command that owns them, such as the GitHub [session](github/session.ts). Modules shared by sibling commands sit one level up, such as the [scan limits](scan-limits.ts) of `portfolio` and `github scan`. Register top-level handlers in [index.ts](../index.ts) in help order.

## Expectations

Parse options with Commander. Resolve settings through [paths](../options.ts). Delegate execution to the service and leave JSON output free of progress messages. Import a command from outside its folder only through its barrel and keep the barrel to re-exports of `./command.js`. Services never import commands. The [architecture test](../../../../scripts/architecture.test.ts) enforces the layout, the barrels and both import rules.

Keep functions and their tests within 35 lines, excluding comments. The only recorded exceptions are `registerReplay` with its action and `registerScan` in [scan](scan/command.ts), each capped at its current size in [function-size-limits.json](../../../../scripts/function-size-limits.json). Do not add more. Use `CoverageStatus` from `@commit-fit/analysis` for coverage decisions. Use the [presenter](../presentation.ts) for counts, rates, transitions and rows. Keep graph syntax in [impact-view.ts](../impact-view.ts). Write results through [output](../output.ts) and send diagnostics to [ILogger](../logger.ts) on stderr.

## Example

For a new count flag, test a valid count and a rejected zero using `parseAsync`. Check the resulting service arguments. For a new command `name`, add `name/command.ts`, `name/index.ts`, their tests and a README, then register it in [index.ts](../index.ts).

**Check from root** · `pnpm exec vitest run apps/cli/src/commands scripts/architecture.test.ts`
