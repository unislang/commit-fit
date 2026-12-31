/** @file Stream one Git patch into bounded review text, exact changed ranges and candidate signals. */
import type { ChangedFile, ChangedRange, PatchFile } from '@commit-fit/domain'
import { collectSignal, type Candidates } from './patch-signals.js'

/**
 * Read the declared symbol of an added line.
 * @param row - One added line.
 * @returns The declared name, if the line declares one.
 */
function symbolsIn(row: string) {
  const match = /\b(?:function|class|def|fn|func|interface|const)\s+(\w+)/.exec(
    row,
  )
  return match?.slice(1) ?? []
}

/** Retain the cursor only for the lifetime of one patch. */
class PatchCursor {
  readonly symbols: string[] = []
  readonly candidates: Candidates = new Map()
  private file = -1
  private header = ''
  private before = 0
  private after = 0
  private inHunk = false
  private range: ChangedRange | undefined
  private readonly lines = new Map<string, (row: string) => void>([
    [
      ' ',
      () => {
        this.context()
      },
    ],
    [
      '+',
      (row) => {
        this.added(row)
      },
    ],
    [
      '-',
      () => {
        this.removed()
      },
    ],
  ])
  /**
   * Attach the cursor to the result rows.
   * @param files - Files in patch order.
   */
  constructor(private readonly files: Pick<ChangedFile, 'path' | 'ranges'>[]) {}
  /**
   * Update hunk offsets, symbol hints and rule evidence.
   * @param row - One unified diff line without the line break.
   * @throws When a changed line has no matching file.
   */
  accept(row: string) {
    if (this.section(row) || this.hunk(row)) return
    this.body(row)
  }
  /**
   * Route a hunk line by its marker and skip anything outside a hunk.
   * @param row - One unified diff line.
   * @throws When a changed line has no matching file.
   */
  private body(row: string) {
    if (this.inHunk) this.lines.get(row.charAt(0))?.(row)
  }
  /**
   * Start the patch section of a file.
   * @param row - One unified diff line.
   * @returns Whether the line is a file header.
   */
  private section(row: string) {
    if (!row.startsWith('diff --git ')) return false
    // A type change, such as a file becoming a symlink, is one statistics
    // row but two patch sections under the same header. Without rename
    // detection, different files never share a header.
    if (row !== this.header) this.file++
    this.header = row
    this.inHunk = false
    this.range = undefined
    return true
  }
  /**
   * Start a hunk at the offsets of its header.
   * @param row - One unified diff line.
   * @returns Whether the line is a hunk header.
   */
  private hunk(row: string) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(row)
    if (!hunk) return false
    this.before = Number(hunk[1])
    this.after = Number(hunk[2])
    this.inHunk = true
    this.range = undefined
    return true
  }
  /** Advance both sides past an unchanged line and close the current range. */
  private context() {
    this.before++
    this.after++
    this.range = undefined
  }
  /**
   * Merge adjacent additions and removals into a single hunk range.
   * @returns The current file and its open range.
   * @throws When no file corresponds to this hunk.
   */
  private open() {
    const current = this.files[this.file]
    if (!current) throw Error('Unmatched patch file')
    if (!this.range) {
      this.range = {
        oldStart: this.before,
        newStart: this.after,
        added: 0,
        deleted: 0,
      }
      current.ranges.push(this.range)
    }
    return { current, range: this.range }
  }
  /**
   * Count one removed line in the open range.
   * @throws When no file corresponds to this hunk.
   */
  private removed() {
    this.open().range.deleted++
    this.before++
  }
  /**
   * Count one added line and collect its symbol hint and rule evidence.
   * @param row - One added line.
   * @throws When no file corresponds to this hunk.
   */
  private added(row: string) {
    const { current, range } = this.open()
    range.added++
    collectSignal(this.candidates, current.path, this.after++, row)
    if (this.symbols.length < 5) this.symbols.push(...symbolsIn(row))
  }
}
/** Changed line ranges, signal candidates and the bounded diff of one patch. */
export type PatchScan = {
  symbols: string[]
  candidates: Candidates
  files: Pick<ChangedFile, 'path' | 'ranges'>[]
  diff: string
}

/**
 * Track changed line ranges independently of the model context limit.
 * @param raw - File records in Git patch order.
 * @param limit - Maximum review characters before the truncation sentinel.
 * @returns A streaming line consumer and its result accessor.
 */
export function patchReader(raw: PatchFile[], limit: number) {
  const files: Pick<ChangedFile, 'path' | 'ranges'>[] = raw.map((f) => ({
    path: f.path,
    ranges: [],
  }))
  let diff = ''

  const cursor = new PatchCursor(files)
  return {
    /**
     * Record one complete line independently of model truncation.
     * @param row - Git line without its newline.
     * @throws When a changed line has no matching file.
     */
    accept: (row: string) => {
      if (diff.length <= limit)
        diff += (row + '\n').slice(0, limit + 1 - diff.length)
      cursor.accept(row)
    },
    /**
     * Read the accumulated evidence and bounded diff.
     * @returns One result in input file order.
     */
    result: (): PatchScan => ({
      symbols: cursor.symbols,
      candidates: cursor.candidates,
      files,
      diff,
    }),
  }
}
