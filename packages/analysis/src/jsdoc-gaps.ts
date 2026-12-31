/** @file List what a JSDoc block leaves undocumented in a signature, for either parser. */

/**
 * List the parameter names that a JSDoc block documents.
 * @param text - Normalized JSDoc text.
 * @returns Names following `@param`, without types, brackets or rest dots.
 */
function documentedNames(text: string) {
  return new Set(
    Array.from(
      text.matchAll(
        /(?:^|\s)@param\s+(?:\{[^}]*\}\s*)?\[?(?:\.\.\.)?([\w$]+)/g,
      ),
      (m) => m[1],
    ),
  )
}

/**
 * List the simply named parameters that the JSDoc does not describe.
 * @param text - Normalized JSDoc text.
 * @param names - Binding name of each runtime parameter, undefined for a pattern.
 * @returns A missing `@param` element for each undocumented name, in order.
 */
function undocumentedParameters(
  text: string,
  names: readonly (string | undefined)[],
) {
  const documented = documentedNames(text)
  return names.flatMap((name) =>
    name && !documented.has(name) ? ['@param ' + name] : [],
  )
}

/**
 * List the contract elements that the signature alone shows to be missing.
 * @param text - Normalized JSDoc text.
 * @param params - Runtime parameters in declaration order.
 * @param nameOf - Reader of a parameter's binding name, undefined for a pattern.
 * @returns A missing description, then missing parameters in order.
 */
export function declaredGaps<Param>(
  text: string,
  params: readonly Param[],
  nameOf: (param: Param) => string | undefined,
) {
  const summary = !text || text.startsWith('@') ? ['description'] : []
  const names = params.map((param) => nameOf(param))
  return [...summary, ...undocumentedParameters(text, names)]
}
