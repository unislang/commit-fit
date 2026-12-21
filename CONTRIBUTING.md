# Contributing to Commit Fit

Read the [license](LICENSE) before sharing code. It permits private personal modifications and restricts redistribution. Obtain permission from Robert Lindley before submitting modified source. You can report bugs and propose changes without sharing code.

## Report a problem

Use [support](SUPPORT.md) for a reproducible example. Follow the [security policy](SECURITY.md) for sensitive findings.

## Develop locally

1. Install Node.js 22.13+ and the pnpm version in `package.json`.
2. Run `pnpm install --frozen-lockfile` and `pnpm build`. Installation activates the versioned Git hooks.
3. Follow the [test and documentation contract](AGENTS.md). Add a focused case showing the expected behavior.
4. Stage the intended changes. Pre-commit formats staged files with Prettier and runs ESLint with zero warnings. Inspect `git diff --cached`.
5. Run [the quality gates](docs/quality-gates.md). Describe the change, its risks and the checks you ran. Include a short Mermaid diagram for changes to workflows.

Follow the [code of conduct](CODE_OF_CONDUCT.md).
