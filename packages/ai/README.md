# AI provider adapters

## Purpose

Connect the patch reviewer and replay harness to AI SDK chat models.

## Structure

- [Package manifest](package.json) defines dependencies and build targets.
- [src/](src/README.md) Resolve the chat transport independently of the agent that consumes it.

## Expectations

Use a named provider profile or inject a `ModelFactory`. Local HTTP is permitted on loopback. Remote HTTPS requires explicit permission. Keep credentials in the configured environment variable.

## Example

From the root run `node apps/cli/dist/index.js scan -r ../service --provider ollama --model YOUR_MODEL --limit 5` with the selected model running.
