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
  for (const { path, content } of edits) {
    if (!remaining.delete(path) || (initial.get(path) ?? null) === content)
      throw Error('Expected a distinct change to an editable path')
    if (content === null) files.delete(path)
    else files.set(path, content)
  }
  return files
}
