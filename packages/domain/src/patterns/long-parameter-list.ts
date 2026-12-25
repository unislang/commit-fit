/** @file Report functions that declare more parameters than the configured limit. */

import type { Pattern } from '../pattern-schema.js'

/** Count the declared parameters of each function. */
export const longParameterList = {
  summary: 'A function declares more parameters than the configured limit.',
  signature: {
    query: {
      role: 'function',
      capture: 'function',
      children: [{ role: 'parameter', capture: 'parameter', quantifier: '*' }],
    },
    measure: { kind: 'count', capture: 'parameter' },
  },
  threshold: { setting: 'maxParameters', offset: 1 },
  rationale:
    'A TypeScript `this` parameter is not counted. The offset makes `maxParameters` the longest list that is still allowed.',
  remediation: {
    hint: 'Introduce Parameter Object',
    advice:
      'Check for related arguments. Introduce Parameter Object for a cohesive group and retain explicit authorization inputs.',
  },
  translations: {
    es: {
      summary: 'Una función declara más parámetros que el límite configurado.',
      hint: 'Introducir objeto parámetro',
      advice:
        'Busca argumentos relacionados. Introduce un objeto parámetro para un grupo cohesivo y mantén explícitas las entradas de autorización.',
    },
  },
} satisfies Pattern
