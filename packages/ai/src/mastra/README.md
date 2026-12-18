# Mastra review integration

## Purpose

Host the repository review agent used during history scanning.

## Structure

- [agents/](agents/README.md) Generate structured change summaries and evidence-based findings for one patch.

## Expectations

Keep the scan reviewer limited to diff analysis. PR implementation, file editing and scoring belong to the separate replay runtime.

## Example

Follow the `reviewer` export through `agents/patch-reviewer.ts` to the AI SDK model factory.
