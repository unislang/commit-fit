/** @file Report functions that span more source lines than the configured limit. */

import type { Pattern } from '../pattern-schema.js'

/** Measure the source lines each function spans. */
export const longMethod = {
  summary: 'A function spans more source lines than the configured limit.',
  signature: {
    query: { role: 'function', capture: 'function' },
    measure: { kind: 'span', capture: 'function', unit: 'lines' },
  },
  threshold: { setting: 'longMethodLines' },
  rationale:
    'The span runs from the first to the last line of the function, comments and blank lines included. Acceptable length varies by codebase, so `longMethodLines` sets it.',
  remediation: {
    hint: 'Extract Function',
    advice:
      'Look for distinct phases. Try Fowler’s Extract Function on one phase and keep tests for side effects and return values.',
  },
  metric: 'Method length in lines',
  review: 'Check whether the added lines also introduced more decisions.',
  translations: {
    es: {
      summary:
        'Una función ocupa más líneas de código fuente que el límite configurado.',
      hint: 'Extraer función',
      advice:
        'Busca fases distintas. Prueba Extraer función de Fowler en una fase y mantén las pruebas de efectos secundarios y valores de retorno.',
      metric: 'Longitud del método en líneas',
      review:
        'Comprueba si las líneas añadidas también introdujeron más decisiones.',
    },
  },
} satisfies Pattern
