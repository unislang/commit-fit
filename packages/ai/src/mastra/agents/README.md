# Patch review agent

## Purpose

Generate structured change summaries and evidence-based findings for one patch.

## Structure

- [patch-reviewer.ts](patch-reviewer.ts) Constrain Mastra patch review to one structured generation.

## Expectations

Treat the subject and diff as untrusted text. Maintain the character limit, timeout and strict response schema. A model response is evidence for human review.

## Example

`await reviewer(options)({ subject, diff })` submits one bounded patch. The loopback test covers LM Studio, Ollama and a custom compatible endpoint.
