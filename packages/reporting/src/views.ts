/** @file Define the default role views and human-readable panel labels. */

import type { View, Panel } from '@commit-fit/domain'

export const views: View[] = [
  {
    name: 'Engineering',
    description:
      'Where should we invest in maintainability and shared ownership?',
    panels: [
      'priority',
      'ownership',
      'followups',
      'complexity',
      'matrix',
      'activity',
      'coupling',
      'entropy',
    ],
  },
  {
    name: 'Delivery',
    description:
      'Which workstreams are changing, and where is corrective work concentrated?',
    panels: [
      'work',
      'features',
      'releases',
      'followups',
      'activity',
      'entropy',
      'evidence',
      'tags',
    ],
  },
  {
    name: 'Service health',
    description:
      'Which frequently changed paths need reliability or ownership review?',
    panels: [
      'matrix',
      'priority',
      'ownership',
      'controls',
      'complexity',
      'coupling',
      'releases',
      'evidence',
    ],
  },
  {
    name: 'Security',
    description:
      'Review sensitive paths, control changes and supplied audit evidence. Git alone cannot verify remediation or signature trust.',
    panels: [
      'security',
      'controls',
      'findings',
      'evidence',
      'releases',
      'tags',
    ],
  },
  {
    name: 'Development',
    description:
      'Inspect co-changing files, experienced contributors and functions with rising complexity.',
    panels: [
      'impact',
      'coupling',
      'complexity',
      'entropy',
      'findings',
      'ownership',
      'matrix',
      'followups',
    ],
  },
  {
    name: 'AI engineering',
    description:
      'Compare acceptance and the cost of all attempts per pass. The replay summaries below use matched successful trials.',
    panels: ['experiments', 'evidence', 'findings', 'complexity'],
  },
]

export const labels: Record<Panel, [string, string]> = {
  priority: [
    'Review queue',
    'High-severity findings first, followed by repeated signals. Select a row for the original change.',
  ],
  ownership: [
    'Concentrated ownership',
    'One author touched these frequent paths. Direct means a finding names the file. Associated only means another finding flagged the commit.',
  ],
  coupling: [
    'Change coupling',
    'Times two paths changed together. Large batches are omitted from pair counts.',
  ],
  features: [
    'Feature volatility',
    'Changes by feature with corrections, tests and flagged changes. Activity does not establish completion.',
  ],
  activity: [
    'Monthly activity',
    'Commit volume by author month, with corrective changes and review flags.',
  ],
  work: [
    'Work mix',
    'Changes by conventional type. Fixes may address earlier releases.',
  ],
  tags: [
    'Change categories',
    'Tags overlap. A commit may appear in multiple rows.',
  ],
  entropy: [
    'Dispersed changes',
    'Shannon entropy of line churn by path, normalized against maximum dispersion. Review broad changes in smaller units.',
  ],
  matrix: [
    'Hotspot matrix',
    'Change frequency by peak observed complexity of modified functions. Unmeasured files are excluded.',
  ],
  complexity: [
    'Complexity growth',
    'Largest function increases first. Compare the before and after scores in the log.',
  ],
  security: [
    'Control warnings',
    'Dynamic execution, disabled checks and high-severity findings. These require review and are not verified vulnerabilities.',
  ],
  controls: [
    'Sensitive surfaces',
    'Commits touching monitored tags. Check manifests, permissions, contracts and infrastructure.',
  ],
  evidence: [
    'Linked evidence',
    'Externally supplied records. Inspect source, date and status before drawing conclusions.',
  ],
  experiments: [
    'Replay experiments',
    'Task and model comparisons from imported replay reports.',
  ],
  impact: [
    'File history',
    'Direct counts commits with a finding on this path. Associated only counts flagged commits touching the file without a finding on it.',
  ],
  releases: [
    'Revision markers',
    'Git tags and linked releases. Select a baseline above to exclude its history.',
  ],
  findings: [
    'Review findings',
    'Affected commits by rule. Drill into a group to inspect the underlying evidence.',
  ],
  followups: [
    'Linked follow-ups',
    'Original changes with an explicit fix or revert in the scan. A link warrants investigation, not attribution of blame.',
  ],
}
