# GitHub command group

## Purpose

Register `github` with its `--hostname` and `--env-file` options, and the subcommands that share one connection.

## Structure

| Subcommand                     | Action                                                  |
| ------------------------------ | ------------------------------------------------------- |
| [discover](discover/README.md) | Save an inventory without downloading source            |
| [login](login/README.md)       | Authorize GitHub CLI in the browser                     |
| [status](status/README.md)     | Print the current login                                 |
| [orgs](orgs/README.md)         | List organization memberships                           |
| [repos](repos/README.md)       | List visible repositories                               |
| [scan](scan/README.md)         | Scan repositories by name, organization or an inventory |

[Group](command.ts) · [barrel](index.ts) · [session](session.ts) → [GitHub client](../../github.ts) · [test fixtures](session.fixtures.ts)

## Expectations

Register subcommands in help order. Pass each one the same context of root program and group. Resolve the connection only when an action runs, so registration never authenticates. Keep a custom `github.tokenEnv` bound to its configured host.

## Example

`github --hostname example.org status` fails with `Set github.hostname in the same config as github.tokenEnv` when the configuration names a custom token variable. [Portfolio guide](../../../../../docs/portfolios.md).

**Check from root** · `pnpm exec vitest run apps/cli/src/commands/github`
