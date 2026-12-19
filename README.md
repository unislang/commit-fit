# Commit Fit

See the [engineering review](docs/engineering-review.md), [CLI modules](apps/cli/src/README.md), [package map](packages/README.md) and [local clone and rate limit guide](docs/github-and-local-review.md).

Review a local Git history, explore where changes concentrate, and prepare a new branch with conventional commit titles. The report runs offline in a browser. Open [the demo](examples/demo.html) for synthetic data or run `pnpm demo` to regenerate it.

Preview the [2,504-file commit](examples/dashboard-large.png), [author timeline](examples/dashboard-author.png), [commit diagram](examples/dashboard-commit.png), [co-change graph](examples/dashboard-coupling.png), [role reports](examples/dashboard-roles.png) and [project inventory](examples/dashboard-projects.png).

## Install the CLI

Use Node.js 22.13 or later, npm and Git. Download and extract the **commit-fit** workflow artifact from a successful [main build](https://github.com/unislang/commit-fit/actions/workflows/ci.yml). From the download directory install its npm archive. For local analysis, no provider, account or config file is needed.

```sh
npm install --global --offline --omit=optional ./commit-fit-1.0.0.tgz
commit-fit --repo ../my-project scan --limit 100
commit-fit query --priorities
```

Open `.commit-fit/index.html` under the working directory. Keep this folder out of version control. It contains repository and contributor information. To include optional model support, install with `npm install --global --include=optional ./commit-fit-1.0.0.tgz` while online. Use `commit-fit --help` for the full command list.

Copyright © 2026 Robert Lindley. The [personal use license](LICENSE) permits individual, noncommercial use. Corporate, enterprise and other organizational use requires a separate written license from Robert Lindley. Run `commit-fit license` to read the terms.

## Run from source

Use Git and Node.js 22.13+. Use pnpm 10.34.9 as pinned in package.json. Run `pnpm install --frozen-lockfile` followed by `pnpm build` from the workspace root. From this directory on Windows the included PowerShell launcher also checks NVM for Windows if the active Node runtime is unavailable.

```powershell
.\commit-fit.ps1 scan --repo D:\projects\store --limit 100
Start-Process .\.commit-fit\index.html
.\commit-fit.ps1 query checkout --alerts
```

On any supported platform use `node apps/cli/dist/index.js` in place of the launcher. Run `pnpm package:cli` from the root to build and verify an installable archive and SHA-256 checksum under `dist/`. See the [release guide](docs/distribution.md). Use `--help` on any command.

The default output is `.commit-fit` under the current working directory. Use a separate `--out` directory per project and supply it again for query and rewrite. A new scan replaces the previous report in that directory. The tool scans commits reachable from HEAD, in parent-before-child order, excluding uncommitted changes. Use a complete clone for full coverage. A limit restricts the analysis and author statistics to the selected sample.

## Repeat scans

To reuse completed work, add `"cache": { "directory": "../private-state" }` to the configuration. This enables offline commit checkpoints and shared GitHub scheduling on one machine. The [incremental configuration](examples/incremental.config.json) also opts into storing model reviews and private GitHub clones. Use it only with a trusted local storage directory outside the report tree.

```sh
node apps/cli/dist/index.js --config examples/incremental.config.json --repo ../service --out reports/service scan --limit 100
```

Repeat the command to check the `reuse` counts in `knowledge.json` and `insights.json`. Every run rebuilds report totals from the selected history. The [storage guide](docs/cache.md) covers invalidation, interrupted scans, clone refresh, quota groups and recovery. Leave out `cache` to use temporary GitHub clones and run without persistent result storage.

## Prioritize review work

Open **Role reports → Engineering manager** for first-parent re-edits, paths with findings, complexity and artifact churn. In **AI engineer → Agent trials**, compare acceptance and costs including failed attempts. The report puts **Below norm** and **Trade-off** rows first. Expand a row for evidence. Use **Filters** to narrow the commit selection. The [outcome guide](docs/change-outcomes.md) explains local baselines, configuration, limits and the agent development patterns to investigate. [Try the synthetic replay](examples/demo.html#reports/6).

Open **Health → Review priorities** to inspect ranked findings, follow earlier matches and compare subsequent decreases. Choose **Complexity reductions** and filter by **Still needs review** or **Below threshold**. The dashed line shows when a function warrants review. Check the function, other code and net file change together. The [review guide](docs/review-priorities.md) explains how to read the charts, repeat a self-scan and distinguish initial inventory from new alerts.

```sh
node apps/cli/dist/index.js --config examples/incremental.config.json --repo . scan --provider offline
node apps/cli/dist/index.js query --priorities
node apps/cli/dist/index.js query "scan-history.ts" --priorities --json
```

## Walk through time

Open the [Time explorer](examples/demo.html#trends) in a browser. It uses the report's local data. The demo has 84 synthetic commits and simulated review evidence. **On this page** jumps to sections from the persistent header.

1. Start with **Year**, pick a year, then choose **Explore months** and **Explore days**. Choose **All dates** to remove the zoom boundary. Changing the time scale keeps the selection anchored to the same date when possible.
2. Drag across the commit volume bars, use the arrow keys, or press **Play**. The slider visits active periods. Dense histories group the volume bars while retaining a stop for every period. Use the date picker for an exact stop.
3. Switch between the [trend](examples/dashboard-trends.png), [file map](examples/dashboard-file-map.png) and **Data table**. The map groups changed paths one directory at a time. Click a folder and move through time to follow that folder, even across periods when it had no changes. Click a file to see its commits. **Browse paths and line counts** gives keyboard access to the full names and totals. Pages contain up to 24 entries ordered by churn. Areas are relative to the current page and use at least one unit for binary and zero-line changes.
4. Choose **On this page** and jump to **Changes** for the [period breakdown](examples/dashboard-period.png). The timeline stays in reach on taller screens while you follow the files, additions, deletions, contributors and review evidence. Open any row or the full period to inspect the diffs and recorded line ranges. Use browser Back to return. Search and author filters select commits. The map includes all paths in those commits. Opening a directory only changes the map.

**How to read the chart**

- Dates use UTC commit time, falling back to the author timestamp. The time explorer excludes merges and invalid dates. Empty periods are skipped. The overview's activity chart groups by author month and includes merges.
- Cyclomatic complexity starts at zero and adds the measured deltas in the filtered history. Zooming carries the earlier balance forward. This is a trajectory of measured changes. It cannot establish whole-repository complexity at a revision. A candle connects opening and closing balances and its wick shows the extremes. **Largest offset** jumps to the largest amount of growth canceled by reductions within one period. For example, +9 and −8 give a net increase of 1, total movement of 17 and an offset of 8.
- [DIFF defect signals](examples/dashboard-defects.png) counts model-reviewed commits with a suspected behavior error, including partial reviews. A commit counts at most once. Rule-only commits are ineligible. Check the coverage and verify the patch before treating a signal as a defect. **Review findings** includes both rules and model findings. **Corrective changes** uses commit labels. These measures describe changes and should never be used as individual performance scores.
- The dashed line uses 3, 6 or 12 consecutive measured calendar periods. Complexity averages closing balances. Rates divide affected by eligible commits across the window. A dash means the observation or comparison is unavailable. The data table shows the underlying counts and rates rounded to two decimal places.

## Repository health

Open [Health in the demo](examples/demo.html#health) or see [the screenshot](examples/dashboard-health.png). Each repository has a `manifest.json` containing its scanned revision, project roots and tooling, workflow paths, Dependabot configuration, diagnostic checks and available dependency counts. `knowledge.json` and `insights.json` include the measurements. Expand a check for the rule, observed values, recommended action and available evidence. Following a commit clears historical filters. **Review** means the rule matched. **Unknown** means the scan lacked data. **Clear** means only that the measured condition did not match. A limited scan can miss earlier issues.

To try this locally, run the following in the workspace root with your own repository path.

```sh
node apps/cli/dist/index.js scan --repo ../my-service --provider offline --sbom-file examples/dependencies.spdx.json
```

The example is synthetic. Supply your own SPDX 2.x JSON file or omit the flag for a history-only scan. Repeat the scan in the same output directory to compare check status with the last compatible run. Set `--fail-on-health medium` or `--fail-on-health high` to return exit code 2 on matching health reviews. This gate operates independently of `--fail-on` for commit alerts. See [diagnostic rules and extension points](docs/repository-health.md) for the configuration contract and phases.

## GitHub access and portfolios

GitHub commands require [GitHub CLI](https://cli.github.com/) and Git. Choose a browser login or a local token. For browser OAuth, run `node apps/cli/dist/index.js github login`. Complete authorization with GitHub, including organization SSO if required. The [GitHub CLI login documentation](https://cli.github.com/manual/gh_auth_login) describes its credential store and possible plain-text fallback. Use `gh auth status` to check storage and `gh auth switch` to change accounts.

For a local token, copy [.env.example](.env.example) to `.env` in the working directory and fill in `GITHUB_TOKEN` privately. No separate login is required. Keep the file out of version control. The CLI reads only token variables from this file for GitHub commands. It does not load the file into the parent process or scan target. An existing shell token takes priority. Within each source [GitHub CLI variable precedence](https://cli.github.com/manual/gh_help_environment) applies, with `GH_TOKEN` before `GITHUB_TOKEN` and separate enterprise server names.

```sh
node apps/cli/dist/index.js github status
node apps/cli/dist/index.js github orgs
node apps/cli/dist/index.js github repos --org team-one team-two
node apps/cli/dist/index.js github discover --org team-one team-two
node apps/cli/dist/index.js github scan --inventory .commit-fit/github-inventory.json --limit 100
node apps/cli/dist/index.js github scan --org team-one team-two --limit 100
node apps/cli/dist/index.js github scan team-one/service team-two/service --limit 100 --provider offline
node apps/cli/dist/index.js github scan team-one/service --sbom --compare-secrets
```

Use a trusted file with `--config settings.json github scan` to repeat a selection. For example, this configuration uses one credential and two organizations.

```json
{
  "github": {
    "hostname": "github.com",
    "executable": "gh",
    "auth": "token",
    "tokenEnv": "GITHUB_TOKEN",
    "envFile": ".env",
    "organizations": ["team-one", "team-two"],
    "includeArchived": false,
    "includeForks": false,
    "repositories": ["team-one/service", "team-two/service"],
    "sbom": true,
    "compareSecrets": false
  }
}
```

- `auth` defaults to `auto`, which tries a token then the stored login. Set `oauth` to ignore tokens or `token` to require one. `tokenEnv` names the variable. Set `envFile` to `false` to disable file loading. `github --env-file path status` overrides the configured path. Paths are relative to the current working directory. The implicit `.env` is optional. Choose the host in the same configuration as a custom token name.
- `github discover` saves a versioned inventory without cloning. It uses the requested organizations, configured `organizations`, or all repositories visible to the account. Octokit pages through the [GitHub repository listing](https://docs.github.com/en/rest/repos/repos#list-organization-repositories) using the same quota policy as metadata reads. A successful listing only covers repositories visible to that credential.
- REST calls share one session per command. Git transfers run sequentially with a separate cooldown. Processes using the same cache directory and quota group can share Git and REST deadlines. See [configuration and retry behavior](docs/github-and-local-review.md).
- Choose one scan source. Use `--inventory` to reuse discovery, `--org` to discover and scan together, or explicit repository arguments. Without these, the scan uses configured `repositories`. Discovered forks and archived repositories require `--include-forks` and `--include-archived` respectively or equivalent configuration. Disabled entries are skipped. The CLI rechecks repository metadata before scanning inventory targets. Refresh discovery if identity, visibility, status or branch changed.
- Each run uses one host and account. By default the CLI clones the default branch into a temporary bare repository and removes it afterward. With `cache.clones`, each run refreshes the selected branch and tags in a private bare repository. A limit bounds analysis while Git still downloads history. Scans do not push or edit remote history.
- `--sbom` requests the [GitHub SPDX export](https://docs.github.com/en/rest/dependency-graph/sboms) with read access to contents. Octokit uses retry and throttling plugins. `github.retries` defaults to 2, `maxRetryAfterSeconds` to 90 and `timeoutMs` to 60000. The requested export must succeed. `--no-sbom` skips it. The saved `sbom.spdx.json` describes the supplied snapshot, which may differ from the scanned HEAD. The dashboard groups package versions, shows incoming and outgoing dependency counts and flags missing license declarations. These are inventory checks, not an advisory scan.
- `--compare-secrets` opts into reading repository-level name and timestamp metadata via the [Actions](https://docs.github.com/en/rest/actions/secrets#list-repository-secrets) and [Dependabot](https://docs.github.com/en/rest/dependabot/secrets#list-repository-secrets) listing endpoints. Fine-grained access requires **Secrets** and **Dependabot secrets** read permissions. Missing access yields **Unknown**. Values are never requested. An older matching Dependabot name warrants a rotation check when the credentials serve the same purpose. Dates alone cannot establish a failure. `--no-compare-secrets` disables the requests. Workflow and Dependabot files are identified at HEAD by `github.workflowFiles` and `github.dependabotFiles` globs. File presence cannot confirm a successful workflow run.

For independent local repositories, run `node apps/cli/dist/index.js portfolio repos.json` with paths relative to the manifest file.

```json
{"repositories":[{"name":"team-one/service","path":"../service-one"},{"name":"team-two/service","path":"../service-two"}]}
```

Open `.commit-fit/portfolio/index.html` or the equivalent under `--out`. The [portfolio preview](examples/dashboard-portfolio.png) shows owner, search, sort and health filters. Select **Changed checks** for status transitions. A failed repository or organization listing produces a partial report and exit code 1. The coverage section identifies missing, stale and skipped targets and links the previous successful report when available. Only current results contribute to totals. Shared commits count once per repository. Each attempt has a separate directory under `portfolio/repositories`. Use `portfolio.json` to map keys to repositories. Older reports remain on disk until removed.

**Privacy**. Keep separate output directories for different audiences. The offline reports contain project details, personal data and, when enabled, secret names and dates. Anyone with file access can read them. OAuth protects the GitHub operation. Role selection only changes navigation. Protect the exported files separately.

## Configuration

Run `node apps/cli/dist/index.js config` for a JSON starter with defaults, or use [the example configuration](examples/commit-fit.config.json). Supply a trusted file explicitly with `--config` or `COMMIT_FIT_CONFIG`. The CLI does not automatically execute or load repository configuration. Unknown properties fail validation. The config command displays file settings and defaults without resolving credential values.

```sh
node apps/cli/dist/index.js --config examples/commit-fit.config.json config
node apps/cli/dist/index.js --config examples/commit-fit.config.json scan -r ../store
node apps/cli/dist/index.js --config examples/commit-fit.config.json scan -r ../store --provider lab --model my-local-model
```

CLI flags override environment variables, then file settings, then defaults. Supported overrides include `COMMIT_FIT_PROVIDER`, `COMMIT_FIT_MODEL`, `COMMIT_FIT_URL`, `COMMIT_FIT_KEY_ENV` and `COMMIT_FIT_OUT`. Use `COMMIT_FIT_NODE` for the PowerShell launcher's Node executable. Set `out`, `limit` and `failOn` in JSON for scan defaults. Use the same configuration for query and rewrite. Remove a configured limit before a full scan for rewriting.

- `providers` maps profile names to `url`, `model`, `keyEnv`, `timeoutMs`, `maxDiffChars` and `temperature`. Use `keyEnv` or `--key-env` for the **name** of an environment variable. Never store the credential in JSON. The CLI accepts OpenAI-compatible chat endpoints. For other protocols, the TypeScript package exposes `reviewer(options, modelFactory)` for an AI SDK model factory. JSON cannot load executable plugins.
- `analysis.code`, `tests`, `docs` and `tooling` replace their default path glob arrays. Empty arrays disable matches. Use Git paths with forward slashes. Matching is case-insensitive and includes dotfiles. Ordered `components` rules assign a feature, scope and optional custom area. An explicit conventional scope wins for the title. Set `folderDepth` and `featureRoots` for other layouts.
- `analysis.largePatch`, `testGap`, `dynamicExecution`, `disabledChecks` and `pairing` control review signals. `ranges.files` and `ranges.lines` are ascending inclusive upper bounds stored with each report.
- `git.executable`, `git.context` and `git.maxBuffer` select the command, patch context lines and output byte limit. Only use configuration files you trust because they can select an executable.

## Local AI

Start LM Studio's local API server or Ollama and choose an installed chat model that can reliably return JSON. Replace the model IDs in these examples with the IDs on your server.

```sh
node apps/cli/dist/index.js scan -r ../store --provider lmstudio --model my-loaded-model --limit 10
node apps/cli/dist/index.js scan -r ../store --provider ollama --model qwen2.5-coder:7b --limit 10
```

Commander handles CLI options. A Mastra agent uses an AI SDK OpenAI-compatible chat model at `http://127.0.0.1:1234/v1` for LM Studio or `http://127.0.0.1:11434/v1` for Ollama. Override the base with `--url`. Only loopback HTTP(S) is allowed by default. Sending subjects and source patches to remote HTTPS requires explicit `--allow-remote` on each scan. `COMMIT_FIT_KEY` is a fallback for local endpoints only. Redirects are disabled. Check your local server's own logging and forwarding configuration before processing private code.

Default `offline` mode uses Git, patch statistics, changed symbols and rules only. AI mode additionally sends each nonempty non-merge subject and, by default, the first 16,000 UTF-16 units of its patch to the configured server. The report records `partial` for truncated reviews. The scan reviewer has no tools. Responses are validated with Zod. A timeout, invalid JSON or invalid schema stops the scan before publishing the report. Retry with a smaller sample or a different model. Review generated text before applying it.

## PR replay

[Configure a paired replay](examples/replay/README.md) with a trusted [task manifest](examples/replay/experiment.json). A Mastra workflow uses AgentController and a tool-capable Agent to implement the original task in two isolated file maps, then runs Mastra acceptance and reference scorers. Compare paired token counts, model and tool calls, implementation time and complexity. `pnpm test:replay` uses a scripted provider and the cached Docker image `node:24` to test the entire command. The agent edits only selected UTF-8 files. No branch is modified.

## Explore a contributor or a large commit

The [change log](examples/demo.html#changes) starts with the newest 50 matching commits. **Older commits** and **Newer commits** move by 50, keeping one neighboring page for comparison. Up to 100 summaries stay mounted. The overlapping page keeps its expanded details and file filters. Evicted rows reopen collapsed. **Newest** and **Oldest** jump to the ends. For longer histories, enter a page number to jump directly to a group of 50. Changing filters starts a fresh selection. Large searches yield between batches and discard unfinished work when filters change.

The diff and complexity charts and their **View data** tables share pages of 100 commits. Monthly activity uses 120 months. Start at the latest page and use the previous, next or page number controls. Each chart's zoom operates inside its current page. In the time explorer, the slider spans the full selection and moves the chart, date picker and table through windows of up to 120 active periods. Cumulative values and rolling means carry across windows.

Filters, matching counts and aggregate totals apply to the whole selection. Role rankings show five results at a time, project and repository grids show 12 cards, and contributor, health and file lists show 20 rows. Search before paging to find matches anywhere in an inventory.

The standalone HTML keeps all history offline. At 500 commits, a change with over 1,000 files, or a file with over 1,000 recorded ranges, the report uses [ordered blocks](packages/dashboard/src/history.ts). The browser releases each block's JSON after validation and decodes long range lists on demand. The full HTML, the in-memory index and whole-history calculations still scale with the data. Use `knowledge.json` for programmatic access to the complete snapshot.

Select **Author** on Overview. **Code changes over time** orders commits by committer timestamp. Each ECharts bar represents a commit with additions above zero and deletions below. Hover for the summary, file count and complexity delta. Select a bar or a **View data** row to open the matching change. The key is the mailmap-aware author email with a name fallback. Use the browser Back button to return to the selection. Counts reflect matching whole commits, including other paths touched in a cross-project commit. A selected contributor's activity alone cannot establish quality, effort or responsibility for an incident.

The offline [Mermaid](https://mermaid.js.org/config/usage.html) map connects a shortened summary to files, line ranges, cyclomatic changes and review suggestions. Small changes show four paths per diagram page. The map previews two ranges and two structural observations per path plus up to three commit-level rule names. Shortened labels use a limited character set. The text and tables retain the full path, details and recorded ranges. Open **Mermaid source** to reuse the graph. No raw source lines are saved in the dashboard.

For a large example, search the [demo change log](examples/demo.html#changes) for **migrate catalog fixtures**. Expand the change and search within it for `item-2503.json`. Choose **Map this file** to render only that path.

- Above 20 files the dashboard shows the five largest folders, a search across the full path list and sorting by churn, complexity rise, Git order or path. Folder selection and local search affect the list only. **All files** clears both. Files, ranges, functions and alerts page independently in groups of 20.
- The scan streams patch text into the range parser and local checks. Model calls have a separate `maxDiffChars` budget. A partial AI review can miss any later change. Git statistics, folder totals and local rules still use the full patch.
- Source calls use `analysis.complexity.batchFiles` (32 by default) and check object sizes before fetching blobs. Manifest reads use `analysis.discovery.batchFiles` (64). Co-change analysis skips commits above `reporting.cochangeMaxFiles` (30). It considers up to `reporting.cochangePairBudget` (500,000) pair observations, starting from the newest end of the selection. A 30-file commit costs 435 observations. The dashboard and `insights.json` report oversize batches (`skipped`) and older batches outside the budget (`budgetSkipped`) separately. Other measures still use the entire selection.
- The CLI and browser still hold the structured report in memory. Space grows with commits, paths, functions and ranges. Individual very long lines, Git metadata, the tree and manifest batches can still hit memory or `git.maxBuffer` limits. For a very large history, scope the sample with `--limit` or adjust those limits.

## Project boundaries and commit metadata

Keep intent in the [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) title. Use a blank line and [Git trailers](https://git-scm.com/docs/git-interpret-trailers) to preserve context that the tree cannot establish.

```text
feat(checkout): match pending orders to payment retries

Task: SHOP-42
Component: checkout
Assisted-by: local-reviewer
```

The scanner reads allowlisted single-line keys in the last paragraph, searchable in the dashboard and CLI. Configure `analysis.discovery.trailerKeys` to limit what gets stored. A trailer is an assertion by the committer. Keep verification of signatures, approvals and deployments separate. Scanning leaves Git history unchanged.

**Projects** shows the scanned HEAD. In historical views, the scanner uses Git trees and blobs from the relevant revision, reusing first-parent inventory while markers are unchanged. Each file uses the nearest manifest directory, with a root fallback and prior context for deletions when available. This is a path heuristic. It does not resolve arbitrary workspace membership, build logic or transitive dependency graphs. Hotspots can group by project, language, manager, tool or library.

- `analysis.discovery.languages`, `manifests` and `tools` map names to Git path globs. The first matching language wins. Bare filename patterns match at any depth. `managers` maps ecosystem names to manager names and marker arrays. Replace a category with your own rules or start from the complete output of `config`.
- Examples include pnpm, npm, Yarn and Bun, Maven and Gradle, and pip, uv, Poetry and Pipenv. The nearest matching markers per ecosystem win. Conflicting markers at the same level appear together. A [Node packageManager declaration](https://nodejs.org/api/packages.html#packagemanager) also supplies evidence. A bare package.json does not prove a specific manager.
- Libraries are observed declaration names for projects whose manifests changed. Parsers recognize literal Node and Composer JSON entries, simple [Maven dependency coordinates](https://maven.apache.org/guides/introduction/introduction-to-the-pom.html), common NuGet PackageReference entries and simple requirements files. A declaration may be unchanged in a modified manifest. Unsupported or oversized manifests are listed as unavailable. The scanner runs no project build scripts.

## Role reports and evidence

Choose **View as** for Engineering manager, Project manager, Service owner, Security auditor, Developer or AI engineer. Each starts with a different grouping in the [canvas activity map](examples/dashboard-map.png). Choose a row for the whole group or a cell for one author month. Pin a selection to compare totals, then use **Break down** to see files or authors and **Open commits** to inspect the changes. File, folder, project and language groups count additions and deletions only in the matching files. A drill-down keeps that file selection. Flags and corrective labels describe the whole commit. Other groups such as tags can overlap and include all matching commit lines. Color intensity is relative to the visible page. The map has native controls with visible counts, arrow-key navigation, Home, End and Enter. Data stays available with forced colors or without a canvas context.

See the expanded [contributor history](examples/dashboard-contributor.png) and [mobile view](examples/dashboard-contributor-mobile.png). Use **Filter by author** to see the timeline or follow a linked change to inspect its context.

Use **Reports** to switch views, then choose a group to open the supporting commits. **Period** counts back from the scan timestamp. **After Git tag** excludes the tagged commit and its scanned ancestors. Filters intersect. **Print / PDF** uses the currently displayed rows. Expand more rows before printing if needed. The unfiltered `insights.json` includes panel values, commit IDs, thresholds, graph neighbors and matched replay metrics.

| View | Questions to investigate |
| --- | --- |
| Engineering | Where are review warnings, frequent changes, limited shared ownership and growing complexity concentrated? |
| Delivery | Which features attract corrective work? What changed since the last tag or linked release? |
| Service health | Which repeatedly changed areas have high observed complexity? Which incidents or deployments overlap? |
| Security | Which control surfaces changed? Which warnings and external records need review? |
| Development | Which files change together? Which functions grew more complex? Who has context for a review? |
| AI engineering | Which paired tasks passed their oracle, and what changed in calls, tokens, time and complexity? |

**Project** and **Language** must match the same file. Line totals, file history, measured complexity and findings with paths use the matching files. Commit summaries, tags, unlocated findings and linked events retain whole-commit context. Package manager is a commit filter.

Role analysis excludes merges and unavailable shallow diffs. Imported evidence and revision markers can include merges. Missing external evidence means unknown. Import local JSON with full scanned object IDs and offset-aware timestamps. Supported kinds are `incident`, `deployment`, `release`, `security`, `review`, `signature`, `task`, `agent` and `quality`. See [quality measurements and review signals](docs/change-outcomes.md#review-signals) for an optional before-and-after record. Replace the placeholder in this example.

```json
[{"commit":"<full commit ID>","source":"CI","kind":"deployment","label":"Checkout canary","status":"Passed","date":"2026-03-12T13:00:00Z"}]
```

```sh
node apps/cli/dist/index.js scan -r ../store --evidence events.json --replay-report run-a/replay.json run-b/replay.json
```

Both imports are optional. Each replay task must overlap the scan. The importer rejects accepted trials with explicitly incomplete work, unchanged files, a failed check or an imperfect exact-reference match. It preserves available check, prompt and guidance hashes and strips edit payloads. Treat all supplied evidence and summaries as sensitive and verify their provenance. The report reconstructs savings from adjacent baseline and candidate trials. Contradictory summary claims appear in **Review signals**. Complexity savings require both attempts to pass with identical nonempty measured path sets. A single pair cannot establish a lasting improvement.

Add views using the [reporting schema](packages/domain/src/reporting.schema.ts) and [available panels](packages/reporting/src/views.ts). This example adds one role and overrides the review thresholds.

```json
{
  "reporting": {
    "frequentChanges": 8,
    "functionComplexity": 12,
    "entropyFiles": 6,
    "entropyShare": 0.85,
    "cochangeMinimum": 3,
    "cochangeMaxFiles": 40,
    "cochangePairBudget": 500000,
    "couplingNeighbors": 5,
    "views": [
      {"name":"Release readiness","description":"Inspect release evidence and sensitive changes.","panels":["releases","controls","priority","evidence"]}
    ]
  }
}
```

**Hotspot matrix** compares touch frequency and peak observed post-change complexity of functions whose scores changed. The matrix excludes paths without such observations. **Dispersed changes** uses Shannon entropy of positive per-file churn, divided by the maximum for that number of files. A high score means lines are spread evenly. A one-time migration can produce high entropy without frequent future edits.

**Change coupling** builds an undirected graph. Edges count commits that touched both paths. Hubs require at least four neighbors by default, each seen together at least twice. The graph shows the five strongest edges per hub. Check for [Shotgun Surgery](https://refactoring.guru/smells/shotgun-surgery) when a single responsibility repeatedly requires updates across paths. Inspect the commits before applying [Move Function](https://refactoring.com/catalog/moveFunction.html). Tests, generated code and release work can also explain the pattern.

## Structural review signals

The JS and TypeScript parser compares each function before and after the change. It reports growth reaching a threshold with a source line, both measurements and a suggestion. Configure `longMethodLines` (50), `switchCases` (5) and `nestedConditions` (3) under `analysis.complexity`. The review rules use physical line span, switch case count including default, and syntactic nesting including else-if chains.

Under `analysis.complexity`, `maxParameters` defaults to 5. A new or growing six-position signature prompts review even if decision complexity stays constant. Optional, defaulted and rest inputs count once each. A TypeScript `this` receiver is excluded. A variadic call with many values does not imply a long declaration.

`documentation` defaults to `"exports"` for directly exported functions and directly exported function-valued variables. Choose `"named"` to include local named implementations and methods, or `"off"` to disable this check. A larger count of missing descriptions, simple parameter names, direct value returns or explicit throws produces a review finding. The check looks for JSDoc markers. It cannot confirm that prose is accurate, that a propagated exception was documented, or that a later named export was public. Destructured inputs need manual review. Roots follow the inventory policy.

- Review a [Long Method](https://refactoring.guru/smells/long-method) for separable phases before trying [Extract Function](https://refactoring.com/catalog/extractFunction.html).
- Review deep conditionals for [guard clauses](https://refactoring.com/catalog/replaceNestedConditionalWithGuardClauses.html) and complex decisions for [Decompose Conditional](https://refactoring.com/catalog/decomposeConditional.html). For a growing [switch](https://refactoring.guru/smells/switch-statements), consider GoF [Strategy](https://refactoring.guru/design-patterns/strategy) only when the cases implement interchangeable algorithms.
- Nested loops trigger review when maximum loop depth rises to two or more. Two full scans of independent lengths n and m can cost O(n × m), or O(n²) for equal lengths. Check bounds, early exits, shared cursors, memory and benchmarks. A syntax tree alone cannot establish asymptotic runtime.

## Cyclomatic complexity

Scans compare full source blobs on both sides of each change, including the first parent of a merge. The chart is a sequence of signed changes in Git traversal order. It is not a running repository total. Select a bar and expand the commit for before and after totals and per-function differences, including offsetting changes. The query command also searches changed function names.

The Babel analyzer supports JS, JSX, TS and TSX. Each function starts at one. Conditions, loops, catch clauses, non-default switch cases, logical operators, logical assignments, default parameters and optional links increment the innermost scope. Top-level decisions are grouped into a module score with its own baseline of one. File complexity sums these scores. Added and deleted functions have a zero on the absent side. Matching uses function names, nesting and occurrence order, so renames or reordered anonymous callbacks can appear as removals and additions. A higher total can also reflect adding small functions.

Under `analysis.complexity` configure `enabled`, ordered `languages` entries with `match` and `syntax`, `exclude` globs, `maxBytes` per source and `warnIncrease` per function. By default a rise of five or more prompts review outside merges. Unsupported, binary, oversized and unparsable files are unmeasured. Raw blobs are not persisted. The Git buffer limit still applies to the batch of source files before parsing.

## Read the commit size charts

The HTML embeds Apache ECharts and works offline. The [overview](examples/demo.html#overview) and [change log](examples/demo.html#changes) have separate routes in one report. Navigation preserves filters during the session. Use **View data** for a keyboard-accessible table with the same filters as the bars. Combine a file range with a line range, month or contributor. Remove a filter using its chip or choose Reset.

**Last commit** uses the newest valid Git committer timestamp in the scan, regardless of dashboard filters. Age is measured at report generation in elapsed 24-hour days. Counts compare the last `analysis.activityDays` days (default 30) with the preceding equal period. Timestamps after the scan and invalid dates are excluded and counted. Older records without a committer timestamp fall back to author dates. The knowledge file stores the result under `activity`. Limited scans and shallow clones can undercount activity. A quiet interval alone cannot establish abandonment.

A shallow boundary retains its real parent IDs and carries `diffUnavailable: "shallow"`. The empty file list and zero counts are placeholders. The scanner skips model review, change alerts and contributor scoring for this revision. Deepen the clone and scan again to recover its diff. A true root still follows `analysis.rootPolicy`.

**Hotspots** supports search across complete paths. Compact rows show the filename first. Choose **Show full names and paths** to read or select wrapped paths, including the omitted middle of a long directory. Use **Filter** to select the exact path and **View change log** to inspect matching commits.

**Change tags** describe which kinds of files a commit touched, independently of the conventional title. A commit can have several tags. The defaults recognize Node and Maven manifests, lockfiles, CI, containers and database changes. A manifest tag does not imply a dependency upgrade. The existing code, test, documentation and tooling globs also produce tags. Set `analysis.tagRules` to a map such as `{ "Build manifest": ["**/pom.xml", "**/package.json"] }` to replace the specialized rules. Search by tag, group hotspots by Tag, or use `node apps/cli/dist/index.js query --tag "Maven manifest"` for an exact match.

| Measure per commit | Default inclusive ranges |
| --- | --- |
| Changed paths | 0, 1, 2–3, 4–5, 6–10, 11–20, 21–50, 51–100, 101–250, 251–500, 501–1,000, 1,001–5,000, 5,001+ |
| Lines added plus deleted | 0, 1–10, 11–50, 51–100, 101–250, 251–500, 501–1,000, 1,001–2,500, 2,501–5,000, 5,001–10,000, 10,001–50,000, 50,001–100,000, 100,001+ |

Replacing one line counts as two changed lines. Binary files and mode-only changes count toward paths and contribute zero text lines. The Unique files metric counts distinct paths across the selection. Expand a commit to see each path's additions, deletions and contiguous edits. Old and new line ranges are one-based and exclude unchanged context. A dash means that side has no affected lines. The JSON stores each range in `files[].ranges` using old and new starting lines plus deleted and added counts. Only read a starting line when its corresponding count is positive.

## Explore the knowledge base

- `index.html` contains all report data, with no CDN dependency. Click a month or hotspot to narrow the change log. Switch to File, Feature, Type or Area to compare activity, including tooling. Expand a contributor to see recurring findings and follow-up dates. Filter by author to see their monthly timeline. Contributor totals always describe the whole scanned sample.
- `knowledge.json` holds commit IDs, parents, mailmap-aware authors, dates, paths, line counts, summaries, proposed titles, findings, explicit links and profiles. Search commit text, paths, people and findings with `node apps/cli/dist/index.js query "Test gap" --json`. The file and dashboard contain personal data and may include sensitive text in summaries. Keep them private. Raw patches are not persisted.
- `alerts.json` contains all alerting findings. The console shows the first ten by review priority. `insights.json` includes the full queue under `review`, and `knowledge.json` keeps the structural inventory under `commits[].baseline.findings`. Use `node apps/cli/dist/index.js scan -r ../store --fail-on high` in CI. Exit status 2 means matching findings, 1 means execution failed. Choose `medium` to include both severities. The threshold covers the entire scanned range, including historical findings.
- `findings.csv` exports the ranked review queue with commit, rule, severity, priority, location, score changes, follow-up and reasoning. The root inventory stays separate.
- `file-evidence.csv` counts one touch per path and revision. A direct count requires a finding on that exact path. Associated only means another finding flagged the commit. The same distinction is available under `panels.impact[].fileEvidence` in `insights.json`. CSV files quote text and prefix formula-like values with an apostrophe. Keep JSON for original values. Treat all reports as sensitive repository information.

The chart shows months with activity by author date. A flagged commit counts once per group. Merge diffs use the first parent, so chart totals may include integrated work twice. Contributor counts, code checks and AI review exclude merges. Renames count as delete/add pairs. Feature names come from the model, a conventional scope or a path heuristic. The scanner processes commits serially and holds the report in memory. Individual Git outputs default to a 128 MiB limit.

### Review signals

Rules flag 400+ changed lines, possible missing tests, disabled tests, defect labels, and additions such as eval, execSync or innerHTML. When source is available, the CLI checks matching JavaScript and TypeScript additions against executable syntax. Unverified text matches can include comments and examples. Verify them against `git show <id>`. AI findings are suggestions. Neither scanner runs project tests.

Profiles group by canonical email using Git mailmap information. A follow-up requires a message line starting with `Fixes: <sha>`, `Reverts: <sha>` or `This reverts commit <sha>`. At least seven hex characters must resolve uniquely to a scanned ancestor. Each original commit counts once. The pairing suggestion appears on the contributor's latest scanned non-merge commit when at least two distinct originals have follow-ups, at least five commits were sampled and the linked share is at least 20%. These are provisional defaults, not calibrated quality scores. Classifications and AI opinions do not trigger pairing. Reverts can reflect product decisions. Inspect both sides of the link and discuss context before using a prompt for coaching. No reviewers are contacted automatically.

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

## Workspace

| Directory | Responsibility |
| --- | --- |
| `apps/cli` | Commander entry point, commands, scan orchestration and report storage |
| `packages/domain` | Report and AI schemas, search and range definitions |
| `packages/git` | Git access, title validation, rewrite planning and branch creation |
| `packages/analysis` | Patch parsing, historical inventory, structural analysis and contributor profiles |
| `packages/reporting` | Role views, entropy, co-change graphs and report data |
| `packages/ai` | Mastra and AI SDK adapter |
| `packages/composition` | [Workflow DSL](packages/composition/README.md), contract inference and Mastra graph generation |
| `packages/replay` | PR task manifests, scoped agent tools, workflow execution and paired evaluation |
| `packages/dashboard` | HTML report, browser TypeScript, ECharts, Mermaid and CSS |
| `scripts` | Generate synthetic examples and check workspace conventions |

pnpm links internal packages with `workspace:*`. Each package exports its compiled public API. Build one package and its dependencies with `pnpm --filter @commit-fit/dashboard... build`. The CLI bundles workspace code and ships its dashboard template alongside the executable. Third-party runtime dependencies are declared in the CLI manifest.

### Mastra conventions

Use [Mastra's documentation index](https://mastra.ai/llms.txt) and check the installed `@mastra/core` declarations when changing framework calls. Commit Fit uses the following layout for each [workflow step](https://mastra.ai/reference/workflows/step) under `src/mastra/workflows/<workflow>/steps/<step>/`. See [compare-reference](packages/replay/src/mastra/workflows/pr-replay/steps/compare-reference) and [score-acceptance](packages/replay/src/mastra/workflows/pr-replay/steps/score-acceptance).

| File | Responsibility |
| --- | --- |
| `inputs.schema.ts` | Declare the Zod input contract or re-export the previous step's output contract when identical. |
| `outputs.schema.ts` | Declare the serializable result and infer its TypeScript type where needed. |
| `step.ts` | Define the step with `createStep`, bind its dependencies and validate its return value. |
| `index.ts` | Re-export the step and both schemas. Keep execution logic out of the barrel. |

Give each step one responsibility. Use a literal action and object ID such as `measure-complexity` and match its folder name. Add a sibling `*.test.ts` for each file. The [layout test](scripts/mastra-conventions.test.ts) checks IDs, step modules and barrels during `pnpm check`. Review the scope of each step in code review.

The [replay plan](packages/replay/src/mastra/workflows/pr-replay/workflow.ts) composes five steps into [Mastra dynamic workflows](https://mastra.ai/docs/workflows/dynamic-workflows). The [runtime](packages/replay/src/mastra/index.ts) registers the graph in memory per task, creates a run per trial and accepts only successful results. Evaluation reconstructs the files from the base and rejects edits outside the task before running checks and [custom scorers](https://mastra.ai/docs/evals/custom-scorers).

Each trial initializes a dedicated [AgentController](https://mastra.ai/docs/harness/agent-controller) with a scoped Agent and in-memory file tools. Only evaluation sees the historical solution. The [patch reviewer](packages/ai/src/mastra/agents/patch-reviewer.ts) is a standalone agent. It uses [structured output](https://mastra.ai/docs/agents/structured-output) with the review schema in the system prompt so local providers can use ordinary chat completions.

## Verification

See [quality gates](docs/quality-gates.md) for dependency rules, complexity ceilings, randomized tests, mutation testing and role-query performance budgets. Run `pnpm test:performance` and `pnpm test:mutation` after the workspace build.

Run `pnpm check` for a dependency-ordered build, formatting, strict TypeScript, type-aware ESLint, Vitest and coverage. The CI matrix checks Windows and Linux with Node 22 and 24. Run `pnpm test` for the build and coverage suite, or `pnpm coverage` after a build. View `coverage/index.html` for details.

Every implementation file has a sibling test, for example `packages/git/src/rewrite.ts` and `packages/git/src/rewrite.test.ts`. Vitest measures source TypeScript directly. The V8 gate requires **95% each for lines, branches, statements and functions in every file** across app and package source and build/demo scripts. Unimported source counts. Test files, type declarations, generated files and tool configuration are outside the gate. The CLI subprocess tests exercise a temporary repository and the provider tests use loopback mock responses.

### Playwright dashboard checks

Install a browser once with `pnpm exec playwright install chromium`. On Windows with Edge installed, set `$env:BROWSER_CHANNEL='msedge'` to use it. The [Playwright configuration](playwright.config.ts) uses offline Chromium contexts, UTC and US number formatting. The tests run separately from the Vitest unit coverage gate.

| Command | Purpose |
| --- | --- |
| `pnpm test:playwright` | Build the demo and run the full browser suite, including accessibility, mobile layouts, canvas interactions and local Git portfolios. CI runs this on Linux. `pnpm test:browser` remains an alias. |
| `pnpm test:playwright:bindings` | Rebuild and run the report and time explorer binding tests. |
| `pnpm exec playwright test --list` | List individual tests. |
| `pnpm exec playwright test trends.bindings.e2e.test.ts --headed` | Watch the controlled history test after a build. |

#### Validate an existing repository scan

After `pnpm build`, point the following test at a trusted directory produced by `scan`. A portfolio member's directory also works. Supply the folder containing both `index.html` and `knowledge.json`. The test reads the files in place and leaves them unchanged. Without the variable it reads `examples/demo.html`.

```powershell
$env:COMMIT_FIT_REPORT_DIR = (Resolve-Path .\.commit-fit).Path
try {
  pnpm exec playwright test report.bindings.e2e.test.ts
} finally {
  Remove-Item Env:COMMIT_FIT_REPORT_DIR
}
```

The [report tests](packages/dashboard/src/browser/report.bindings.e2e.test.ts) read the embedded JSON with page scripts disabled, validate its Zod schema and compare it with the saved snapshot when a directory is supplied. They open the interactive page separately and check active routes, IDs, control references, chart labels, data tables, author filtering, project cards, commit details, diagnostic evidence and available package and key metadata. Counts and ranges are recalculated from the report. The tests sample a commit and its first page of files and ranges. The [time explorer tests](packages/dashboard/src/browser/trends.bindings.e2e.test.ts) use a fixed history with a UTC date boundary, offsetting complexity changes, missing observations, a merge, duplicate findings and a partial review.

For demo failures, inspect the screenshot and trace in `test-results/playwright` before rerunning. Open a trace with `pnpm exec playwright show-trace <path-to-trace.zip>`. Automatic screenshots and traces are disabled when `COMMIT_FIT_REPORT_DIR` is set. Treat assertion output and failure context as potentially sensitive.

The accessibility target is [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/). Automated axe and keyboard checks cover part of that target. Manual assistive technology testing and a review of the deployment are still needed for an accessibility assessment.
