# Patch review agent

## Purpose

Generate structured change summaries and evidence-based findings for one patch.

## Structure

[patch-reviewer.ts](patch-reviewer.ts) binds the prompt, model and structured response. [Tests](patch-reviewer.test.ts) use local endpoints.

## Expectations

Treat diff and subject as untrusted input. Preserve timeout, truncation and schema checks. Keep repository writes and tool execution out of review.

## Example

Change the prompt, then exercise a bounded diff, invalid JSON and a valid response. Check that incomplete evidence stays visible.

**Check from root** · `pnpm exec vitest run packages/ai/src/mastra/agents/patch-reviewer.test.ts`
