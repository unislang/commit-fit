# GitHub budgets and local model review

Use a **local worktree or bare clone** for disconnected review. For automatic refresh on each GitHub scan, enable [managed clones](cache.md). A local scan reads Git objects directly. It does not contact GitHub for each commit. A complete, self-contained clone also avoids on-demand Git object downloads. Refresh it explicitly when you want new history.

## Choose the source

| Command                        | GitHub REST activity                                                     | Git transfer                                   | Model work                  |
| ------------------------------ | ------------------------------------------------------------------------ | ---------------------------------------------- | --------------------------- |
| `scan --repo PATH`             | None                                                                     | Reads the selected local repository            | Selected review profile     |
| `portfolio repos.json`         | None                                                                     | Reads each local path relative to the manifest | One profile across members  |
| `github discover`              | Account lookup and paginated listing                                     | None                                           | None                        |
| `github scan OWNER/REPO`       | Account lookup and requested optional evidence                           | Temporary single-branch bare clone             | Same local pipeline as scan |
| `github scan --inventory FILE` | Account, identity verification per selected entry and requested evidence | Temporary clone per eligible repository        | Same local pipeline         |
| `github scan --org OWNER`      | Discovery followed by inventory scan using the same REST session         | Temporary clone per eligible repository        | Same local pipeline         |

A saved inventory avoids repeating organization discovery. It is a list of identities, without Git objects. Temporary clones are cleaned up on success and failure. `--limit` bounds the commits analyzed per repository. Git still fetches the selected branch history. Scans run serially. Excluded forks, archived projects and disabled entries are recorded separately.

The table describes default behavior. With `cache.clones: true`, remote scans update an account-scoped bare repository under the configured cache directory on every run. A lease covers both the fetch and subsequent analysis. The scan fails if it cannot refresh. Branch and tag updates are atomic, including rewritten refs and deleted tags. Git can transfer additional history reachable from tags.

## Reuse a local bare clone

From the workspace root after `pnpm build`, run the following with a trusted repository URL and the local model ID supplied in your settings.

```sh
git clone --bare --single-branch https://github.com/OWNER/REPO.git ../service.git
node apps/cli/dist/index.js --config settings.json --repo ../service.git --out reports/service scan --provider local --limit 25
```

The manual Git command uses your normal Git credential configuration. The CLI’s `.env` loader applies to its GitHub commands. To refresh the example clone, replace `main` with the tracked branch and run `git -C ../service.git fetch origin refs/heads/main:refs/heads/main`. For a normal checkout, point `--repo` at the worktree. The scan reads the current HEAD, excluding uncommitted files.

For multiple repositories, put the following in `repos.json`.

```json
{
  "repositories": [
    { "name": "team/service", "path": "../service.git" },
    { "name": "team/worker", "path": "../worker" }
  ]
}
```

Run `node apps/cli/dist/index.js --config settings.json --out reports portfolio repos.json --provider local --limit 25`. The generated index is `reports/portfolio/index.html`. Local repositories do not require GitHub credentials. Reports contain personal data and may contain sensitive change details. Restrict report access.

## Configure inference independently

The following `settings.json` keeps the default scan offline. Replace the model ID and select `--provider local` to opt into review. The same profile works with `github scan`. Use `--provider offline` for deterministic analysis only.

```json
{
  "provider": "offline",
  "providers": {
    "local": {
      "url": "http://127.0.0.1:1234/v1",
      "model": "YOUR_MODEL_ID",
      "temperature": 0,
      "timeoutMs": 120000,
      "maxDiffChars": 16000
    }
  },
  "github": {
    "retries": 2,
    "maxRetryAfterSeconds": 90,
    "timeoutMs": 60000,
    "apiIntervalMs": 100,
    "cloneIntervalMs": 1000,
    "cloneTimeoutMs": 0
  }
}
```

