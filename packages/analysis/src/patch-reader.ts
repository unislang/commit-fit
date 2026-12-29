/** @file Stream one Git patch into bounded review text, exact changed ranges and candidate signals. */
import type { ChangedFile, ChangedRange, PatchFile } from '@commit-fit/domain'
import { collectSignal, type Candidates } from './patch-signals.js'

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
    if (row.startsWith('diff --git ')) {
      // A type change, such as a file becoming a symlink, is one statistics
      // row but two patch sections under the same header. Without rename
      // detection, different files never share a header.
      if (row !== this.header) this.file++
      this.header = row
      this.inHunk = false
      this.range = undefined
      return
    }
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(row)
    if (hunk) {
      this.before = Number(hunk[1])
      this.after = Number(hunk[2])
      this.inHunk = true
      this.range = undefined
      return
    }
    if (!this.inHunk) return
    if (row.startsWith(' ')) {
      this.before++
      this.after++
      this.range = undefined
      return
    }
    if (!row.startsWith('+') && !row.startsWith('-')) return

    this.change(row)
  }
  /**
   * Merge adjacent additions and removals into a single hunk range.
   * @param row - One changed line.
   * @throws When no file corresponds to this hunk.
   */
  private change(row: string) {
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
    if (row.startsWith('-')) {
      this.before++
      this.range.deleted++
    } else {
      this.range.added++
      collectSignal(this.candidates, current.path, this.after++, row)
      const symbol = row.match(
        /\b(?:function|class|def|fn|func|interface|const)\s+(\w+)/,
      )?.[1]
      if (symbol && this.symbols.length < 5) this.symbols.push(symbol)
    }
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
