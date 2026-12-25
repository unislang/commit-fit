/** @file Report switch statements with more cases than the configured limit. */

import type { Pattern } from '../pattern-schema.js'

/** Count the case clauses of each switch statement. */
export const switchStatements = {
  summary: 'A switch statement has more cases than the configured limit.',
  signature: {
    query: {
      role: 'switch',
      capture: 'switch',
      children: [{ role: 'case', capture: 'case', quantifier: '*' }],
    },
    measure: { kind: 'count', capture: 'case' },
  },
  threshold: { setting: 'switchCases' },
  rationale:
    'Every `case` and `default` clause counts, including fall-through labels. Codebases differ in when a lookup or strategy beats a switch, so `switchCases` sets it.',
  remediation: {
    hint: 'Consider Strategy',
    advice:
      'For interchangeable algorithms selected by a type code, consider GoF Strategy. Start with Fowler’s Decompose Conditional for a simpler one-off choice.',
  },
  metric: 'Switch cases',
  translations: {
    es: {
      summary:
        'Una sentencia switch tiene más casos que el límite configurado.',
      hint: 'Considerar Estrategia',
      advice:
        'Para algoritmos intercambiables elegidos por un código de tipo, considera el patrón Estrategia de GoF. Empieza con Descomponer condicional, de Fowler, para una elección puntual más sencilla.',
      metric: 'Casos del switch',
    },
  },
} satisfies Pattern
