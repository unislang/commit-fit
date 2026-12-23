# Connect and compare repositories

[All guides](README.md) · [GitHub access and portfolios](#github-access-and-portfolios)

## GitHub access and portfolios

GitHub commands require [GitHub CLI](https://cli.github.com/) and Git. Choose a browser login or a local token. For browser OAuth, run `node apps/cli/dist/index.js github login`. Complete authorization with GitHub, including organization SSO if required. The [GitHub CLI login documentation](https://cli.github.com/manual/gh_auth_login) describes its credential store and possible plain-text fallback. Use `gh auth status` to check storage and `gh auth switch` to change accounts.

For a local token, copy [.env.example](../.env.example) to `.env` in the working directory and fill in `GITHUB_TOKEN` privately. No separate login is required. Keep the file out of version control. The CLI reads only token variables from this file for GitHub commands. It does not load the file into the parent process or scan target. An existing shell token takes priority. Within each source [GitHub CLI variable precedence](https://cli.github.com/manual/gh_help_environment) applies, with `GH_TOKEN` before `GITHUB_TOKEN` and separate enterprise server names.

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
- REST calls share one session per command. Git transfers run sequentially with a separate cooldown. Processes using the same cache directory and quota group can share Git and REST deadlines. See [configuration and retry behavior](github-and-local-review.md).
- Choose one scan source. Use `--inventory` to reuse discovery, `--org` to discover and scan together, or explicit repository arguments. Without these, the scan uses configured `repositories`. Discovered forks and archived repositories require `--include-forks` and `--include-archived` respectively or equivalent configuration. Disabled entries are skipped. The CLI rechecks repository metadata before scanning inventory targets. Refresh discovery if identity, visibility, status or branch changed.
- Each run uses one host and account. By default the CLI clones the default branch into a temporary bare repository and removes it afterward. With `cache.clones`, each run refreshes the selected branch and tags in a private bare repository. A limit bounds analysis while Git still downloads history. Scans do not push or edit remote history.
- `--sbom` requests the [GitHub SPDX export](https://docs.github.com/en/rest/dependency-graph/sboms) with read access to contents. Octokit uses retry and throttling plugins. `github.retries` defaults to 2, `maxRetryAfterSeconds` to 90 and `timeoutMs` to 60000. The requested export must succeed. `--no-sbom` skips it. The saved `sbom.spdx.json` describes the supplied snapshot, which may differ from the scanned HEAD. The dashboard groups package versions, shows incoming and outgoing dependency counts and flags missing license declarations. These are inventory checks, not an advisory scan.
- `--compare-secrets` opts into reading repository-level name and timestamp metadata via the [Actions](https://docs.github.com/en/rest/actions/secrets#list-repository-secrets) and [Dependabot](https://docs.github.com/en/rest/dependabot/secrets#list-repository-secrets) listing endpoints. Fine-grained access requires **Secrets** and **Dependabot secrets** read permissions. Missing access yields **Unknown**. Values are never requested. An older matching Dependabot name warrants a rotation check when the credentials serve the same purpose. Dates alone cannot establish a failure. `--no-compare-secrets` disables the requests. Workflow and Dependabot files are identified at HEAD by `github.workflowFiles` and `github.dependabotFiles` globs. File presence cannot confirm a successful workflow run.

For independent local repositories, run `node apps/cli/dist/index.js portfolio repos.json` with paths relative to the manifest file.

```json
{
  "repositories": [
    { "name": "team-one/service", "path": "../service-one" },
    { "name": "team-two/service", "path": "../service-two" }
  ]
}
```

Open `.commit-fit/portfolio/index.html` or the equivalent under `--out`. The [portfolio preview](../examples/dashboard-portfolio.png) shows owner, search, sort and health filters. Select **Changed checks** for status transitions. A failed repository or organization listing produces a partial report and exit code 1. The coverage section identifies missing, stale and skipped targets and links the previous successful report when available. Only current results contribute to totals. Shared commits count once per repository. Each attempt has a separate directory under `portfolio/repositories`. Use `portfolio.json` to map keys to repositories. Older reports remain on disk until removed.

**Privacy**. Keep separate output directories for different audiences. The offline reports contain project details, personal data and, when enabled, secret names and dates. Anyone with file access can read them. OAuth protects the GitHub operation. Role selection only changes navigation. Protect the exported files separately.
