/** @file Report conditionals that nest deeper than the configured limit. */

import type { Pattern } from '../pattern-schema.js'

/** Measure how deeply conditionals nest within each function. */
export const nestedConditionals = {
  summary: 'Conditionals nest deeper than the configured limit.',
  signature: {
    query: { role: 'conditional', capture: 'conditional' },
    measure: { kind: 'depth', capture: 'conditional' },
  },
  threshold: { setting: 'nestedConditions' },
  rationale:
    'An `else if` or `elif` continues its chain without adding a level; Conditional cascade measures the chain. Codebases differ in the depth at which guard clauses start to pay off, so `nestedConditions` sets it.',
  remediation: {
    hint: 'Guard clauses',
    advice:
      'Try Fowler’s Replace Nested Conditional with Guard Clauses. Check that early exits preserve cleanup and evaluation order.',
  },
  metric: 'Conditional levels',
  translations: {
    es: {
      summary:
        'Las condicionales se anidan a más profundidad que el límite configurado.',
      hint: 'Cláusulas de guarda',
      advice:
        'Prueba Reemplazar condicional anidada con cláusulas de guarda, de Fowler. Comprueba que las salidas anticipadas conservan la limpieza y el orden de evaluación.',
      metric: 'Niveles de condicionales',
    },
  },
} satisfies Pattern
