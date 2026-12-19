/** @file Compare measured outcomes against explicit reference bands without assigning a score to a person. */

export type Metric = {
  name: string
  unit: string
  action: string
  higherIsBetter?: boolean
  paired?: boolean
}
export type Observation = {
  current: number | null
  reference: number | null
  low: number | null
  high: number | null
  samples: number
  minimum: number
}

/**
 * Require the full reference band and the configured number of usable samples.
 * @param reading - Measurement with nullable observations.
 * @returns Whether a directional comparison has enough evidence.
 */
function sufficient(reading: Observation): reading is Observation & {
  current: number
  reference: number
  low: number
  high: number
} {
  return (
    reading.current !== null &&
    reading.reference !== null &&
    reading.low !== null &&
    reading.high !== null &&
    reading.samples >= reading.minimum
  )
}
/**
 * Classify a measurement against the reference band, withholding premature wins.
 * @param metric - Name, units, direction and interpretation.
 * @param reading - Observed value and reference population.
 * @param guard - Whether the candidate failed to maintain acceptance.
 * @returns A direction-aware result and the underlying measurements.
 */
export function assess(metric: Metric, reading: Observation, guard = false) {
  const result = { ...metric, ...reading }
  if (!sufficient(reading))
    return { ...result, status: 'Insufficient data' as const }
  const { current, low, high } = reading
  if (current >= low && current <= high)
    return { ...result, status: 'In range' as const }
  const favorable = metric.higherIsBetter ? current > high : current < low
  if (!favorable) return { ...result, status: 'Below norm' as const }
  return {
    ...result,
    status: guard ? ('Trade-off' as const) : ('Above norm' as const),
  }
}
export type Outcome = ReturnType<typeof assess>

/**
 * Interpolate a quantile of sorted measurements, preserving gaps in empty samples.
 * @param sorted - Numeric measurements in ascending order.
 * @param share - Fraction between zero and one.
 * @returns A quantile or null without observations.
 */
function quantile(sorted: number[], share: number) {
  if (!sorted.length) return null
  const at = (sorted.length - 1) * share
  const start = Number(sorted[Math.floor(at)])
  return start + (Number(sorted[Math.ceil(at)]) - start) * (at - Math.floor(at))
}

/**
 * Compare a single commit with the middle half of the earlier measurements.
 * @param metric - Definition and review advice.
 * @param values - Newest first, with unavailable measurements represented by null.
 * @param minimum - Required prior measurements excluding the current observation.
 * @returns A descriptive comparison with an explicit reference band.
 */
export function historical(
  metric: Metric,
  values: (number | null)[],
  minimum: number,
) {
  const prior = values
    .slice(1)
    .filter((v) => v !== null)
    .sort((a, b) => a - b)
  return assess(metric, {
    current: values[0] ?? null,
    reference: quantile(prior, 0.5),
    low: quantile(prior, 0.25),
    high: quantile(prior, 0.75),
    samples: prior.length,
    minimum,
  })
}
