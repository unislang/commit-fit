/** @file Compile trusted, bundled message templates once per locale and format dynamic data as text. */
import { IntlMessageFormat } from 'intl-messageformat'
import type { counts } from './counts.js'
import { messages } from './messages.js'

export { defaultMeasureLabels } from './contributors.js'
export type CountKey = keyof typeof counts
export type MessageKey = keyof typeof messages

/**
 * Resolve a requested language to an offline catalog. Keep report dates in UTC.
 * @param requested - Optional language tag such as es-MX.
 * @returns Localized messages and reusable number, percentage and date formatters.
 */
export function createMessages(requested?: string | null) {
  const spanish = /^es(?:-|$)/iu.test(requested ?? '')
  const locale = spanish ? 'es' : 'en'
  const cache = new Map<MessageKey, IntlMessageFormat>()
  /**
   * Interpolate text without interpreting HTML or translating user-provided values.
   * @param key - Stable catalog identifier.
   * @param values - Named variables referenced in the selected ICU message.
   * @returns Formatted plain text.
   * @throws If a required interpolation is absent.
   */
  function text(key: MessageKey, values?: Record<string, string | number>) {
    let compiled = cache.get(key)
    if (!compiled) {
      compiled = new IntlMessageFormat(
        messages[key][spanish ? 1 : 0],
        locale,
        undefined,
        { ignoreTag: true },
      )
      cache.set(key, compiled)
    }
    return String(compiled.format(values))
  }
  return {
    locale,
    text,
    ...formatters(locale),
  }
}
/**
 * Reuse number and calendar formatters for an entire report.
 * @param locale - Selected catalog locale.
 * @returns Bound formatters with consistent precision and time zone.
 */
function formatters(locale: string) {
  const numeric = new Intl.NumberFormat(locale)
  const percent = new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 2,
  })
  const precise = new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })
  const date = new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    dateStyle: 'medium',
  })
  return {
    number: numeric.format.bind(numeric),
    percent: percent.format.bind(percent),
    precise: precise.format.bind(precise),
    date: date.format.bind(date),
  }
}
