# Local scan state

## Purpose

Keep repeatable measurements, model results, Git objects and request deadlines separate from published reports. The CLI opens local storage only for configured features.

## Structure

- [database.ts](database.ts) owns directory creation, SQLite lifetimes and transactions.
- [clone.ts](clone.ts) leases an account-scoped bare repository for a verified refresh and scan.
- [quota.ts](quota.ts) coordinates independent REST and Git deadlines across processes.
- [results.ts](results.ts) stores pre-aggregation commit records and validated review responses with independent keys.

## Expectations

Use a private local directory outside the report tree. SQLite must support local file locking. Only trusted operators should be able to modify the cache. Never store authentication tokens or raw prompts. Rebuild history-wide findings from the current reachable commits. Refresh the remote before using a managed bare clone. Version the model and analysis keys when their semantics change.

## Example

`{"cache":{"directory":"../private-state","reviews":true}}` enables incremental analysis and review reuse without retaining Git repositories. See the [operations guide](../../../../docs/cache.md) for scope, retention and recovery.
