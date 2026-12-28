# Local scans and saved results

[All guides](README.md) · [Run from source](#run-from-source) · [Repeat scans](#repeat-scans) · [Explore the knowledge base](#explore-the-knowledge-base) · [Preview and rewrite](#preview-and-rewrite)

## Run from source

Use Git and Node.js 22.13+. Use pnpm 10.34.9 as pinned in package.json. Run `pnpm install --frozen-lockfile` followed by `pnpm build` from the workspace root. From this directory on Windows the included PowerShell launcher also checks NVM for Windows if the active Node runtime is unavailable.

```powershell
.\commit-fit.ps1 scan --repo D:\projects\store --limit 100
Start-Process .\.commit-fit\index.html
.\commit-fit.ps1 query checkout --alerts
```

On any supported platform use `node apps/cli/dist/index.js` in place of the launcher. Run `pnpm package:cli` from the root to build and verify an installable archive and SHA-256 checksum under `dist/`. See the [release guide](distribution.md). Use `--help` on any command.

The default output is `.commit-fit` under the current working directory. Use a separate `--out` directory per project and supply it again for query and rewrite. A new scan replaces the previous report in that directory. The tool scans commits reachable from HEAD, in parent-before-child order, excluding uncommitted changes. Use a complete clone for full coverage. A limit restricts the analysis and author statistics to the selected sample.

CLI results go to stdout. `query` groups repeated findings on each commit, such as `Long Method ×3`. Use `query --json` to see every finding.

Diagnostics go to stderr as plain text by default. Set `COMMIT_FIT_LOG_FORMAT=json` in the process environment for one Pino JSON event per line, including impact counts and scan totals. Offline scans report progress every 100 commits. Redirect stderr to a separate log file to keep `--json` or `--mermaid` output ready for other tools.

To trace one commit directly, run `commit-fit impact` or `commit-fit impact <id> --mermaid`. See [change impact and coverage](change-impact.md).

To compare contributors in a saved scan, use `commit-fit query --contributors tests`. See [measures and configuration](contributors.md).

## Repeat scans

To reuse completed work, add `"cache": { "directory": "../private-state" }` to the configuration. This enables offline commit checkpoints and shared GitHub scheduling on one machine. The [incremental configuration](../examples/incremental.config.json) also opts into storing model reviews and private GitHub clones. Use it only with a trusted local storage directory outside the report tree.

```sh
node apps/cli/dist/index.js --config examples/incremental.config.json --repo ../service --out reports/service scan --limit 100
```

Repeat the command to check the `reuse` counts in `knowledge.json` and `insights.json`. Every run rebuilds report totals from the selected history. The [storage guide](cache.md) covers invalidation, interrupted scans, clone refresh, quota groups and recovery. Leave out `cache` to use temporary GitHub clones and run without persistent result storage.

## Explore the knowledge base

- `index.html` contains all report data, with no CDN dependency. Click a month or hotspot to narrow the change log. Switch to File, Feature, Type or Area to compare activity, including tooling. Expand a contributor to see recurring findings and follow-up dates. Filter by author to see their monthly timeline. Contributor totals always describe the whole scanned sample.
- `knowledge.json` holds commit IDs, parents, mailmap-aware authors, dates, paths, line counts, summaries, proposed titles, findings, explicit links and profiles. Search commit text, paths, people and findings with `node apps/cli/dist/index.js query "Test gap" --json`. The file and dashboard contain personal data and may include sensitive text in summaries. Keep them private. Raw patches are not persisted.
- `alerts.json` contains all alerting findings. The console shows the first ten by review priority. `insights.json` includes the full queue under `review`, and `knowledge.json` keeps the structural inventory under `commits[].baseline.findings`. Use `node apps/cli/dist/index.js scan -r ../store --fail-on high` in CI. Exit status 2 means matching findings, 1 means execution failed. Choose `medium` to include both severities. The threshold covers the entire scanned range, including historical findings.
- `grade.csv` exports [repository grades](repository-grade.md) for the current and previous windows. `insights.json` includes the grading policy and evidence IDs under `repositoryGrade`.
- `findings.csv` exports the ranked review queue with commit, rule, severity, priority, location, score changes, follow-up and reasoning. The root inventory stays separate.
- `file-evidence.csv` counts one touch per path and revision. A direct count requires a finding on that exact path. Associated only means another finding flagged the commit. The same distinction is available under `panels.impact[].fileEvidence` in `insights.json`. CSV files quote text and prefix formula-like values with an apostrophe. Keep JSON for original values. Treat all reports as sensitive repository information.

The chart shows months with activity by author date. A flagged commit counts once per group. Merge diffs use the first parent, so chart totals may include integrated work twice. Contributor counts, code checks and AI review exclude merges. Renames count as delete/add pairs. A type change, such as a file becoming a symlink, counts as one changed file. Feature names come from the model, a conventional scope or a path heuristic. The scanner processes commits serially and holds the report in memory. Individual Git outputs default to a 128 MiB limit.

### Review signals

Rules flag 400+ changed lines, possible missing tests, disabled tests, defect labels, and additions such as eval, execSync or innerHTML. When source is available, the CLI checks matching JavaScript and TypeScript additions against executable syntax. Unverified text matches can include comments and examples. Verify them against `git show <id>`. AI findings are suggestions. Neither scanner runs project tests.

Profiles group by canonical email using Git mailmap information. A follow-up requires a message line starting with `Fixes: <sha>`, `Reverts: <sha>` or `This reverts commit <sha>`. At least seven hex characters must resolve uniquely to a scanned ancestor. Each original commit counts once. The pairing suggestion appears on the contributor's latest scanned non-merge commit when at least two distinct originals have follow-ups, at least five commits were sampled and the linked share is at least 20%. These are provisional defaults, not calibrated quality scores. Classifications and AI opinions do not trigger pairing. Reverts can reflect product decisions. Inspect both sides of the link and discuss context before using a prompt for coaching. No reviewers are contacted automatically.

## Verify a report

Run `node apps/cli/dist/index.js --repo ../store verify` after a scan to check the saved report against Git. It recomputes the overview's figures with a separate `git log` read, where merges are compared with their first parent and renames count as a deletion and an addition, as in the scan. It then compares them with the figures the dashboard shows:

- commits, distinct authors and files
- lines added and deleted
- commits per author month, folder group and author

Each difference is printed with both values, and differences set exit status 2. A limited scan is compared on its scanned commits only. A commit at a shallow boundary has no diff on either side. Flags, complexity and grades come from analysis rather than Git, so verify does not cover them.

## Preview and rewrite

This command edits titles only. It preserves file content and cannot remove leaked credentials or repair historical code.

```sh
node apps/cli/dist/index.js scan -r ../store -o ./store-report
node apps/cli/dist/index.js rewrite -r ../store -o ./store-report
node apps/cli/dist/index.js rewrite -r ../store -o ./store-report --branch review/conventional
git -C ../store diff HEAD review/conventional
```

Titles follow `type(scope)!: description` with optional breaking-change marker and a 72-unit limit. Longer suggestions use an ellipsis and retain ending words when possible. The original subject stays in the report. Types include `feat` for new behavior, `fix` for corrections, `regression` for regression-related work, `defect` for defect-related work, plus `revert`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `style`, `chore` and `merge`. A defect label alone does not establish that a commit introduced a bug.

Edit desired `commits[].title` values in knowledge.json and repeat the preview before writing. The dashboard remains a snapshot of the scan. The rewrite checks HEAD and the full commit list. It builds new commit objects and creates a previously unused local branch without switching branches or pushing. It preserves trees, parent order, authors, committers, timestamps and all message bytes after the first line. Changed commits and descendants get new IDs. Existing tags and hashes embedded in message bodies still refer to original objects. Keep the original history and use `mapping.json` for ID translation. Rewriting refuses shallow histories and affected signed, mergetag or explicitly non-UTF-8 commits. A failed write can leave unreachable Git objects.
