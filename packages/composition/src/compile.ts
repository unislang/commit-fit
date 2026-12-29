/** @file Compile ordered step and workflow definitions into validated Mastra graphs. */

import type {
  DynamicWorkflowGraph,
  ValidatableStepFlowEntry,
} from '@mastra/core/workflows'
import {
  definitionsSchema,
  type Definition,
  type DefinitionKind,
} from './definition.schema.js'
import type { Contract, Word } from './word.js'

type BlockKind = DefinitionKind | 'word'

interface Block {
  kind: BlockKind
  inputSchema: Contract
  outputSchema: Contract
}

const allowed: Record<DefinitionKind, readonly BlockKind[]> = {
  paragraph: ['word'],
  page: ['word', 'paragraph', 'page'],
  story: ['page', 'story'],
}

type Source = {
  step: string
  path: string
  schema: Record<string, unknown>
  required: boolean
}

/**
 * Resolve a composite against blocks declared earlier in the catalog.
 * @param def - Validated workflow specification.
 * @param catalog - Available words and composites.
 * @returns Compiled graph with input and output contracts.
 * @throws For incompatible nesting, unresolved bindings or invalid sequences.
 */
function compileOne(def: Definition, catalog: Map<string, Block>) {
  const graph: ValidatableStepFlowEntry[] = []
  const sources: Source[] = []
  const used = new Set<string>()
  let first: Contract | undefined
  let last: Contract | undefined
  /**
   * Find a unique source for a requested field.
   * @param field - Destination field.
   * @param reference - Optional explicit source reference.
   * @returns Resolved field origin.
   * @throws If no source exists or implicit wiring is ambiguous.
   */
  function resolve(field: string, reference?: string) {
    const candidates = sources.filter(({ step, path }) =>
      reference ? step + '.' + path === reference : path === field,
    )
    const input = first?.properties[field]
    if (!reference && candidates.length === 0 && input && first)
      return {
        step: '',
        path: field,
        schema: input,
        required: first.required.includes(field),
      }
    const [source] = candidates
    if (!source)
      throw Error(`${def.id}: missing source for ${reference ?? field}`)
    if (candidates.length > 1)
      throw Error(`${def.id}: ambiguous field ${field}, specify bind`)
    return source
  }
  /**
   * Append the field projection for a graph call.
   * @param id - Call identifier.
   * @param bindings - Resolved sources for its inputs.
   */
  function map(id: string, bindings: Map<string, Source>) {
    const config = Object.fromEntries(
      [...bindings].map(([key, { step, path }]) => [
        key,
        step ? { step, path } : { initData: true, path },
      ]),
    )
    graph.push({ type: 'mapping', id, mapConfig: JSON.stringify(config) })
  }
  for (const item of def.sequence) {
    const call = typeof item === 'string' ? { use: item } : item
    const block = catalog.get(call.use)
    const id = call.as ?? call.use
    if (!block)
      throw Error(`${def.id}: unknown or forward reference ${call.use}`)
    if (!allowed[def.kind].includes(block.kind))
      throw Error(`${def.kind} cannot contain ${block.kind}`)
    if (used.has(id)) throw Error(`Duplicate call ${id}, specify as`)
    used.add(id)
    const { inputSchema, outputSchema } = block
    if (!first) {
      if (call.bind)
        throw Error('First call defines the inputs and cannot bind')
      first = inputSchema
    } else {
      const bindings = new Map<string, Source>()
      for (const key of Object.keys(call.bind ?? {}))
        if (!Object.hasOwn(inputSchema.properties, key))
          throw Error('Unknown binding target ' + key)
      for (const field of Object.keys(inputSchema.properties)) {
        const reference = call.bind?.[field]
        if (
          !reference &&
          !inputSchema.required.includes(field) &&
          !Object.hasOwn(first.properties, field) &&
          !sources.some((s) => s.path === field)
        )
          continue
        const source = resolve(field, reference)
        if (inputSchema.required.includes(field) && !source.required)
          throw Error('Optional source for required field ' + field)
        bindings.set(field, source)
      }
      map('_bind_' + id, bindings)
    }
    graph.push({ type: 'workflow', id, workflowId: call.use })
    for (const [path, schema] of Object.entries(outputSchema.properties))
      sources.push({
        step: id,
        path,
        schema,
        required: outputSchema.required.includes(path),
      })
    last = outputSchema
  }
  if (!first || !last) throw Error('Empty sequence')
  if (def.returns) {
    const bindings = new Map(def.returns.map((key) => [key, resolve(key)]))
    map('_return', bindings)
    last = {
      type: 'object',
      properties: Object.fromEntries(
        [...bindings].map(([key, source]) => [key, source.schema]),
      ),
      required: [...bindings]
        .filter(([, source]) => source.required)
        .map(([key]) => key),
      additionalProperties: false,
    }
  }
  return { id: def.id, inputSchema: first, outputSchema: last, graph }
}

/**
 * Validate and compile definitions in declaration order.
 * @param words - Registered step adapters.
 * @param definitions - Untrusted composition definitions.
 * @returns Compiled composites ready for registration.
 * @throws For invalid definitions, duplicate IDs or incompatible wiring.
 */
export function compile(
  words: readonly Word[],
  definitions: unknown,
): DynamicWorkflowGraph[] {
  const catalog = new Map<string, Block>()
  /**
   * Add a uniquely named block to this compilation.
   * @param id - Catalog key.
   * @param block - Block to register.
   * @throws For a repeated key.
   */
  function declare(id: string, block: Block) {
    if (catalog.has(id)) throw Error('Duplicate block ' + id)
    catalog.set(id, block)
  }
  for (const entry of words) declare(entry.id, { ...entry, kind: 'word' })
  return definitionsSchema.parse(definitions).map((def) => {
    const compiled = compileOne(def, catalog)
    declare(def.id, { ...compiled, kind: def.kind })
    return compiled
  })
}
