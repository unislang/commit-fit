/** @file Give nested functions stable, unique names from their enclosing scopes. */

/**
 * Track enclosing function names during one traversal. A nested function is
 * named after its parent, such as `outer.inner`, and a name repeated in the
 * same scope gets a numeric suffix, such as `outer.inner #2`.
 * @returns Readers that enter and leave functions and name the current scope.
 */
export function functionNames() {
  const stack: string[] = []
  const occurrences = new Map<string, number>()
  return {
    /**
     * Enter a function and make it the current scope.
     * @param label - The function's own name, or `(anonymous)`.
     * @returns The unique scoped name.
     */
    enter(label: string) {
      const base = [...stack.slice(-1), label].join('.')
      const n = (occurrences.get(base) ?? 0) + 1
      occurrences.set(base, n)
      const key = n === 1 ? base : base + ' #' + String(n)
      stack.push(key)
      return key
    },
    /** Leave the current function. */
    leave() {
      stack.pop()
    },
    /**
     * Name the current scope.
     * @returns The innermost function name, or `(module)` outside functions.
     */
    current: () => stack.at(-1) ?? '(module)',
  }
}

/**
 * Add one path to a function's cyclomatic score, starting from one for a
 * scope that has no score yet.
 * @param scores - Cyclomatic scores by scoped function name.
 * @param scope - Name of the function that holds the decision.
 */
export function addPath(scores: Map<string, number>, scope: string) {
  scores.set(scope, (scores.get(scope) ?? 1) + 1)
}
