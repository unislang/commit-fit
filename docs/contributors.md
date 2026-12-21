# Contributor evidence

[All guides](README.md) · [CI evidence](evidence.md) · [Change impact](change-impact.md)

Use **Overview → Contributors → Compare by**. Narrow the selection to a similar project, period, change type or size. Open an author, choose **With this signal** or **Without this signal**, and follow a commit ID into the log. The profiles below the comparison retain full-scan totals.

An expanded row starts with counts and a timeline. Choose a year to see months, then select a month or **View changes** to reveal six revisions at a time. For long histories the chart shows the latest 12 active years. The year selector reaches the rest. Comparison periods use original author dates. Full-scan linked changes use the date of the fix or revert.

On narrow screens, each collapsed row shows the selected rate. Expand it to compare the remaining measures and inspect the contributing commits. Changing the screen orientation preserves the open row and evidence filter.

## What the columns mean

Each fraction counts matching commits over eligible commits. Only the selected column determines order. Green bars show additions or improvements. Amber bars show changes worth reviewing. A longer bar means **more frequent**.

| Measure              | Eligible changes                                                                       | What to check                                                                                                               |
| -------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `tests`              | Added source lines                                                                     | Did the commit also add lines to a test file? Verify the assertions and [affected consumers](change-impact.md).             |
| `docs`               | Added source lines                                                                     | Did the commit also add lines to documentation? Check whether behavior, configuration or usage changed.                     |
| `simpler` / `growth` | Complexity changed in a surviving named function meeting the threshold before or after | Inspect the named function and scores. A change can simplify one function while complicating another.                       |
| `gains` / `losses`   | Accepted quality measurements linked to the exact revision                             | Did coverage, mutation score or verified behavior count rise or fall? Check scope and producer. Both directions can occur.  |
| `followups`          | Source changes with a full observation window before the scanned HEAD                  | Inspect both commits behind the recorded fix or revert. Credit the link to the original change, regardless of who fixed it. |

**No data** means no eligible observations. **0 / 8** means eight opportunities and no matching signal. A test-file addition can be a replacement or an unrelated edit. Separate test and documentation commits count in expanded totals. Inline comments and docstrings are outside the documentation-file measure.

## Compare responsibly

- Rank only rates with enough observations and at least two qualifying identities with different rates. Exact ties share a position. The minimum is a display rule, with no guarantee of statistical significance.
- Git identity uses the scan’s mailmap. Roots, merges, unavailable diffs, recognized co-authored changes and excluded identities do not enter the comparison. Rescan older reports to capture file roles. Keep sensitive reports private.
- Filters select whole revisions. A monorepo commit can span projects. A correction outside a filter can still explain a selected revision. The scan retains one ancestry-checked corrective link per original revision. Missing links, shallow history and inconsistent clocks limit interpretation.
- Look at repeated patterns across comparable assignments. Inspect examples and ask about reviews, team practices and CI before offering coaching. A high follow-up rate can reflect better linking practices or planned rollbacks.

## CLI and configuration

```sh
commit-fit scan --provider offline
commit-fit query --contributors tests
commit-fit query checkout --contributors growth
commit-fit query --contributors losses --json > quality-evidence.json
```

JSON includes all seven rates, excluded counts, the selected measure’s examples and corrective IDs. Configure the scan with `--config`. The following example keeps the default five-change minimum and 30-day window while excluding an automation account.

```json
{
  "reporting": {
    "functionComplexity": 10,
    "contributors": {
      "minimumChanges": 5,
      "followupDays": 30,
      "excludeAuthors": ["automation@example.org"]
    }
  }
}
```

Path roles follow `analysis.tests`, `analysis.docs` and `analysis.code` in that order. CI evidence follows `reporting.qualityStatuses`. Missing evidence never counts as a positive result.

## Research basis

[SPACE](https://www.microsoft.com/en-us/research/publication/the-space-of-developer-productivity-theres-more-to-it-than-you-think/) describes the need for multiple perspectives on development work. [Google’s review guidance](https://google.github.io/eng-practices/review/reviewer/looking-for.html) calls for meaningful tests and relevant documentation. [DORA](https://dora.dev/guides/dora-metrics/) evaluates delivery at team and service level. These views describe recorded changes and support review conversations. They cannot establish a person’s ability or responsibility for a defect.
