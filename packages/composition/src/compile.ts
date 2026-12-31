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

type Call = {
  use: string
  as?: string | undefined
  bind?: Record<string, string> | undefined
}

/** Graph under construction for one composite and the fields produced so far. */
type Assembly = {
  readonly def: Definition
  readonly graph: ValidatableStepFlowEntry[]
  readonly sources: Source[]
  readonly used: Set<string>
  first: Contract | undefined
  last: Contract | undefined
}

/**
 * Require exactly one producer among the candidates for a field.
 * @param state - Graph under construction.
 * @param candidates - Sources that match the request.
 * @param field - Destination field.
 * @param wanted - Explicit reference or the field, for the error message.
 * @returns The only candidate.
 * @throws If no source exists or implicit wiring is ambiguous.
 */
function single(
  state: Assembly,
  candidates: readonly Source[],
  field: string,
  wanted: string,
) {
  const [source] = candidates
  if (!source) throw Error(`${state.def.id}: missing source for ${wanted}`)
  if (candidates.length > 1)
    throw Error(`${state.def.id}: ambiguous field ${field}, specify bind`)
  return source
}

/**
 * Read a field of the composite's own input as a source.
 * @param first - Input contract of the composite.
 * @param field - Destination field.
 * @returns Source bound to the initial data, or undefined when absent.
 */
function initial(first: Contract, field: string) {
  const schema = first.properties[field]
  return schema
    ? {
        step: '',
        path: field,
        schema,
        required: first.required.includes(field),
      }
    : undefined
}

/**
 * Find the producer of a field by name, falling back to the composite's input.
 * @param state - Graph under construction.
 * @param first - Input contract of the composite.
 * @param field - Destination field.
 * @returns Resolved field origin.
 */
function inferred(state: Assembly, first: Contract, field: string): Source {
  const candidates = state.sources.filter(({ path }) => path === field)
  const input = initial(first, field)
  if (candidates.length === 0 && input) return input
  return single(state, candidates, field, field)
}

/**
 * Find a unique source for a requested field.
 * @param state - Graph under construction.
 * @param first - Input contract of the composite.
 * @param field - Destination field.
 * @param reference - Optional explicit source reference.
 * @returns Resolved field origin.
 */
function resolve(
  state: Assembly,
  first: Contract,
  field: string,
  reference?: string,
) {
  if (!reference) return inferred(state, first, field)
  const candidates = state.sources.filter(
    ({ step, path }) => step + '.' + path === reference,
  )
  return single(state, candidates, field, reference)
}

/**
 * Append the field projection for a graph call.
 * @param state - Graph under construction.
 * @param id - Call identifier.
 * @param bindings - Resolved sources for its inputs.
 */
function map(state: Assembly, id: string, bindings: Map<string, Source>) {
  const config = Object.fromEntries(
    [...bindings].map(([key, { step, path }]) => [
      key,
      step ? { step, path } : { initData: true, path },
    ]),
  )
  state.graph.push({ type: 'mapping', id, mapConfig: JSON.stringify(config) })
}

/**
 * Find a block declared earlier that this kind of composite may contain.
 * @param def - Validated workflow specification.
 * @param catalog - Available words and composites.
 * @param use - Catalog key of the called block.
 * @returns The called block.
 * @throws For unknown or forward references and incompatible nesting.
 */
function blockFor(def: Definition, catalog: Map<string, Block>, use: string) {
  const block = catalog.get(use)
  if (!block) throw Error(`${def.id}: unknown or forward reference ${use}`)
  if (!allowed[def.kind].includes(block.kind))
    throw Error(`${def.kind} cannot contain ${block.kind}`)
  return block
}

/**
 * Reserve a call identifier within the composite.
 * @param state - Graph under construction.
 * @param id - Call identifier.
 * @throws When an earlier call already uses the identifier.
 */
function claim(state: Assembly, id: string) {
  if (state.used.has(id)) throw Error(`Duplicate call ${id}, specify as`)
  state.used.add(id)
}

/**
 * Check whether the composite's input or an earlier call provides a field.
 * @param state - Graph under construction.
 * @param first - Input contract of the composite.
 * @param field - Input field of the call.
 * @returns Whether a source with the field's name exists.
 */
function available(state: Assembly, first: Contract, field: string) {
  return (
    Object.hasOwn(first.properties, field) ||
    state.sources.some((s) => s.path === field)
  )
}

/**
 * Reject explicit bindings to fields the call does not accept.
 * @param bind - Explicit source reference for each bound input.
 * @param inputSchema - Input contract of the call.
 * @throws For a binding target that the call does not accept.
 */
function assertTargets(bind: Record<string, string>, inputSchema: Contract) {
  for (const key of Object.keys(bind))
    if (!Object.hasOwn(inputSchema.properties, key))
      throw Error('Unknown binding target ' + key)
}

/**
 * Accept a bare block name as a call without alias or bindings.
 * @param item - Sequence entry.
 * @returns Call naming the block to use.
 */
function normalize(item: string | Call): Call {
  return typeof item === 'string' ? { use: item } : item
}

