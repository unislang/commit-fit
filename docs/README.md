# Engineering guides

## Purpose

Find the operational boundaries, architecture review and extension guidance for Commit Fit.

## Structure

- [Distribution](distribution.md) explains the installable package, local checks and release process.
- [Quality gates](quality-gates.md) covers architecture checks, complexity limits, performance budgets and mutation testing.
- [Change outcomes](change-outcomes.md) defines comparison bands, failure-inclusive agent costs and the evidence needed to interpret rework.
- [Review priorities](review-priorities.md) explains how to interpret and retest history findings.
- [Engineering review](engineering-review.md) records the findings and quality gates.
- [Incremental scans](cache.md) describes local state, shared scheduling, retention and report recovery.
- [GitHub and local review](github-and-local-review.md) explains transport limits, reusable clones and inference.
- [Repository health](repository-health.md) describes evidence, diagnostics and extension points.

## Expectations

Update these guides when configuration, credentials, measurement semantics or failure behavior changes. Include the corresponding regression test in the owning domain.

## Example

For an organization scan, read the transport guide first, then follow the health guide to interpret missing evidence.
