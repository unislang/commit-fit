/** @file Provide English and Spanish text for the change log view. */

/** Change log messages as [English, Spanish] ICU templates. */
export const changeLogMessages = {
  logNavigation: ['Commit navigation', 'Navegación de commits'],
  logNewest: ['Newest', 'Más recientes'],
  logNewer: ['Newer', 'Posteriores'],
  logNewerCommits: ['Newer commits', 'Commits posteriores'],
  logOlder: ['Older', 'Anteriores'],
  logOlderCommits: ['Older commits', 'Commits anteriores'],
  logOldest: ['Oldest', 'Más antiguos'],
  logEmpty: [
    'No changes match these filters.',
    'Ningún cambio coincide con estos filtros.',
  ],
  logWindow: [
    '{start}–{end} of {total} commits',
    '{start}–{end} de {total} commits',
  ],
  logUnitHistory: ['commit history', 'historial de commits'],
  logUnitTrailers: ['trailers', 'trailers'],
  logUnitLinked: ['linked records', 'registros vinculados'],
  logDiffUnavailable: [
    'Diff unavailable · shallow history',
    'Diff no disponible · historial superficial',
  ],
  logFileStats: [
    '{files, plural, one {# file} other {# files}} · {lines} lines  (+{added} / −{deleted})',
    '{files, plural, one {# archivo} other {# archivos}} · {lines} líneas  (+{added} / −{deleted})',
  ],
  logBaselineScore: ['Baseline CC {score}', 'CC de referencia {score}'],
  logScoreDelta: ['ΔCC {delta}', 'ΔCC {delta}'],
  logAlerts: [
    '{count, plural, one {# alert} other {# alerts}}',
    '{count, plural, one {# alerta} other {# alertas}}',
  ],
  logComplexityBaseline: [
    'Cyclomatic complexity baseline {score} · {measured} of {files} files measured',
    'Complejidad ciclomática de referencia {score} · {measured} de {files} archivos medidos',
  ],
  logComplexityChange: [
    'Cyclomatic complexity {change} · {measured} of {files} files measured',
    'Complejidad ciclomática {change} · {measured} de {files} archivos medidos',
  ],
  logPartialReview: [
    'Partial model review. Only the beginning of the patch fit the model budget. File totals and rule checks cover the full change.',
    'Revisión parcial del modelo. Solo el inicio del parche cupo en el presupuesto del modelo. Los totales de archivos y las reglas cubren el cambio completo.',
  ],
  logContext: ['{field} · {values}', '{field} · {values}'],
  logContextMore: [
    '{field} · {values} and {more} more',
    '{field} · {values} y {more} más',
  ],
  logFieldProject: ['Project', 'Proyecto'],
  logFieldLanguage: ['Language', 'Lenguaje'],
  logFieldManager: ['Manager', 'Gestor'],
  logFieldTool: ['Tool', 'Herramienta'],
  logFieldLibrary: ['Library', 'Biblioteca'],
} as const
