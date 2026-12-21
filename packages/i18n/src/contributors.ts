/** @file Share contributor labels, comparison guidance and drill-down actions across display surfaces. */
export const contributorMessages = {
  tests: ['Test additions', 'Pruebas añadidas'],
  docs: ['Doc additions', 'Documentación añadida'],
  simpler: ['Simplified', 'Simplificado'],
  growth: ['More complex', 'Más complejo'],
  gains: ['CI gains', 'Mejoras de CI'],
  losses: ['CI declines', 'Descensos de CI'],
  followups: ['Linked fixes', 'Correcciones vinculadas'],
  testsHelp: [
    'Changes adding source lines that also add lines to test files. Check relevance and execution.',
    'Cambios que añaden líneas de código y también líneas de pruebas. Revisa su relevancia y ejecución.',
  ],
  docsHelp: [
    'Changes adding source lines that also add lines to documentation files. Inline comments are outside this measure.',
    'Cambios que añaden líneas de código y también documentación. Se excluyen los comentarios en el código.',
  ],
  simplerHelp: [
    'Changes to existing named functions reaching complexity {threshold, number} on either side. At least one became simpler.',
    'Cambios en funciones existentes con nombre que alcanzan una complejidad de {threshold, number} antes o después del cambio. Al menos una se simplificó.',
  ],
  growthHelp: [
    'Changes to existing named functions reaching complexity {threshold, number} on either side. At least one grew more complex.',
    'Cambios en funciones existentes con nombre que alcanzan una complejidad de {threshold, number} antes o después del cambio. Al menos una se hizo más compleja.',
  ],
  gainsHelp: [
    'Measured changes in coverage, mutation score or verified behaviors. At least one measure improved.',
    'Cambios medidos en cobertura, pruebas de mutación o comportamientos verificados. Al menos una medida mejoró.',
  ],
  lossesHelp: [
    'Measured changes in coverage, mutation score or verified behaviors. At least one measure declined.',
    'Cambios medidos en cobertura, pruebas de mutación o comportamientos verificados. Al menos una medida empeoró.',
  ],
  followupsHelp: [
    'Code changes with {days, plural, one {# day} other {# days}} of history and a recorded fix or revert within that window. Verify why.',
    'Cambios con {days, plural, one {# día} other {# días}} de historial y una corrección o reversión registrada en ese período. Verifica el motivo.',
  ],
  ranking: [
    'Highest rate first. Compare similar work.',
    'La tasa más alta aparece primero. Compara trabajos similares.',
  ],
  noRanking: [
    'No rank. Two qualifying authors with different rates are required.',
    'Sin clasificación. Se necesitan dos autores con suficientes datos y tasas diferentes.',
  ],
  minimumEvidence: [
    'Minimum {count, plural, one {# eligible change} other {# eligible changes}} per author.',
    'Mínimo de {count, plural, one {# cambio elegible} other {# cambios elegibles}} por autor.',
  ],
  rescan: [
    'Rescan to classify older file records.',
    'Repite el análisis para clasificar registros antiguos.',
  ],
  unranked: ['Unranked', 'Sin clasificación'],
  testChanges: [
    '{count, plural, one {# change} other {# changes}} adding test lines',
    '{count, plural, one {# cambio con líneas de pruebas} other {# cambios con líneas de pruebas}}',
  ],
  docChanges: [
    '{count, number} adding doc lines',
    '{count, number} con líneas de documentación',
  ],
  selected: ['Selected', 'Seleccionados'],
  withTests: ['With tests', 'Con pruebas'],
  withDocs: ['With docs', 'Con documentación'],
  observed: ['Observed', 'Presente'],
  absent: ['Absent', 'Ausente'],
  correction: ['Open correction', 'Abrir corrección'],
  noEvidence: [
    'No eligible observations for {label}.',
    'Sin observaciones elegibles para {label}.',
  ],
  small: ['Small sample', 'Muestra pequeña'],
  missing: [
    '{count, number} without additions',
    '{count, number} sin adiciones',
  ],
  reviewEvidence: ['Review evidence', 'Revisar evidencia'],
  emptyComparison: [
    'No individual changes to compare in this selection.',
    'No hay cambios individuales para comparar en esta selección.',
  ],
  comparisons: ['contributor comparisons', 'comparaciones de colaboradores'],
  compareBy: ['Compare by', 'Comparar por'],
  openRow: [
    'Current selection · Open a row for details',
    'Selección actual · Abre una fila para ver detalles',
  ],
  fraction: [
    '{hits, number} / {eligible, number}',
    '{hits, number} / {eligible, number}',
  ],
  rankedName: ['#{rank, number} · {name}', 'N.º {rank, number} · {name}'],
} as const
/** Public English labels for consumers without a locale context. */
export const defaultMeasureLabels = {
  tests: contributorMessages.tests[0],
  docs: contributorMessages.docs[0],
  simpler: contributorMessages.simpler[0],
  growth: contributorMessages.growth[0],
  gains: contributorMessages.gains[0],
  losses: contributorMessages.losses[0],
  followups: contributorMessages.followups[0],
} as const
