/** @file Bundle the browser entry and embed assets into the standalone report template. */

import { build } from 'esbuild'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { notices } from '../../../scripts/notices.js'
const worker = await build({
  entryPoints: ['src/browser/role-entry.ts'],
  bundle: true,
  write: false,
  metafile: true,
  platform: 'browser',
  target: 'es2022',
  minify: true,
})
const source = worker.outputFiles[0]?.text
if (!source || /<\/script/i.test(source)) throw Error('Invalid worker bundle')
const result = await build({
  define: { __ROLE_WORKER__: JSON.stringify(source) },
  entryPoints: ['src/browser/main.ts'],
  bundle: true,
  write: false,
  metafile: true,
  platform: 'browser',
  target: 'es2022',
  minify: true,
  legalComments: 'inline',
})
const script = result.outputFiles[0]?.text
if (!script || /<\/script/i.test(script))
  throw Error('Invalid dashboard bundle')
const markup = readFileSync('src/browser/index.html', 'utf8')
const styles = readFileSync('src/browser/styles.css', 'utf8')
const terms = readFileSync('../../LICENSE', 'utf8')
const credits = notices([
  ...Object.keys(worker.metafile.inputs),
  ...Object.keys(result.metafile.inputs),
])
/**
 * Escape plain license text before embedding it in the standalone report.
 * @param text - License or attribution text.
 * @returns Text safe in HTML element content.
 */
function escapeText(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}
const template = markup
  .replace('__LICENSE_TEXT__', () => escapeText(terms))
  .replace('__VENDOR_NOTICES__', () => escapeText(credits))
  .replace('__APP_CSS__', () => styles)
  .replace('__APP_JS__', () => script)
if (!template.includes('__REPORT_JSON__'))
  throw Error('Missing report placeholder')
mkdirSync('dist', { recursive: true })
writeFileSync('dist/dashboard.html', template)
writeFileSync('dist/THIRD-PARTY-NOTICES.txt', credits)
