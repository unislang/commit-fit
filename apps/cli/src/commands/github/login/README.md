# GitHub login

## Purpose

Register `github login`, which authorizes GitHub CLI in the browser.

## Structure

[Registration](command.ts) → [session client](../session.ts) · [barrel](index.ts)

## Expectations

Start authorization only when the action runs. Print nothing. GitHub CLI owns the prompts and the credential store.

## Example

`github login` builds one client for the invocation and calls its `login` once without arguments.

**Check from root** · `pnpm exec vitest run apps/cli/src/commands/github/login`
