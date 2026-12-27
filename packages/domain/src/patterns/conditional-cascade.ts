/** @file Report conditional chains with more else-if branches than the configured limit. */

import type { Pattern } from '../pattern-schema.js'

/** Count the branches that continue each conditional chain. */
export const conditionalCascade = {
  summary:
    'A conditional chain has more else-if branches than the configured limit.',
  signature: {
    query: {
      role: 'conditional',
      capture: 'conditional',
      children: [{ role: 'branch', capture: 'branch', quantifier: '*' }],
    },
    measure: { kind: 'count', capture: 'branch' },
  },
  threshold: { setting: 'cascadeBranches' },
  rationale:
    'Each `else if` or `elif` after the first condition counts; a final `else` does not. A chain cascades through its conditions in order, so a reader must hold every earlier condition to understand a later branch. Codebases differ in how long a chain may grow before dispatch pays off, so `cascadeBranches` sets it.',
  remediation: {
    hint: 'Replace with dispatch',
    advice:
      'When branches select behaviour by type, try Fowler’s Replace Conditional with Polymorphism. When they map one value to a result, use a switch or a lookup table. Check that the order of the conditions did not encode a priority.',
  },
  metric: 'Chained branches',
  translations: {
    es: {
      summary:
        'Una cadena condicional tiene más ramas else-if que el límite configurado.',
      hint: 'Sustituir por despacho',
      advice:
        'Cuando las ramas eligen un comportamiento según el tipo, prueba Reemplazar condicional con polimorfismo, de Fowler. Cuando asignan un valor a un resultado, usa un switch o una tabla de búsqueda. Comprueba que el orden de las condiciones no codificaba una prioridad.',
      metric: 'Ramas encadenadas',
    },
  },
} satisfies Pattern
