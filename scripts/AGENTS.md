# Tools and checks

Follow the [workspace test contract](../AGENTS.md#source-and-testing-contract).
Require 95% coverage per file for lines, statements, branches and functions, including JavaScript modules. Document every named function with its behavior, parameters, results and applicable failures.

Use synthetic source and temporary in-memory fixtures for unit checks. Keep workspace inventory, package installation and performance budgets in dedicated integration runs. A missing test, hidden dependency cycle or reduced threshold is a failing check.
