/** @file Render the four summary cards with stable actions independent of translated captions. */
import { html, render } from 'lit-html'
import { type selectionSummary } from '@commit-fit/reporting'
import { flaggedLog, jump } from '../personas.js'
import { requiredElement } from '../element.js'
import { messages } from '../locale.js'
type Totals = Pick<
  ReturnType<typeof selectionSummary>,
  'added' | 'deleted' | 'files' | 'flagged'
>
export type Summary = Totals & { authors: { size: number } }
enum Action {
  Log,
  Flagged,
  Timeline,
  Files,
}
type Card = {
  label: string
  count: number
  description: string
  action: Action
}
type Language = typeof messages

/**
 * Describe each destination using the selected revisions and language.
 * @param summary - Active totals.
 * @param count - Number of selected revisions.
 * @param language - Locale-specific formatters.
 * @returns Presentation records for the overview.
 */
function cards(summary: Summary, count: number, language: Language): Card[] {
  const { authors, added, deleted, files, flagged } = summary
  const { text } = language
  return [
    {
      action: Action.Log,
      label: text('Commits'),
      count,
      description: text('contributors', { count: authors.size }),
    },
    {
      action: Action.Timeline,
      label: text('Lines changed'),
      count: added + deleted,
      description: text('linesDelta', { added, deleted }),
    },
    {
      action: Action.Files,
      label: text('uniqueFiles'),
      count: files,
      description: text(files ? 'fileHotspots' : 'noFiles'),
    },
    {
      action: Action.Flagged,
      label: text('Flagged commits'),
      count: flagged,
      description: text(flagged ? 'withAlerts' : 'noAlerts'),
    },
  ]
}

/** Change log destinations for the cards that open a list of commits. */
const logs = new Map([
  [Action.Log, '#changes'],
  [Action.Flagged, flaggedLog],
])

/**
 * Link a metric to the matching change log.
 * @param card - Displayed metric.
 * @param href - Change log destination.
 * @param language - Locale-specific formatters.
 * @returns Accessible link naming the metric and its count.
 */
function logLink(card: Card, href: string, language: Language) {
  const label = card.label
  const count = card.count
  const name = language.text('openLog', { label, count })
  return html`<a href=${href} aria-label=${name}>${label}</a>`
}

/**
 * Offer a local action that moves to the timeline or the file hotspots.
 * @param card - Displayed metric and intended action.
 * @param browse - Switch hotspot grouping to files.
 * @param language - Locale-specific formatters.
 * @returns Accessible button naming its destination.
 */
function jumpButton(card: Card, browse: () => void, language: Language) {
  const label = card.label
  const files = card.action === Action.Files
  return html`<button
    aria-label=${language.text(files ? 'browseFiles' : 'timeline', { label })}
    @click=${() => {
      if (files) browse()
      jump(requiredElement(files ? '#hotspots' : '#historyCard'))
    }}
  >
    ${label}
  </button>`
}

/**
 * Offer a link or a local action only for a nonempty selection.
 * @param card - Displayed metric and intended action.
 * @param browse - Switch hotspot grouping to files.
 * @param language - Locale-specific formatters.
 * @returns Accessible metric heading.
 */
function heading(card: Card, browse: () => void, language: Language) {
  if (!card.count) return card.label
  const href = logs.get(card.action)
  if (href) return logLink(card, href, language)
  return jumpButton(card, browse, language)
}

/**
 * Update cards in place so focus survives changes to a nonzero count.
 * @param root - Dedicated metrics host.
 * @param summary - Active totals.
 * @param count - Selected revisions.
 * @param browse - Select the file hotspot view.
 * @param language - Formatting context for this report.
 */
export function drawMetrics(
  root: HTMLElement,
  summary: Summary,
  count: number,
  browse: () => void,
  language: Language = messages,
) {
  render(
    cards(summary, count, language).map(
      (card) =>
        html`<article>
          <small>${heading(card, browse, language)}</small>
          <strong>${language.number(card.count)}</strong>
          <small>${card.description}</small>
        </article>`,
    ),
    root,
  )
}
