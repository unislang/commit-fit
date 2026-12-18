/** @file Produce opaque keys for local repository, analysis and transport state. */

import { createHash } from 'node:crypto'

/**
 * Hash a JSON representation for local checkpoint lookup.
 * @param input - Serializable identity or policy fields.
 * @returns A 128-bit hexadecimal prefix of SHA-256.
 * @throws For unsupported or circular values.
 */
export function fingerprint(input: unknown) {
  return createHash('sha256')
    .update(JSON.stringify(input))
    .digest('hex')
    .slice(0, 32)
}
