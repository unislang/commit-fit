/** @file Limit agent file access to the in-memory trial snapshot. */

import { createTool } from '@mastra/core/tools'
import { z } from 'zod'
import type { Files } from '../../manifest.js'

/**
 * Construct read and write tools with a fixed edit allowlist.
 * @param files - Private map owned by one trial.
 * @param editable - Paths the agent may change.
 * @returns Mastra tools bound to this snapshot.
 */
export function trialFiles(files: Files, editable: readonly string[]) {
  const readFile = createTool({
    id: 'readFile',
    description: 'Read a listed UTF-8 file',
    inputSchema: z.object({ path: z.string() }),
    outputSchema: z.object({ content: z.string().nullable() }),
    /**
     * Read one file from the trial snapshot.
     * @param options - Requested path.
     * @returns The available content or a missing-file result.
     */
    execute: ({ path }) =>
      Promise.resolve({ content: files.get(path) ?? null }),
  })
  const writeFile = createTool({
    id: 'writeFile',
    description:
      'Replace or create a listed editable file with complete text, or delete it with null',
    inputSchema: z.object({
      path: z.string(),
      content: z.string().max(1000000).nullable(),
    }),
    outputSchema: z.object({ saved: z.boolean() }),
    /**
     * Update a file only when the task authorizes the path.
     * @param options - Requested path and replacement content.
     * @returns Whether the trial map was updated.
     */
    execute: ({ path, content }) => {
      if (!editable.includes(path)) return Promise.resolve({ saved: false })
      if (content === null) files.delete(path)
      else files.set(path, content)
      return Promise.resolve({ saved: true })
    },
  })
  return { readFile, writeFile }
}