The built-in provider names `lmstudio` and `ollama` supply loopback URLs on ports 1234 and 11434 respectively. A named profile may override the URL. Single-repository scans also accept `--model` and `--url`. Set the model ID in the selected profile for portfolio and GitHub scans. Provider flags override process variables, which override file settings. Keep inference keys separate from GitHub credentials. The AI SDK adapter disallows redirects and accepts remote HTTPS only when explicitly allowed on a supporting command.

The [scanner](../apps/cli/src/scan-history.ts) loads the [Mastra patch reviewer](../packages/ai/src/mastra/agents/patch-reviewer.ts) only for an enabled model. It sends the commit subject, bounded patch and truncation indicator. A small patch can still contain secrets. Review the repository and server trust boundary before enabling inference. By default one review is initiated per eligible nonempty, non-merge patch. The model provider may perform its own HTTP retries. Line ranges and statistics use the full streamed diff. The model receives the bounded portion. A failed review fails that scan. The optional [result store](cache.md) can reuse completed measurements and validated model summaries on retry. Scans using inference require explicit `cache.reviews` permission to retain either.

[PR replay](../examples/replay/README.md) has a separate Mastra workflow and harness. It grants trial-local file tools to the implementation agent and runs scorers on its result. A history scan never starts that harness.

## Manage request pressure

GitHub documents [REST rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) separately from [Git read operations](https://docs.github.com/en/repositories/creating-and-managing-repositories/repository-limits#activity). A Git clone uses a Git transport. REST quota headers do not tell the client how many clones remain.

| Setting under `github` | Default | Behavior                                                                                                                                                      |
| ---------------------- | ------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `retries`              |       2 | Maximum additional throttled attempts per REST page or Git clone. Octokit also uses this count for eligible transient HTTP failures. Set zero for no retries. |
| `maxRetryAfterSeconds` |      90 | Maximum individual rate-limit wait. If the required wait is longer, the command suspends the affected transport.                                              |
| `timeoutMs`            |   60000 | REST request deadline in milliseconds. A new rate-limit attempt receives a fresh deadline.                                                                    |
| `apiIntervalMs`        |     100 | Minimum spacing for shared REST page starts and rate-limit retries with `cache.coordinate` enabled.                                                           |
| `cloneIntervalMs`      |    1000 | Minimum spacing between Git transfers, including repeated attempts and managed refreshes.                                                                     |
| `cloneTimeoutMs`       |       0 | Git process timeout in milliseconds. Zero leaves the transfer without a CLI deadline.                                                                         |

[REST reads](../apps/cli/src/github-rest.ts) share one Octokit session per connection. The reader checks the remaining budget on success and considers both `Retry-After` and `X-RateLimit-Reset` on throttling. Where neither gives a wait, it starts at 60 seconds and doubles on repeated throttling. It retries only the affected page and never follows a pagination URL to another host. Authentication and ordinary authorization failures surface directly.

[Git clones](../apps/cli/src/github-clone.ts) use the configured Git executable and a GitHub CLI credential helper. Explicit 429 or rate-limit diagnostics trigger a bounded delay starting at 60 seconds. Git may omit HTTP details. Other failures are reported without automatic retry. Temporary clones get a separate directory on each attempt. Managed retries fetch again into the same leased repository. Analysis starts only after acquisition succeeds. A failure inside analysis cannot trigger a new clone or repeat a completed review.

The CLI reports rate-limit waits and suspensions on standard error without printing credentials or raw response bodies. When a rate-limit budget is exhausted, further requests on that transport are suppressed for this command. Required exports and identity checks can fail a repository. Inaccessible secret metadata stays unknown. Review the coverage section and rerun affected targets after the reset. By default each command manages its own deadlines. For scheduled organization work, configure the same private `cache.directory` and `cache.quotaGroup` on one machine with `cache.coordinate` enabled. This shares pacing and server cooldowns for each host and transport. Other machines and independent clients still consume quota. Give concurrent jobs separate report directories.
