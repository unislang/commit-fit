# Change details and measurements

[All guides](README.md) · [Explore a contributor or a large commit](#explore-a-contributor-or-a-large-commit) · [Project boundaries and commit metadata](#project-boundaries-and-commit-metadata) · [Structural review signals](#structural-review-signals) · [Cyclomatic complexity](#cyclomatic-complexity)

## Explore a contributor or a large commit

The [change log](../examples/demo.html#changes) starts with the newest 50 matching commits. **Older commits** and **Newer commits** move by 50, keeping one neighboring page for comparison. Up to 100 summaries stay mounted. The overlapping page keeps its expanded details and file filters. Evicted rows reopen collapsed. **Newest** and **Oldest** jump to the ends. For longer histories, enter a page number to jump directly to a group of 50. Changing filters starts a fresh selection. Large searches yield between batches and discard unfinished work when filters change.

The diff and complexity charts and their **View data** tables share pages of 100 commits. Monthly activity uses 120 months. Start at the latest page and use the previous, next or page number controls. Each chart's zoom operates inside its current page. In the time explorer, the slider spans the full selection and moves the chart, date picker and table through windows of up to 120 active periods. Cumulative values and rolling means carry across windows.

Filters, matching counts and aggregate totals apply to the whole selection. Role rankings show five results at a time, project and repository grids show 12 cards, and contributor, health and file lists show 20 rows. Search before paging to find matches anywhere in an inventory.

The standalone HTML keeps all history offline. At 500 commits, a change with over 1,000 files, or a file with over 1,000 recorded ranges, the report uses [ordered blocks](../packages/dashboard/src/history.ts). The browser releases each block's JSON after validation and decodes long range lists on demand. The full HTML, the in-memory index and whole-history calculations still scale with the data. Use `knowledge.json` for programmatic access to the complete snapshot.

Select **Author** on Overview. **Code changes over time** orders commits by committer timestamp. Each ECharts bar represents a commit with additions above zero and deletions below. Hover for the summary, file count and complexity delta. Select a bar or a **View data** row to open the matching change. The key is the mailmap-aware author email with a name fallback. Use the browser Back button to return to the selection. Counts reflect matching whole commits, including other paths touched in a cross-project commit. A selected contributor's activity alone cannot establish quality, effort or responsibility for an incident.

The offline [Mermaid](https://mermaid.js.org/config/usage.html) map connects a shortened summary to files, line ranges, cyclomatic changes and review suggestions. Small changes show four paths per diagram page. The map previews two ranges and two structural observations per path plus up to three commit-level rule names. Shortened labels use a limited character set. The text and tables retain the full path, details and recorded ranges. Open **Mermaid source** to reuse the graph. No raw source lines are saved in the dashboard.

For a large example, search the [demo change log](../examples/demo.html#changes) for **migrate catalog fixtures**. Expand the change and search within it for `item-2503.json`. Choose **Map this file** to render only that path.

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

## Structural review signals

The JS and TypeScript parser compares each function before and after the change. It reports growth reaching a threshold with a source line, both measurements and a suggestion. Configure `longMethodLines` (50), `switchCases` (5), `nestedConditions` (3) and `cascadeBranches` (2) under `analysis.complexity`. The review rules use physical line span, switch case count including default, syntactic nesting of conditionals, and the number of `else if` branches in one conditional chain. An `else if` continues its chain rather than nesting, so a long chain is reported as a Conditional cascade, with dispatch through polymorphism, a switch or a lookup table as the suggestion. An `if` inside an `else { … }` block still nests.

Under `analysis.complexity`, `maxParameters` defaults to 5. A new or growing six-position signature prompts review even if decision complexity stays constant. Optional, defaulted and rest inputs count once each. A TypeScript `this` receiver is excluded. A variadic call with many values does not imply a long declaration.

`documentation` defaults to `"exports"` for directly exported functions and directly exported function-valued variables. Choose `"named"` to include local named implementations and methods, or `"off"` to disable this check. A larger count of missing descriptions, simple parameter names, direct value returns or explicit throws produces a review finding. The check looks for JSDoc markers. It cannot confirm that prose is accurate, that a propagated exception was documented, or that a later named export was public. Destructured inputs need manual review. Roots follow the inventory policy.

- Review a [Long Method](https://refactoring.guru/smells/long-method) for separable phases before trying [Extract Function](https://refactoring.com/catalog/extractFunction.html).
- Review deep conditionals for [guard clauses](https://refactoring.com/catalog/replaceNestedConditionalWithGuardClauses.html) and complex decisions for [Decompose Conditional](https://refactoring.com/catalog/decomposeConditional.html). For a growing [switch](https://refactoring.guru/smells/switch-statements), consider GoF [Strategy](https://refactoring.guru/design-patterns/strategy) only when the cases implement interchangeable algorithms.
- Nested loops trigger review when maximum loop depth rises to two or more. Two full scans of independent lengths n and m can cost O(n × m), or O(n²) for equal lengths. Check bounds, early exits, shared cursors, memory and benchmarks. A syntax tree alone cannot establish asymptotic runtime.

## Cyclomatic complexity

Scans compare full source blobs on both sides of each change, including the first parent of a merge. The chart is a sequence of signed changes in Git traversal order. It is not a running repository total. Select a bar and expand the commit for before and after totals and per-function differences, including offsetting changes. The query command also searches changed function names.

Babel measures JS, JSX, TS and TSX. Python and Go are measured with the WebAssembly build of [tree-sitter](https://tree-sitter.github.io/) and its Python and Go grammars, which ship with the CLI, so nothing is compiled at install time. Each function starts at one. Conditions, loops, catch clauses, non-default switch cases, logical operators, logical assignments, default parameters and optional links increment the innermost scope. In Python, `elif`, `except`, conditional expressions, comprehension `for` and `if` clauses, non-wildcard `match` cases and `and` or `or` count, and a lambda counts toward its enclosing function. A method's `self` or `cls` is not a parameter. An `elif` is a branch of its chain, like an `else if`. In Go, `for` loops, non-default `case` clauses of `switch`, type switch and `select`, and `&&` or `||` count. A function literal is scored on its own, under its enclosing function. In `a, b int` each name is a parameter, and a method receiver or result is not. A `select` is not a switch. Python docstrings and Go doc comments are not checked yet, so missing documentation is reported for JavaScript and TypeScript only. Top-level decisions are grouped into a module score with its own baseline of one. File complexity sums these scores. Added and deleted functions have a zero on the absent side. Matching uses function names, nesting and occurrence order, so renames or reordered anonymous callbacks can appear as removals and additions. A higher total can also reflect adding small functions.

Under `analysis.complexity` configure `enabled`, ordered `languages` entries with `match` and `syntax` (`js`, `jsx`, `ts`, `tsx` or `python`; `**/*.py` is measured by default), `exclude` globs, `maxBytes` per source and `warnIncrease` per function. By default a rise of five or more prompts review outside merges. Unsupported, binary, oversized and unparsable files are unmeasured. Raw blobs are not persisted. The Git buffer limit still applies to the batch of source files before parsing.
