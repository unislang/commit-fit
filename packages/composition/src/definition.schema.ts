/** @file Validate workflow hierarchy, step references and field bindings. */

import { z } from 'zod'

// Paths are a single local ID and a single field. No expressions or code.
const id = z
  .string()
  .regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/)
  .refine((value) => !['constructor', 'prototype', '__proto__'].includes(value))
const reference = z.string().regex(/^[a-zA-Z][\w-]*\.[a-zA-Z][\w-]*$/)
const call = z.strictObject({
  use: id,
  as: id.optional(),
  bind: z.record(id, reference).optional(),
})
const definitionKind = z.enum(['paragraph', 'page', 'story'])
export type DefinitionKind = z.infer<typeof definitionKind>
const definition = z.strictObject({
  id,
  kind: definitionKind,
  sequence: z.array(z.union([id, call])).min(1),
  returns: z.array(id).min(1).optional(),
})
export const definitionsSchema = z.array(definition).min(1)

export type Definition = z.infer<typeof definition>
