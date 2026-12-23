# Configure a scan

[All guides](README.md) · [Configuration](#configuration) · [Local AI](#local-ai) · [PR replay](#pr-replay)

## Configuration

Run `node apps/cli/dist/index.js config` for a JSON starter with defaults, or use [the example configuration](../examples/commit-fit.config.json). Supply a trusted file explicitly with `--config` or `COMMIT_FIT_CONFIG`. The CLI does not automatically execute or load repository configuration. Unknown properties fail validation. The config command displays file settings and defaults without resolving credential values.

```sh
node apps/cli/dist/index.js --config examples/commit-fit.config.json config
node apps/cli/dist/index.js --config examples/commit-fit.config.json scan -r ../store
node apps/cli/dist/index.js --config examples/commit-fit.config.json scan -r ../store --provider lab --model my-local-model
```

CLI flags override environment variables, then file settings, then defaults. Supported overrides include `COMMIT_FIT_PROVIDER`, `COMMIT_FIT_MODEL`, `COMMIT_FIT_URL`, `COMMIT_FIT_KEY_ENV` and `COMMIT_FIT_OUT`. Use `COMMIT_FIT_NODE` for the PowerShell launcher's Node executable. Set `out`, `limit` and `failOn` in JSON for scan defaults. Use the same configuration for query and rewrite. Remove a configured limit before a full scan for rewriting.

- `providers` maps profile names to `url`, `model`, `keyEnv`, `timeoutMs`, `maxDiffChars` and `temperature`. Use `keyEnv` or `--key-env` for the **name** of an environment variable. Never store the credential in JSON. The CLI accepts OpenAI-compatible chat endpoints. For other protocols, the TypeScript package exposes `reviewer(options, modelFactory)` for an AI SDK model factory. JSON cannot load executable plugins.
- `analysis.code`, `tests`, `docs` and `tooling` replace their default path glob arrays. Empty arrays disable matches. Use Git paths with forward slashes. Matching is case-insensitive and includes dotfiles. Ordered `components` rules assign a feature, scope and optional custom area. An explicit conventional scope wins for the title. Set `folderDepth` and `featureRoots` for other layouts.
- `analysis.largePatch`, `testGap`, `dynamicExecution`, `disabledChecks` and `pairing` control review signals. `ranges.files` and `ranges.lines` are ascending inclusive upper bounds stored with each report.
- `git.executable`, `git.context` and `git.maxBuffer` select the command, patch context lines and output byte limit. Only use configuration files you trust because they can select an executable.

## Local AI

Start LM Studio's local API server or Ollama and choose an installed chat model that can reliably return JSON. Replace the model IDs in these examples with the IDs on your server.

```sh
node apps/cli/dist/index.js scan -r ../store --provider lmstudio --model my-loaded-model --limit 10
node apps/cli/dist/index.js scan -r ../store --provider ollama --model qwen2.5-coder:7b --limit 10
```

Commander handles CLI options. A Mastra agent uses an AI SDK OpenAI-compatible chat model at `http://127.0.0.1:1234/v1` for LM Studio or `http://127.0.0.1:11434/v1` for Ollama. Override the base with `--url`. Only loopback HTTP(S) is allowed by default. Sending subjects and source patches to remote HTTPS requires explicit `--allow-remote` on each scan. `COMMIT_FIT_KEY` is a fallback for local endpoints only. Redirects are disabled. Check your local server's own logging and forwarding configuration before processing private code.

Default `offline` mode uses Git, patch statistics, changed symbols and rules only. AI mode additionally sends each nonempty non-merge subject and, by default, the first 16,000 UTF-16 units of its patch to the configured server. The report records `partial` for truncated reviews. The scan reviewer has no tools. Responses are validated with Zod. A timeout, invalid JSON or invalid schema stops the scan before publishing the report. Retry with a smaller sample or a different model. Review generated text before applying it.

## PR replay

[Configure a paired replay](../examples/replay/README.md) with a trusted [task manifest](../examples/replay/experiment.json). A Mastra workflow uses AgentController and a tool-capable Agent to implement the original task in two isolated file maps, then runs Mastra acceptance and reference scorers. Compare paired token counts, model and tool calls, implementation time and complexity. `pnpm test:replay` uses a scripted provider and the cached Docker image `node:24` to test the entire command. The agent edits only selected UTF-8 files. No branch is modified.
