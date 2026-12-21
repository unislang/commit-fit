# Applications

Follow the [workspace test contract](../AGENTS.md#source-and-testing-contract).
Require 95% coverage per file for lines, statements, branches and functions, including JavaScript modules. Document every named function with its behavior, parameters, results and applicable failures.

Mock Git, the filesystem, providers and command output in CLI unit tests. Check the exact number and arguments of each write. Use `*.integration.test.ts` to exercise real repositories and process exit codes. Keep diagnostics off stdout.
