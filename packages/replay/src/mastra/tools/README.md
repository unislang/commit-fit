# Trial file tools

## Purpose

Expose a scoped read and write interface for the active replay session.

## Structure

- [trial-files.ts](trial-files.ts) Limit agent file access to the in-memory trial snapshot.

## Expectations

Use only the supplied in-memory snapshots. Reject changes outside the editable list and never expose the host filesystem or unrestricted shell.

## Example

`trialFiles(files, ["src/parser.ts"])` allows changes to `src/parser.ts` while keeping other supplied context read-only.
