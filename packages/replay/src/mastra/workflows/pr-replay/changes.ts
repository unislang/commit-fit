/** @file Apply an agent edit set to a fresh copy of the task snapshot. */

import { z } from 'zod'

const edit = z.strictObject({
  path: z.string().min(1),
  content: z.string().nullable(),
})
export type Edit = z.infer<typeof edit>
export const editInputsSchema = z.strictObject({ edits: z.array(edit) })
export type Edits = Edit[]

/**
 * Reserve an edit's path and check that the edit changes the file.
 * @param initial - Starting file map.
 * @param remaining - Editable paths not yet used by an earlier edit.
 * @param change - Proposed replacement.
 * @returns Whether the path was still available and its content differs.
 */
function claims(
  initial: ReadonlyMap<string, string>,
  remaining: Set<string>,
  change: Edit,
) {
  return (
    remaining.delete(change.path) &&
    (initial.get(change.path) ?? null) !== change.content
  )
}

/**
 * Replace, create or delete the file named by an edit.
 * @param files - Trial snapshot under construction.
 * @param change - Validated replacement.
 */
function store(files: Map<string, string>, change: Edit) {
  if (change.content === null) files.delete(change.path)
  else files.set(change.path, change.content)
}

/**
 * Validate every proposed path before returning the reconstructed solution.
 * @param initial - Starting file map.
 * @param editable - Allowed edit paths.
 * @param edits - Proposed replacements.
 * @returns Independent trial snapshot.
 * @throws When an edit violates the task contract.
 */
export function applyEdits(
  initial: ReadonlyMap<string, string>,
  editable: readonly string[],
  edits: Edits,
) {
  const files = new Map(initial)
  const remaining = new Set(editable)
  for (const change of edits) {
    if (!claims(initial, remaining, change))
      throw Error('Expected a distinct change to an editable path')
    store(files, change)
  }
  return files
}
