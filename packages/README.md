# Workspace libraries

## Purpose

Find the domain contracts and focused implementations shared by the CLI, replay runtime and browser.

## Structure

- [ai/](ai/README.md) Connect the patch reviewer and replay harness to AI SDK chat models.
- [analysis/](analysis/README.md) Turn Git records and optional review evidence into classified changes, historical inventory, contributor signals and health checks.
- [composition/](composition/README.md) Describe validated sequences of native steps and earlier workflows.
- [dashboard/](dashboard/README.md) Build a self-contained repository or portfolio report that can open from a local file.
- [domain/](domain/README.md) Define the data exchanged by analysis, replay, CLI reports and browser views.
- [git/](git/README.md) Expose local Git history reads and controlled title-only rewriting to application code.
- [replay/](replay/README.md) Compare baseline and candidate instruction sets on the same historical task using controlled agent trials.
- [reporting/](reporting/README.md) Produce shared insight rows, grouped signals and time series for HTML and machine-readable reports.

## Expectations

Use package entry points for cross-domain imports. Keep Git, remote transport, model and browser effects outside the domain contracts. Change the contract and its consumers together.

## Example

To add a health measurement, define its observation in `analysis`, validate the policy in `domain`, and test the displayed evidence in `dashboard`.
