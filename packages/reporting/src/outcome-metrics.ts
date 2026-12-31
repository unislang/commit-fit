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

type Complete = Observation & {
  current: number
  reference: number
  low: number
  high: number
}
type Status =
  'Insufficient data' | 'In range' | 'Below norm' | 'Trade-off' | 'Above norm'

/**
 * Require the full reference band and the configured number of usable samples.
 * @param reading - Measurement with nullable observations.
 * @returns Whether a directional comparison has enough evidence.
 */
function sufficient(reading: Observation): reading is Complete {
  const band = [reading.current, reading.reference, reading.low, reading.high]
  return band.every((v) => v !== null) && reading.samples >= reading.minimum
}

/**
 * Decide whether a value outside the band lies on the preferred side.
 * @param metric - Direction of improvement.
 * @param reading - Complete measurement outside its reference band.
 * @returns Whether the value moved in the preferred direction.
 */
function favorable(metric: Metric, reading: Complete) {
  return metric.higherIsBetter
    ? reading.current > reading.high
    : reading.current < reading.low
}

/**
 * Name a favorable result, withholding a win when acceptance was not maintained.
 * @param guard - Whether the candidate failed to maintain acceptance.
 * @returns A trade-off when guarded, otherwise an above-norm result.
 */
function gain(guard: boolean): Status {
  return guard ? 'Trade-off' : 'Above norm'
}

/**
 * Check whether the current value lies inside the inclusive reference band.
 * @param reading - Complete measurement.
 * @returns Whether the value is within the band.
 */
function inBand(reading: Complete) {
  return reading.current >= reading.low && reading.current <= reading.high
}

/**
 * Place a complete measurement relative to its reference band.
 * @param metric - Direction of improvement.
 * @param reading - Complete measurement.
 * @param guard - Whether the candidate failed to maintain acceptance.
 * @returns A direction-aware status.
 */
function compare(metric: Metric, reading: Complete, guard: boolean): Status {
  if (inBand(reading)) return 'In range'
  return favorable(metric, reading) ? gain(guard) : 'Below norm'
}

/**
 * Classify a measurement against the reference band, withholding premature wins.
 * @param metric - Name, units, direction and interpretation.
 * @param reading - Observed value and reference population.
 * @param guard - Whether the candidate failed to maintain acceptance.
 * @returns A direction-aware result and the underlying measurements.
 */
export function assess(metric: Metric, reading: Observation, guard = false) {
  const status: Status = sufficient(reading)
    ? compare(metric, reading, guard)
    : 'Insufficient data'
  return { ...metric, ...reading, status }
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