/**
 * Decide whether a call input must be wired.
 * Optional inputs without a reference or an available producer stay unbound.
 * @param state - Graph under construction.
 * @param first - Input contract of the composite.
 * @param inputSchema - Input contract of the call.
 * @param field - Input field of the call.
 * @param reference - Optional explicit source reference.
 * @returns Whether the field is referenced, required or has a producer.
 */
function wired(
  state: Assembly,
  first: Contract,
  inputSchema: Contract,
  field: string,
  reference: string | undefined,
) {
  return (
    Boolean(reference) ||
    inputSchema.required.includes(field) ||
    available(state, first, field)
  )
}

/**
 * Resolve the source of a call input and reject an optional source for a required input.
 * @param state - Graph under construction.
 * @param first - Input contract of the composite.
 * @param inputSchema - Input contract of the call.
 * @param field - Input field of the call.
 * @param reference - Optional explicit source reference.
 * @returns Resolved field origin.
 * @throws When a required input would read an optional source.
 */
function sourceFor(
  state: Assembly,
  first: Contract,
  inputSchema: Contract,
  field: string,
  reference: string | undefined,
) {
  const source = resolve(state, first, field, reference)
  if (inputSchema.required.includes(field) && !source.required)
    throw Error('Optional source for required field ' + field)
  return source
}

/**
 * Resolve every wired input of a call that follows the first one.
 * @param state - Graph under construction.
 * @param first - Input contract of the composite.
 * @param call - Called block with optional explicit bindings.
 * @param inputSchema - Input contract of the call.
 * @returns Resolved sources keyed by input field.
 */
function bindings(
  state: Assembly,
  first: Contract,
  call: Call,
  inputSchema: Contract,
) {
  const bind = call.bind ?? {}
  assertTargets(bind, inputSchema)
  return new Map(
    Object.keys(inputSchema.properties)
      .filter((field) => wired(state, first, inputSchema, field, bind[field]))
      .map((field) => [
        field,
        sourceFor(state, first, inputSchema, field, bind[field]),
      ]),
  )
}

/**
 * Take the first call's inputs as the composite's inputs, or wire a later call.
 * @param state - Graph under construction.
 * @param call - Called block with optional explicit bindings.
 * @param id - Call identifier.
 * @param inputSchema - Input contract of the call.
 * @throws When the first call tries to bind its inputs.
 */
function connect(
  state: Assembly,
  call: Call,
  id: string,
  inputSchema: Contract,
) {
  if (state.first) {
    map(state, '_bind_' + id, bindings(state, state.first, call, inputSchema))
    return
  }
  if (call.bind) throw Error('First call defines the inputs and cannot bind')
  state.first = inputSchema
}

/**
 * Validate one call, wire its inputs and publish its outputs as sources.
 * @param state - Graph under construction.
 * @param catalog - Available words and composites.
 * @param call - Called block with optional alias and bindings.
 */
function addCall(state: Assembly, catalog: Map<string, Block>, call: Call) {
  const block = blockFor(state.def, catalog, call.use)
  const id = call.as ?? call.use
  claim(state, id)
  const { inputSchema, outputSchema } = block
  connect(state, call, id, inputSchema)
  state.graph.push({ type: 'workflow', id, workflowId: call.use })
  for (const [path, schema] of Object.entries(outputSchema.properties))
    state.sources.push({
      step: id,
      path,
      schema,
      required: outputSchema.required.includes(path),
    })
  state.last = outputSchema
}

/**
 * Project the selected fields as the composite's output.
 * @param state - Graph under construction.
 * @param first - Input contract of the composite.
 * @param returns - Fields to return.
 * @returns Output contract of the selected fields.
 */
function project(
  state: Assembly,
  first: Contract,
  returns: readonly string[],
): Contract {
  const selected = new Map(
    returns.map((key) => [key, resolve(state, first, key)]),
  )
  map(state, '_return', selected)
  return {
    type: 'object',
    properties: Object.fromEntries(
      [...selected].map(([key, source]) => [key, source.schema]),
    ),
    required: [...selected]
      .filter(([, source]) => source.required)
      .map(([key]) => key),
    additionalProperties: false,
  }
}

/**
 * Read the contracts at both ends of a completed sequence.
 * @param state - Graph under construction.
 * @returns Input contract of the first call and output contract of the last.
 * @throws For a sequence without calls.
 */
function boundaries(state: Assembly) {
  const { first, last } = state
  if (!first || !last) throw Error('Empty sequence')
  return { first, last }
}

/**
 * Resolve a composite against blocks declared earlier in the catalog.
 * @param def - Validated workflow specification.
 * @param catalog - Available words and composites.
 * @returns Compiled graph with input and output contracts.
 */
function compileOne(def: Definition, catalog: Map<string, Block>) {
  const state: Assembly = {
    def,
    graph: [],
    sources: [],
    used: new Set(),
    first: undefined,
    last: undefined,
  }
  for (const item of def.sequence) addCall(state, catalog, normalize(item))
  const { first, last } = boundaries(state)
  const outputSchema = def.returns ? project(state, first, def.returns) : last
  return { id: def.id, inputSchema: first, outputSchema, graph: state.graph }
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
