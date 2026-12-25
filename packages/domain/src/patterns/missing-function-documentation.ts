/** @file Report functions whose documentation lacks required contract elements. */

import type { Pattern } from '../pattern-schema.js'

/** Count the contract elements missing from each function's documentation. */
export const missingFunctionDocumentation = {
  summary: 'A function lacks required documentation elements.',
  signature: {
    query: {
      role: 'function',
      capture: 'function',
      children: [
        { role: 'documentation', capture: 'documentation', quantifier: '?' },
      ],
    },
    measure: { kind: 'missing', capture: 'documentation' },
  },
  threshold: { value: 1 },
  rationale:
    'Any missing element is worth a note, so one reports. The `documentation` setting chooses which functions need a contract.',
  remediation: {
    hint: 'Document the contract',
    advice:
      'Document the function contract and keep it aligned with the implementation.',
  },
  translations: {
    es: {
      summary:
        'A una función le faltan elementos de documentación obligatorios.',
      hint: 'Documentar el contrato',
      advice:
        'Documenta el contrato de la función y mantenlo alineado con la implementación.',
    },
  },
} satisfies Pattern
