/** @file Report loops nested inside other loops within one function. */

import type { Pattern } from '../pattern-schema.js'

/** Measure how deeply loops nest within each function. */
export const loopNesting = {
  summary: 'Loops nest inside other loops within one function.',
  signature: {
    query: { role: 'loop', capture: 'loop' },
    measure: { kind: 'depth', capture: 'loop' },
  },
  threshold: { value: 2 },
  rationale:
    'A loop inside a loop is the first level where cost can grow as O(n × m). The cost model does not depend on the codebase, so the threshold is fixed.',
  remediation: {
    hint: 'Check O(n × m) · index lookup',
    advice:
      'Check input bounds. Two full scans of n and m items can cost O(n × m), or O(n²) for equal lengths. If matching by key, benchmark an indexed lookup and check duplicate keys and memory cost.',
  },
  metric: 'Nested loop levels',
  translations: {
    es: {
      summary: 'Hay bucles anidados dentro de otros bucles en una función.',
      hint: 'Revisar O(n × m) · búsqueda indexada',
      advice:
        'Comprueba los límites de la entrada. Dos recorridos completos de n y m elementos pueden costar O(n × m), u O(n²) con longitudes iguales. Si buscas por clave, mide una búsqueda indexada y revisa las claves duplicadas y el coste de memoria.',
      metric: 'Niveles de bucles anidados',
    },
  },
} satisfies Pattern
