# Interpret role metrics

[All guides](README.md) · [Contributor comparisons](contributors.md) · [Role reports and evidence](#role-reports-and-evidence)

## Role reports and evidence

Choose **View as** for Engineering manager, Project manager, Service owner, Security auditor, Developer or AI engineer. Each starts with a different grouping in the [canvas activity map](../examples/dashboard-map.png). Choose a row for the whole group or a cell for one author month. Pin a selection to compare totals, then use **Break down** to see files or authors and **Open commits** to inspect the changes. File, folder, project and language groups count additions and deletions only in the matching files. A drill-down keeps that file selection. Flags and corrective labels describe the whole commit. Other groups such as tags can overlap and include all matching commit lines. Color intensity is relative to the visible page. The map has native controls with visible counts, arrow-key navigation, Home, End and Enter. Data stays available with forced colors or without a canvas context.

See the expanded [contributor history](../examples/dashboard-contributor.png) and [mobile view](../examples/dashboard-contributor-mobile.png). Use **Filter by author** to see the timeline or follow a linked change to inspect its context.

Use **Reports** to switch views, then choose a group to open the supporting commits. **Period** counts back from the scan timestamp. **After Git tag** excludes the tagged commit and its scanned ancestors. Filters intersect. **Print / PDF** uses the currently displayed rows. Expand more rows before printing if needed. The unfiltered `insights.json` includes panel values, commit IDs, thresholds, graph neighbors and matched replay metrics.

| View           | Questions to investigate                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------- |
| Engineering    | Where are review warnings, frequent changes, limited shared ownership and growing complexity concentrated? |
| Delivery       | Which features attract corrective work? What changed since the last tag or linked release?                 |
| Service health | Which repeatedly changed areas have high observed complexity? Which incidents or deployments overlap?      |
| Security       | Which control surfaces changed? Which warnings and external records need review?                           |
| Development    | Which files change together? Which functions grew more complex? Who has context for a review?              |
| AI engineering | Which paired tasks passed their oracle, and what changed in calls, tokens, time and complexity?            |

**Project** and **Language** must match the same file. Line totals, file history, measured complexity and findings with paths use the matching files. Commit summaries, tags, unlocated findings and linked events retain whole-commit context. Package manager is a commit filter.

Role analysis excludes merges and unavailable shallow diffs. Imported evidence and revision markers can include merges. Missing external evidence means unknown. Import local JSON with full scanned object IDs and offset-aware timestamps. Supported kinds are `incident`, `deployment`, `release`, `security`, `review`, `signature`, `task`, `agent` and `quality`. See [quality measurements and review signals](change-outcomes.md#review-signals) for an optional before-and-after record. Replace the placeholder in this example.

```json
[
  {
    "commit": "<full commit ID>",
    "source": "CI",
    "kind": "deployment",
    "label": "Checkout canary",
    "status": "Passed",
    "date": "2026-03-12T13:00:00Z"
  }
]
```

```sh
node apps/cli/dist/index.js scan -r ../store --evidence events.json --replay-report run-a/replay.json run-b/replay.json
```

Both imports are optional. Each replay task must overlap the scan. The importer rejects accepted trials with explicitly incomplete work, unchanged files, a failed check or an imperfect exact-reference match. It preserves available check, prompt and guidance hashes and strips edit payloads. Treat all supplied evidence and summaries as sensitive and verify their provenance. The report reconstructs savings from adjacent baseline and candidate trials. Contradictory summary claims appear in **Review signals**. Complexity savings require both attempts to pass with identical nonempty measured path sets. A single pair cannot establish a lasting improvement.

Add views using the [reporting schema](../packages/domain/src/reporting.schema.ts) and [available panels](../packages/reporting/src/views.ts). This example adds one role and overrides the review thresholds.

```json
{
  "reporting": {
    "frequentChanges": 8,
    "functionComplexity": 12,
    "entropyFiles": 6,
    "entropyShare": 0.85,
    "cochangeMinimum": 3,
    "cochangeMaxFiles": 40,
    "cochangePairBudget": 500000,
    "couplingNeighbors": 5,
    "views": [
      {
        "name": "Release readiness",
        "description": "Inspect release evidence and sensitive changes.",
        "panels": ["releases", "controls", "priority", "evidence"]
      }
    ]
  }
}
```

**Hotspot matrix** compares touch frequency and peak observed post-change complexity of functions whose scores changed. The matrix excludes paths without such observations. **Dispersed changes** uses Shannon entropy of positive per-file churn, divided by the maximum for that number of files. A high score means lines are spread evenly. A one-time migration can produce high entropy without frequent future edits.

**Change coupling** builds an undirected graph. Edges count commits that touched both paths. Hubs require at least four neighbors by default, each seen together at least twice. The graph shows the five strongest edges per hub. Check for [Shotgun Surgery](https://refactoring.guru/smells/shotgun-surgery) when a single responsibility repeatedly requires updates across paths. Inspect the commits before applying [Move Function](https://refactoring.com/catalog/moveFunction.html). Tests, generated code and release work can also explain the pattern.
