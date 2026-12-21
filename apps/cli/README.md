# Commit Fit

Review the history of a Git repository and open an interactive dashboard on your computer. Find which files a review actually flagged, follow complexity through time, and inspect the exact lines behind a change.

## Purpose

Start with a local repository. Use Node.js 22.13 or later, npm and Git. Local analysis needs no account, server, token, configuration file or model. It reads committed history and writes a report. Your branch stays in place.

## Example

Install the release archive from its download directory. The offline installation skips optional AI integrations.

```sh
npm install --global --offline --omit=optional ./commit-fit-1.0.0.tgz
commit-fit --repo ../my-project scan --limit 100
commit-fit query --priorities
```

Open `.commit-fit/index.html` from the directory where you ran the scan. Try **Time explorer** to move between periods, then **Health → Review priorities** for supporting changes. For the full reachable history, omit `--limit`.

To include model support, install the same archive with `npm install --global --include=optional ./commit-fit-1.0.0.tgz` while online. Run `commit-fit scan --help` for provider options. The default review still runs locally. GitHub, LLMs and Docker replay are opt-in.

## Structure

In the source workspace, start in `apps/cli/src/index.ts` for commands and `apps/cli/scripts/build.ts` for packaging. Keep version and binary metadata in `apps/cli/package.json`.

**Check from root** · `pnpm package:cli`

| Command                                   | Result                                                                                                   |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `commit-fit scan`                         | Offline HTML, JSON evidence, findings and file-level CSV exports                                         |
| `commit-fit impact`                       | Trace JS/TS consumers and candidate tests at HEAD. Add `--mermaid` for a graph or `--json` for all paths |
| `commit-fit query --contributors tests`   | Compare contributor rates. Use `--json` for commit evidence                                              |
| `commit-fit query src --json`             | Search the last saved scan                                                                               |
| `commit-fit --out ../reports/sample scan` | Write to a dedicated folder                                                                              |
| `commit-fit config`                       | Inspect configuration defaults                                                                           |
| `commit-fit rewrite`                      | Preview title changes. Only an explicit `--branch` writes a new branch                                   |
| `commit-fit license`                      | Read the personal use terms                                                                              |

## Expectations

Reuse the same `--out` for queries. A new scan replaces the report in that directory. Keep reports private and out of version control. They can include names, addresses, commit messages and code excerpts. Review signals require human verification. Exit code 1 indicates a failure. Code 2 indicates a configured review gate or a failed trial.

Copyright © 2026 Robert Lindley. Personal, noncommercial use is permitted under the included LICENSE. Corporate, enterprise and other organizational use requires a separate written license from Robert Lindley. Third-party components retain their own terms.
