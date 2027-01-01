/** @file Read operator-supplied JSON documents that an editor may have saved with a byte order mark. */

import { readFileSync } from 'node:fs'

/**
 * Decode a UTF-8 JSON document with an optional byte order mark.
 * @param file - JSON document path.
 * @returns Unvalidated JSON data.
 * @throws If the file is unreadable or malformed.
 */
export function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
}
