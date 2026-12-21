# Repository grade

[Dashboard](dashboard.md) · [Evidence import](evidence.md) · [Configuration](configuration.md) · [Demo](../examples/demo.html)

On **Overview** or **Health**, open **Grade details**. The letter describes recent repository changes. Contributor comparisons stay separate. The grade ignores dashboard filters. Selecting **concerns**, **measured** or **unmeasured** resets those filters and opens exactly the corresponding revisions.

In the synthetic demo, **D → C** means review is still recommended. Three of 11 reviewed changes had defect signals. Two of 14 verified changes had CI declines. The weakest rated area sets the overall grade.

## Read the letter

| Grade   | Share of measured changes with a concern | Interpretation                    |
| ------- | ---------------------------------------- | --------------------------------- |
| A       | 0–5%                                     | Strong                            |
| B       | Above 5% through 15%                     | Good                              |
| C       | Above 15% through 30%                    | Review recommended                |
| D       | Above 30%                                | Priority review                   |
| F       | Explicit confirmed critical event        | Immediate investigation           |
| Unrated | Insufficient evidence                    | Inspect gaps or collect more data |

These are configurable starting thresholds. Validate them against known regressions and false alarms before basing decisions on them. The grade does not affect CLI exit codes. A full-scan A still warrants checking any individual alerts.

## What counts

Each area counts a revision once. An adverse observation wins over a conflicting clear result. Rates divide concerns by measured revisions. Missing measurements remain unknown.

| Area              | Eligible evidence                                                       | Concern                                                    |
| ----------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------- |
| Change safety     | Complete production DIFF reviews, linked reviews or incidents           | DIFF defect signal, confirmed defect or confirmed incident |
| Verification      | Accepted quality comparisons on production changes                      | Coverage, mutation score or verified behavior count fell   |
| Maintainability   | Production changes with file complexity measurements                    | A function grew to or above `reporting.functionComplexity` |
| Security controls | Changes matching `reporting.riskTags` or with a linked security outcome | Confirmed security issue                                   |
| Documentation     | Changes matching `documentationTags`                                    | No added lines in documentation files                      |

Production means a nonbinary file assigned the source role. Test-file edits alone cannot establish verification. An empty function delta list on a measured file counts as stable. A complete review can still miss defects.

**Evidence floor** · Each area requires five measured changes and measurements for at least half of its eligible changes by default. The first three areas are required. Security and documentation can lower the overall grade when rated. Limited or shallow history suppresses the overall letter. An explicitly confirmed critical event overrides all sample limits and produces F.

**Confidence** · Low means incomplete history or insufficient core evidence. High requires sufficient, complete measurements in all five areas. Other rated cases have moderate confidence. These labels describe evidence completeness.

**Time** · Two adjacent 90-day windows end at the report timestamp. Use committer time with author time as a fallback. The earlier boundary is exclusive. Omit roots, baseline inventory, merges, missing diffs, future and invalid timestamps. Ordinary events must fall between the change and the end of its window. A critical incident or security event counts when reported, even if its linked change is older or a merge. Only compare letters when both windows have sufficient core evidence and the same rated areas.

## Configure and verify

```json
{
  "reporting": {
    "grading": {
      "version": 1,
      "windowDays": 90,
      "minimumChanges": 5,
      "minimumShare": 0.5,
      "maximumRates": [5, 15, 30],
      "documentationTags": ["API contract"],
      "criticalStatuses": ["confirmed-critical"]
    }
  }
}
```

Run `commit-fit scan --evidence events.json` with [full revision IDs and timestamped events](evidence.md). Use trusted sources. A rules-only offline scan without review and verification records will generally be **Unrated**. Offline scans accept local evidence files.

| Event kind             | Recognized status or field                                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `review`               | `cleared` or `confirmed-defect`                                                                                                                  |
| `security`, `incident` | `cleared`, `passed`, `confirmed` or a configured critical status                                                                                 |
| `quality`              | A status accepted by `reporting.qualityStatuses` plus before and after values in `measurements.coverage`, `mutationScore` or `verifiedBehaviors` |

Status matching ignores case. Keep the original configuration with the report for comparison. See `insights.json → repositoryGrade` for the policy, windows and exact evidence IDs, or open `grade.csv` for one row per window and area. Portfolio cards expose the letter, confidence and period without copying revision IDs.
