/** @file Encode and incrementally validate ordered blocks of offline commit history. */

import {
  reportSchema,
  type Commit,
  type Report,
  type Portfolio,
} from '@commit-fit/domain'
import { z } from 'zod'

const header = reportSchema.extend({
  history: z.object({ version: z.literal(1), count: z.int().positive() }),
  commits: z.array(z.never()).length(0),
})
const commit = reportSchema.shape.commits.element
const file = commit.shape.files.element
const rangeList = file.shape.ranges
type FileChange = Commit['files'][number]
const packedSchema = file.extend({ ranges: z.union([z.string(), rangeList]) })
export type PackedFile = z.infer<typeof packedSchema>
const originals = new WeakMap<FileChange, PackedFile>()

/**
 * Reuse a validated file record when posting to a worker. Structured cloning a
 * getter would otherwise parse the entire hunk list on the browser thread.
 * @param change - File change from the report.
 * @returns Transferable file data with long hunk lists still encoded.
 */
export function packed(change: FileChange): PackedFile {
  return originals.get(change) ?? change
}

/**
 * Decode a file's hunk list only when a view requests it. Keep at most the
 * last decoded list here. Open file pages retain their own working sets.
 * @returns A reader that restores lazy access to transferred or validated file changes.
 */
export function fileReader() {
  let last:
    { text: string; ranges: Commit['files'][number]['ranges'] } | undefined
  return (entry: PackedFile): FileChange => {
    const encoded = entry.ranges
    if (typeof encoded !== 'string') return { ...entry, ranges: encoded }
    const decoded = {
      ...entry,
      /**
       * Read and validate the original recorded intervals.
       * @returns The file's ranges in Git order.
       * @throws For corrupt JSON or invalid measurements.
       */
      get ranges() {
        if (last?.text !== encoded) {
          last = {
            text: encoded,
            ranges: rangeList.parse(JSON.parse(encoded)),
          }
        }
        return last.ranges
      },
    }
    originals.set(decoded, entry)
    return decoded
  }
}
/**
 * Share a single interval reader across validated blocks.
 * @returns A schema for each ordered group of commits.
 */
function blockSchema() {
  const packedFile = packedSchema.transform(fileReader())
  return z.object({
    offset: z.int().nonnegative(),
    rows: z
      .array(commit.extend({ files: z.array(packedFile) }))
      .min(1)
      .max(100),
  })
}

/**
 * Escape the script delimiter even in titles, paths and other user input.
 * @param value - Report header or block.
 * @returns Safe inline JSON text.
 * @throws For values that cannot be serialized.
 */
function json(value: object) {
  return JSON.stringify(value).replaceAll('<', '\\u003c')
}

/**
 * Keep small reports compatible and split large histories at commit boundaries.
 * @param report - Repository snapshot or portfolio.
 * @returns Header followed by inert data scripts, all inside the original HTML file.
 * @throws If report data cannot be serialized.
 */
export function encodeSnapshot(report: Report | Portfolio) {
  if (!('commits' in report)) return json(report)
  const { commits } = report
  if (
    commits.length < 500 &&
    !commits.some(
      (c) =>
        c.files.length > 1000 || c.files.some((f) => f.ranges.length > 1000),
    )
  )
    return json(report)
  const parts = [
    json({
      ...report,
      commits: [],
      history: { version: 1, count: commits.length },
    }),
  ]
  for (let offset = 0; offset < commits.length;) {
    const rows = []
    let files = 0
    for (const c of commits.slice(offset, offset + 100)) {
      if (rows.length && files + c.files.length > 1000) break
      files += c.files.length
      rows.push({
        ...c,
        files: c.files.map((f) =>
          f.ranges.length > 20 ? { ...f, ranges: JSON.stringify(f.ranges) } : f,
        ),
      })
    }
    parts.push(json({ offset, rows }))
    offset += rows.length
  }
  return parts.join('</script><script type="application/json" data-history>')
}

/**
 * Validate one block at a time, releasing temporary JSON objects between reads.
 * @param raw - Parsed script header, including the declared commit count.
 * @param blocks - Ordered unparsed blocks, consumed once.
 * @param progress - Optional yield point for browser rendering between blocks.
 * @returns The complete validated repository index, with deferred large hunk lists.
 * @throws For invalid data, missing, reordered, duplicated or truncated blocks.
 */
export async function readHistory(
  raw: unknown,
  blocks: Iterable<string>,
  progress?: (loaded: number, total: number) => Promise<void> | void,
): Promise<Report> {
  const { history, ...metadata } = header.parse(raw)
  const commits: Commit[] = []
  const schema = blockSchema()
  for (const text of blocks) {
    const { offset, rows } = schema.parse(JSON.parse(text))
    if (offset !== commits.length) throw Error('Unexpected history offset')
    commits.push(...rows)
    await progress?.(commits.length, history.count)
  }
  if (commits.length !== history.count) throw Error('Incomplete history')
  return { ...metadata, commits }
}
