/** @file Define complete ICU plural forms for CLI and dashboard counts. */
export const counts = {
  change: [
    '{count, plural, one {# change} other {# changes}}',
    '{count, plural, one {# cambio} other {# cambios}}',
  ],
  'title change': [
    '{count, plural, one {# title change} other {# title changes}}',
    '{count, plural, one {# cambio de título} other {# cambios de título}}',
  ],
  second: [
    '{count, plural, one {# second} other {# seconds}}',
    '{count, plural, one {# segundo} other {# segundos}}',
  ],
  'unresolved local import': [
    '{count, plural, one {# unresolved local import} other {# unresolved local imports}}',
    '{count, plural, one {# importación local sin resolver} other {# importaciones locales sin resolver}}',
  ],
  'inferred entry': [
    '{count, plural, one {# inferred entry} other {# inferred entries}}',
    '{count, plural, one {# entrada inferida} other {# entradas inferidas}}',
  ],
  file: [
    '{count, plural, one {# file} other {# files}}',
    '{count, plural, one {# archivo} other {# archivos}}',
  ],
  'cyclic group': [
    '{count, plural, one {# cyclic group} other {# cyclic groups}}',
    '{count, plural, one {# grupo cíclico} other {# grupos cíclicos}}',
  ],
  'changed source': [
    '{count, plural, one {# changed source} other {# changed sources}}',
    '{count, plural, one {# fuente modificada} other {# fuentes modificadas}}',
  ],
  'direct consumer': [
    '{count, plural, one {# direct consumer} other {# direct consumers}}',
    '{count, plural, one {# consumidor directo} other {# consumidores directos}}',
  ],
  'candidate test': [
    '{count, plural, one {# candidate test} other {# candidate tests}}',
    '{count, plural, one {# prueba candidata} other {# pruebas candidatas}}',
  ],
  'test edit': [
    '{count, plural, one {# test edit} other {# test edits}}',
    '{count, plural, one {# cambio de prueba} other {# cambios de pruebas}}',
  ],
  'more file': [
    '{count, plural, one {# more file} other {# more files}}',
    '{count, plural, one {# archivo más} other {# archivos más}}',
  ],
  alert: [
    '{count, plural, one {# alert} other {# alerts}}',
    '{count, plural, one {# alerta} other {# alertas}}',
  ],
  commit: [
    '{count, plural, one {# commit} other {# commits}}',
    '{count, plural, one {# commit} other {# commits}}',
  ],
  entry: [
    '{count, plural, one {# entry} other {# entries}}',
    '{count, plural, one {# entrada} other {# entradas}}',
  ],
  revision: [
    '{count, plural, one {# revision} other {# revisions}}',
    '{count, plural, one {# revisión} other {# revisiones}}',
  ],
  'model result': [
    '{count, plural, one {# model result} other {# model results}}',
    '{count, plural, one {# resultado del modelo} other {# resultados del modelo}}',
  ],
  'new review': [
    '{count, plural, one {# new review} other {# new reviews}}',
    '{count, plural, one {# revisión nueva} other {# revisiones nuevas}}',
  ],
  day: [
    '{count, plural, one {# day} other {# days}}',
    '{count, plural, one {# día} other {# días}}',
  ],
} as const
