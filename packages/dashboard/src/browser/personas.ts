/** @file Map role selections to panels and accessible navigation targets. */

import { views } from '@commit-fit/reporting'
import type { View } from '@commit-fit/domain'
export const flaggedLog = '#changes/flagged'
const choices: Record<string, [string, string, string]> = {
  Engineering: ['Engineering manager', 'Folder', 'Flagged commits'],
  Delivery: ['Project manager', 'Feature', 'Commits'],
  'Service health': ['Service owner', 'Project', 'Commits'],
  Security: ['Security auditor', 'Finding', 'Flagged commits'],
  Development: ['Developer', 'File', 'Commits'],
  'AI engineering': ['AI engineer', 'Replay task', 'Commits'],
}
/**
 * Combine standard and custom report views with their explorer presets.
 * @param custom - Optional additional views.
 * @returns Ordered role entries.
 */
export function roles(custom: View[] = []) {
  return [...views, ...custom].map(({ name }, index) => {
    const [title, group, metric] = choices[name] ?? [name, 'Feature', 'Commits']
    return { title, group, metric, hash: '#reports/' + String(index + 1) }
  })
}
/**
 * Populate the dashboard role selector.
 * @param control - Native role selector.
 * @param custom - Optional custom views.
 * @returns Selectable roles in option order.
 */
export function rolePicker(control: HTMLSelectElement, custom?: View[]) {
  const entries = roles(custom)
  for (const role of entries) control.add(new Option(role.title, role.hash))
  return entries
}
/**
 * Move keyboard focus and scroll to a dashboard section.
 * @param target - Destination region.
 */
export function jump(target: HTMLElement) {
  target.tabIndex = -1
  target.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'start' })
}
