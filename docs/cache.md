# Incremental scans and private local storage

The CLI runs without a persistent cache when `cache` is absent. You can enable individual features for repeat scans. Keep this state on a private local drive, separate from reports, repositories and shared build artifacts. It can contain author details, findings, generated text and complete Git history.

## Try a repeat scan

The [example configuration](../examples/incremental.config.json) enables all four features and selects the offline reviewer. Replace its directory with a private absolute path for scheduled jobs. Relative paths resolve from the process working directory. Run the command twice against the same complete repository.

```sh
node apps/cli/dist/index.js --config examples/incremental.config.json --repo ../service --out reports/service scan --limit 100
```

Compare the `reuse` object in `knowledge.json` or `insights.json`. For a complete, unchanged 100-commit sample, the second run should report `{"commits":100,"reviews":0,"analyzed":0,"requests":0}`. The CLI also prints a summary to standard error.

| Counter    | Meaning                                                                               |
| ---------- | ------------------------------------------------------------------------------------- |
| `commits`  | Completed commit measurements restored before diff processing                         |
| `analyzed` | Commits measured on this run, including merges and commits without model input        |
| `reviews`  | Stored reviews reused during new measurements. Whole-commit hits bypass this counter. |
| `requests` | New logical patch reviews. Provider HTTP retries are outside this count.              |

## Choose what to persist

The minimum configuration is `{"cache":{"directory":"../private-state"}}`. The defaults below apply when that object is present. Set `analysis` and `reviews` to false for quota coordination alone.

| Field under `cache` | Default         | Purpose                                                                                         |
| ------------------- | --------------- | ----------------------------------------------------------------------------------------------- |
| `directory`         | Required        | Base directory for versioned local state                                                        |
| `analysis`          | `true`          | Resume from completed commit measurements after interruption or on subsequent scans             |
| `reviews`           | `false`         | Permit retention and reuse of validated model reviews, including reviews in commit measurements |
| `clones`            | `false`         | Retain private bare Git repositories between GitHub scans                                       |
| `coordinate`        | `true`          | Share Git and REST start deadlines across processes on this computer                            |
| `quotaGroup`        | `shared`        | Group jobs that use a common quota on the same GitHub host                                      |
| `revision`          | `1` as a string | Change this string to invalidate both result types when external inputs change                  |
| `ttlHours`          | 168             | Result lifetime in whole hours, from 1 to 87,600                                                |
| `lockTimeoutMs`     | 5000            | Maximum SQLite lock wait in milliseconds, from 1 to 60,000                                      |

### Measurements and reviews

Each run enumerates the current reachable history first. Only completed measurements with the same repository identity, commit ID, first-parent inclusion, Git settings, analysis policy and review profile qualify. The scanner checks the sample boundary when a moving limit changes the oldest selected commit. Shallow clones skip commit checkpoints. Tags, current project inventory, automation, activity, contributor signals, linked changes and health are reconstructed for the current report. A force-push can remove changes from the report even while their cached entries remain on disk.

On checkpoint hits the scanner asks Git to resolve author names and emails against the current mailmap in batches of up to 256 revisions. This refreshes contributor identity and linked follow-ups in working trees and bare clones without re-reviewing unchanged patches. A `.mailmap` edit alone needs no cache revision change.

For a [configured model](github-and-local-review.md), `reviews: true` is required to store either the review or a measurement containing it. A changed analysis policy can reuse the review independently when the repository, reviewer version, model settings, subject and bounded patch still match. Invalid entries are treated as misses. Failed generations are never stored. Separate concurrent scans can start the same review before either has saved it. PR replay measurements always run independently of this cache.

Bump `revision` after changing model weights under the same ID, server-side instructions, Git attributes or other inputs the CLI cannot see. A new revision also starts a fresh health comparison when caching is enabled. Keep independent security contexts in separate private directories. Review keys use the credential variable name, never the resolved credential. The cache does not deliberately record raw prompts. Generated summaries and findings can still reveal source content.

### Remote refresh and scheduling

A managed clone is scoped to the GitHub host, account, repository identity and branch selection. An invocation leases the bare repository for refresh and analysis. Each remote scan still authenticates and performs a [Git fetch with atomic ref updates](https://git-scm.com/docs/git-fetch) for the selected branch and all tags. Tags can bring in extra history. A failed refresh fails that target. Use a separately maintained local clone for disconnected operation. A competing job can time out waiting for the lease. Schedule overlapping scans of one repository serially.

Processes sharing a local cache directory, host and quota group reserve starts under short [SQLite transactions](https://sqlite.org/lang_transaction.html). Git and REST use separate clocks. `github.apiIntervalMs` sets REST spacing for shared scheduling and `github.cloneIntervalMs` controls Git starts. Cooldowns propagate even when the original command exhausts its retry allowance. In-flight reads, other clients and jobs on different hosts remain outside this coordination. See the [transport guide](github-and-local-review.md) for retry and timeout behavior.

## Retention and recovery

- The CLI uses [Node SQLite](https://nodejs.org/api/sqlite.html) in `<directory>/v1`. Use a trusted location with local locking and restrict filesystem access. The store does not encrypt data.
- `results.sqlite` holds measurements and reviews. Expired rows are pruned when reopening the result store. Expiry and invalidation do not guarantee secure erasure or shrink the database file.
- `limits.sqlite` stores admission deadlines. The `clone-*.git` directories and matching SQLite lease files persist independently of result expiry. Unreachable objects can remain after a history rewrite. After a sensitive-data removal, retire affected clones, caches and exports under your retention policy.
- To start with empty storage, stop all jobs using that directory and select a new directory. Retire the old private state once no process is using it. Turning off a feature leaves previous data on disk.
- Give simultaneous jobs distinct `--out` directories. The CLI stages repository and portfolio files together within each output directory and installs the HTML last. It rolls back installed files on an ordinary replacement failure. A process or machine crash can still interrupt publication. If rollback fails, preserve the reported `.commit-fit-stage-*` directory and its `previous-*` backups. Regenerate into a fresh output directory before sharing the report. Health baselines advance only after successful report installation.
