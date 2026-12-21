# Repository health and extension plan

## Phase 1 · Repository evidence and checks

The unit of analysis is a single repository at a Git revision. A scan collects Git history, HEAD project metadata and configured workflow paths. Optional GitHub metadata has its own capture time. It can change independently of HEAD. Every repository produces its own dashboard and version 1 `manifest.json`, even when it is part of a portfolio.

| Responsibility                                  | Entry point                                                                                                                                                                                               |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Validate configuration, facts and report shapes | [Settings](../packages/domain/src/settings.ts), [health](../packages/domain/src/health.ts) and [report](../packages/domain/src/report.ts)                                                                 |
| Collect optional GitHub snapshots               | [Session](../apps/cli/src/github.ts), [scoped environment](../apps/cli/src/github-environment.ts), [Octokit transport](../apps/cli/src/github-rest.ts) and [metadata](../apps/cli/src/github-metadata.ts) |
| Interpret evidence                              | [SPDX](../packages/analysis/src/sbom.ts) and [automation](../packages/analysis/src/automation.ts)                                                                                                         |
| Register measurements and evaluate rules        | [Diagnostics](../packages/analysis/src/health.ts)                                                                                                                                                         |
| Attach snapshots and write a manifest           | [Repository health](../apps/cli/src/repository-health.ts)                                                                                                                                                 |
| Present the result                              | [Health page](../packages/dashboard/src/browser/health.ts) and [portfolio](../packages/dashboard/src/browser/portfolio.ts)                                                                                |

A health check is a named question, a numeric condition and an action for a reviewer. The scanner runs `json-rules-engine` in Node. JSON configuration accepts a constrained numeric subset. There is no script evaluation, JSONPath input or dynamic loading from the repository. Git patch findings still use the existing analysis code, and `--fail-on` applies to commit alerts.

Health reviews are advisory by default. Set `health.failOn` or pass `--fail-on-health high` to exit with status 2 for a high-priority review. Choose `medium` to include both severities. Unknown measurements stay visible and do not trigger this gate. Execution failures take precedence with exit status 1.

### Configure a policy

Run `node apps/cli/dist/index.js config` to inspect the shipped rules. A supplied `health.rules` array replaces that list. An empty list turns off the checks. To run a focused policy, save this example in a trusted JSON file and use `--config path/to/policy.json scan --repo path/to/repository`.

```json
{
  "health": {
    "rules": [
      {
        "id": "review-complexity",
        "title": "Review growing functions in active repositories",
        "severity": "medium",
        "action": "Open the linked function change and check whether the new branches have tests.",
        "conditions": {
          "all": [
            {
              "fact": "commits",
              "operator": "greaterThanInclusive",
              "value": 10
            },
            { "fact": "complexity-rise", "operator": "greaterThan", "value": 4 }
          ]
        }
      }
    ]
  }
}
```

Use one nonempty `all` or `any` array per rule. Comparisons are `equal`, `notEqual`, `lessThan`, `lessThanInclusive`, `greaterThan` and `greaterThanInclusive`. Severity is `medium` or `high`. If any required measurement is missing, the check is unknown, including for an `any` rule. A misspelled or unregistered fact fails evaluation. Rules cannot change Git history or rotate credentials.

| Fact                                  | Observation                                                                                                        |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `commits`, `flagged`, `high-priority` | Scanned commits, commits with any finding and commits with a high-severity finding                                 |
| `days-since-change`                   | Elapsed whole days at scan time, unknown when no usable timestamp exists                                           |
| `complexity-rise`                     | Largest positive cyclomatic delta among measured functions, with a source path, function and commit when available |
| `manifest-gaps`                       | Manifest paths with unavailable dependency details                                                                 |
| `license-gaps`                        | Package entries without a usable concluded or declared license                                                     |
| `multiple-versions`                   | Package identities with at least two distinct known versions                                                       |
| `older-dependabot-keys`               | Shared names where the repository Dependabot timestamp predates the Actions timestamp                              |

Review the rule and scan scope before comparing repositories. Missing SBOM or secret permissions leave dependent checks unknown. A matching key name is only a lead. Inspect the relevant configuration and recent runs to determine whether the two credentials have the same purpose. No credential values are retrieved by the metadata comparison.

### Add a measurement

Register a trusted TypeScript implementation in the application that calls `evaluateHealth`. The third argument accepts additional diagnostics. `runScan` also accepts them through `ScanInputs.diagnostics`. A diagnostic can return a promise. Give each measurement a unique identifier and a colocated test for missing data. Results are validated and cached once per evaluation.

```ts
import { evaluateHealth, type Diagnostic } from '@commit-fit/analysis'
import type { Report, Settings } from '@commit-fit/domain'

const workflowCount: Diagnostic = {
  id: 'workflow-count',
  measure: (report) => ({ value: report.automation?.workflows.length ?? null }),
}

export function evaluateTeamPolicy(report: Report, settings: Settings) {
  return evaluateHealth(report, settings.health, [workflowCount])
}
```

A configured rule can now reference `workflow-count` in this application. A measurement may return `examples` with a human-readable `label` and optional full scanned `commit` ID. Keep examples small and free of credential values. The stock CLI uses its compiled registry. Installing arbitrary remote code through JSON is outside the extension contract.

## Phase 2 · Portfolio coverage

The [discovery schema](../packages/domain/src/discovery.ts) defines `github-inventory.json` version 1. Inventory records the host, account, capture time, requested organizations and listing gaps. Each visible repository carries stable owner and repository node IDs, its name, default branch and status flags. Review an inventory before passing it to `github scan --inventory`. The scanner verifies the active host and account and rechecks selected entries. A listing cannot reveal resources completely hidden from the credential.

The [portfolio runner](../apps/cli/src/portfolio-runner.ts) processes inventory entries, explicit GitHub names or a local manifest. Version 2 of `portfolio.json` lists successful repositories, failed attempts, skipped entries and missing organizations. Each attempt writes to its own directory. The summary excludes stale reports from totals. Review coverage by owner before filtering current reports by health. A stale link points at an older report and may include earlier permissions or metadata. Protect all output files. The summary omits secret names and rotation dates.

The [health snapshot](../apps/cli/src/health-snapshot.ts) advances only after the repository report is written. It records identity, policy fingerprint, revision, capture time, report key when available and check summaries in `health-state`. Local scans use the repository path. Portfolios include the target identity and, for GitHub, the host and account. Discovery supplies node IDs and a branch where explicit targets use the supplied name. Keep using the same selection method for comparisons.

The dashboard compares statuses with the immediately preceding successful scan when the policy fingerprints match. Inputs include analysis settings, health rules, automation globs, model options, commit limit, discovery branch, optional metadata flags and registered diagnostic IDs. A different policy starts a new baseline. Keep diagnostic IDs versioned when their meaning changes. The comparison tracks status transitions, including changes in coverage. It cannot attribute a transition to a specific commit. A moving commit limit may drop old findings. Review the scan dates, revisions and available evidence before interpreting a change.

## Phase 3 · Organization evidence and trends

The [time explorer](../packages/dashboard/src/browser/trends.ts) already covers measured changes within a repository. The next phase would aggregate compatible evidence across scans and repositories, model inherited secret scopes and add workflow and Dependabot execution outcomes to validate date signals. Incremental scans, retention management and hosted authorization remain future work. The current offline dashboard relies on filesystem permissions.
