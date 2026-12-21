/** @file Validate paired replay order without importing experiment schemas. */
/**
 * Check ordered, adjacent rounds without trusting an imported summary or regrouping attempts.
 * @param trials - Trials as emitted by the alternating replay runner.
 * @returns Whether every round has exactly one observation of each variant.
 */
export function matchedRounds(trials: readonly { variant: string }[]) {
  return (
    trials.length % 2 === 0 &&
    trials.every(
      (trial, i) => i % 2 === 0 || trial.variant !== trials[i - 1]?.variant,
    )
  )
}
