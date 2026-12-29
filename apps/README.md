# Applications

## Purpose

Hold the executable entry points that turn workspace libraries into user-facing commands. An application owns terminal output, process exit codes, configuration loading and persistence. Libraries own everything reusable.

## Structure

| Path                                           | Contents and responsibility                                                                                                  |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| [cli](cli/README.md)                           | The `commit-fit` command: install, usage and the published package metadata.                                                 |
| [cli/src](cli/src/README.md)                   | Application services: scans, GitHub and portfolio input, health snapshots, report storage, verification, logging and output. |
| [cli/src/commands](cli/src/commands/README.md) | Commander handlers that bind arguments and options to those services.                                                        |
| [cli/src/cache](cli/src/cache/README.md)       | Local storage for repeatable measurements, model results, Git objects and request deadlines.                                 |
| [cli/scripts](cli/scripts/README.md)           | The esbuild bundle, grammar files and standalone dashboard template copied into `dist`.                                      |
| [AGENTS.md](AGENTS.md)                         | Test rules for applications: mocked Git, filesystem and providers, exact write checks, and integration tests for exit codes. |

[CLI](cli/README.md) → [Commander handlers](cli/src/commands/README.md) → [application services](cli/src/README.md) → [libraries](../packages/README.md).

## Expectations

Keep terminal output and process exit codes in the application. Move reusable parsing, calculations and schemas into the owning library. Send diagnostics through the logger, never to stdout.

## Example

A new scan flag starts in the command handler. Trace its value through the application service and exercise the compiled CLI.

**Check from root** · `pnpm exec vitest run apps/cli/src/index.test.ts`
