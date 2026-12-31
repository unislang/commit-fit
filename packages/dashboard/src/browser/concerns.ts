/** @file Name each health concern and word its headline, charts, map measure and method note. */
import type { ConcernKey } from '@commit-fit/reporting'

/** Wording for one concern wherever the story shows it. */
export interface ConcernCopy {
  label: string
  noun: string
  line: string
  bars: string
  peak: string
  map: string
  empty: string
  hint: string
  method: string
}

const counted = {
  line: 'Total so far',
  bars: 'Each period',
  peak: 'Most in one period',
}

export const concernCopy: Record<ConcernKey, ConcernCopy> = {
  complexity: {
    label: 'Complexity',
    noun: 'complexity',
    line: 'Net change so far',
    bars: 'Added and removed each period',
    peak: 'Largest increase',
    map: 'Complexity',
    empty: 'No complexity was measured in this selection',
    hint: 'Include changes to supported source files to see how complexity moves.',
    method:
      'The line adds up measured complexity changes from the start of this selection. Inventory baselines and files first seen with existing complexity raise the measured level without counting as change.',
  },
  findings: {
    ...counted,
    label: 'Review findings',
    noun: 'review findings',
    map: 'Findings',
    empty: 'No review findings in this selection',
    hint: 'Findings come from the rules and reviews run during the scan.',
    method:
      'Each bar counts the findings raised on commits in that period. The map counts only findings tied to a file, so its totals can be lower.',
  },
  corrective: {
    ...counted,
    label: 'Corrective work',
    noun: 'corrective commits',
    map: 'Corrective changes',
    empty: 'No fixes, reverts or regressions in this selection',
    hint: 'Corrective work is read from each commit type.',
    method:
      'Each bar counts commits typed as a fix, revert, regression or defect. The map counts how often each file was changed by one, so a commit that touches three files counts three times there.',
  },
  untested: {
    ...counted,
    label: 'Untested changes',
    noun: 'source changes without a test change',
    map: 'Untested changes',
    empty: 'Every source change in this selection came with a test change',
    hint: 'This needs file roles. Commits that changed no source file are left out.',
    method:
      'Each bar counts commits that changed source files without changing any test file. It shows whether tests moved with the code and cannot show whether the code is covered. The map counts the source files those commits changed.',
  },
  churn: {
    ...counted,
    label: 'Change volume',
    noun: 'lines changed',
    map: 'Lines changed',
    empty: 'No lines changed in this selection',
    hint: 'Change volume adds lines added and lines deleted.',
    method:
      'Each bar adds the lines added and deleted in that period. Volume is neutral on its own. Read it beside the other concerns to see where heavy change meets findings or fixes.',
  },
}
