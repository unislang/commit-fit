/** @file Validate language-neutral structural pattern definitions as nested node queries. */

import { z } from 'zod'

/**
 * Syntax roles shared by every language. A binding maps each role to the node
 * types of one parser, such as Babel `ForStatement` or tree-sitter `for_statement`.
 * A `branch` continues a conditional chain, such as `else if` or `elif`: it
 * belongs to the chain's first conditional and adds no conditional depth.
 */
export const syntaxRoles = [
  'function',
  'parameter',
  'loop',
  'conditional',
  'branch',
  'switch',
  'case',
  'documentation',
] as const
export const syntaxRoleSchema = z.enum(syntaxRoles)
export type SyntaxRole = z.infer<typeof syntaxRoleSchema>

/** Parser node type names for each role that the parser represents as a node. */
export type SyntaxBinding = Partial<Record<SyntaxRole, readonly string[]>>

/**
 * Where a parser places a child role that is not a direct child of its owner:
 * inside a wrapper node, such as a parameter list, or as the sibling just
 * before the owner, such as a leading comment.
 */
export type ChildPlacement =
  { readonly via: string } | { readonly preceding: true }

/** Placement of each child role that a parser does not nest directly. */
export type SyntaxLayout = Partial<Record<SyntaxRole, ChildPlacement>>

const capture = z.string().regex(/^[a-z][a-z0-9_]*$/u)

/**
 * A node in a pattern query, shaped like a tree-sitter query. A child with no
 * quantifier or `+` must be present for the parent to match. `?` and `*`
 * children are optional and exist to be captured and measured.
 */
export type NodeQuery = {
  role: SyntaxRole
  capture?: string | undefined
  quantifier?: '?' | '*' | '+' | undefined
  children?: NodeQuery[] | undefined
}

/** Validate a node query and its children recursively. */
export const nodeQuerySchema: z.ZodType<NodeQuery> = z.object({
  role: z.enum(syntaxRoles),
  capture: capture.optional(),
  quantifier: z.enum(['?', '*', '+']).optional(),
  /** Direct children of this node.
   * @returns Optional list of child queries.
   */
  get children() {
    return z.array(nodeQuerySchema).optional()
  },
})

/**
 * Reduce a captured node to one number per enclosing function.
 * - `span`: source lines of the captured root node.
 * - `depth`: nesting level of the captured root role within its function.
 * - `count`: direct children of the root that match the captured child.
 * - `missing`: contract elements of the optional captured child that are absent.
 */
export const measureSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('span'), capture, unit: z.literal('lines') }),
  z.object({ kind: z.literal('depth'), capture }),
  z.object({ kind: z.literal('count'), capture }),
  z.object({ kind: z.literal('missing'), capture }),
])
export type Measure = z.infer<typeof measureSchema>
/** The ways a measure reduces a capture to a number. */
export type MeasureKind = 'span' | 'depth' | 'count' | 'missing'

const placement = {
  span: 'root',
  depth: 'root',
  count: 'child',
  missing: 'child',
} as const satisfies Record<MeasureKind, 'root' | 'child'>

/**
 * Find where a capture name sits in a query.
 * @param query - Root node query.
 * @param name - Capture name from a measure.
 * @returns The captured node and whether it is the root or a direct child.
 */
export function locateCapture(query: NodeQuery, name: string) {
  if (query.capture === name) return { node: query, at: 'root' as const }
  const child = capturedChild(query, name)
  return child ? { node: child, at: 'child' as const } : undefined
}

/**
 * Find the direct child that carries a capture name.
 * @param query - Root node query.
 * @param name - Capture name from a measure.
 * @returns The capturing child, or undefined when no child has the name.
 */
function capturedChild(query: NodeQuery, name: string) {
  const children = query.children ?? []
  return children.find((c) => c.capture === name)
}

/**
 * Report a measure of absent elements whose capture is always present.
 * @param measure - Measure taken at the capture.
 * @param node - Captured node.
 * @returns Whether a missing measure reads a capture that is not optional.
 */
function needsOptional(measure: Measure, node: NodeQuery) {
  return measure.kind === 'missing' && node.quantifier !== '?'
}

/**
 * Check that a capture sits where its measure reads it and is optional when
 * the measure counts what is absent.
 * @param measure - Measure taken at the capture.
 * @param found - Captured node and its position in the query.
 * @returns A description of the mismatch, or undefined for a valid capture.
 */
function captureProblem(
  measure: Measure,
  found: NonNullable<ReturnType<typeof locateCapture>>,
) {
  const expected = placement[measure.kind]
  if (found.at !== expected)
    return 'A ' + measure.kind + ' measure needs a ' + expected + ' capture'
  return needsOptional(measure, found.node)
    ? 'A missing measure needs an optional (?) capture'
    : undefined
}

/**
 * Resolve the node that a measure captures, checking where the capture sits.
 * @param signature - Query and measure to check.
 * @returns The captured node, or a description of why the capture is invalid.
 */
export function resolveCapture(signature: {
  query: NodeQuery
  measure: Measure
}): { node: NodeQuery } | { problem: string } {
  const { query, measure } = signature
  const found = locateCapture(query, measure.capture)
  if (!found) return { problem: 'Unknown capture @' + measure.capture }
  const problem = captureProblem(measure, found)
  return problem === undefined ? { node: found.node } : { problem }
}

/** A query plus the measure taken at each match. */
export const signatureSchema = z
  .object({ query: nodeQuerySchema, measure: measureSchema })
  .superRefine((signature, context) => {
    const resolved = resolveCapture(signature)
    if ('problem' in resolved)
      context.addIssue({ code: 'custom', message: resolved.problem })
  })
export type Signature = z.infer<typeof signatureSchema>

/** Complexity settings that a threshold may read. */
export const thresholdSettings = [
  'longMethodLines',
  'maxParameters',
  'switchCases',
  'nestedConditions',
  'cascadeBranches',
] as const

/** Fixed value, or a configured setting plus an optional offset. */
export const thresholdSchema = z.union([
  z.object({ value: z.int().positive() }),
  z.object({
    setting: z.enum(thresholdSettings),
    offset: z.int().optional(),
  }),
])
export type Threshold = z.infer<typeof thresholdSchema>

const text = z.string().min(1)

/** The reader-facing text of a pattern in one language. */
export const patternTextSchema = z.object({
  summary: text,
  hint: text,
  advice: text,
  metric: text.optional(),
  review: text.optional(),
})
export type PatternText = z.infer<typeof patternTextSchema>

/** Optional text fields that a translation must provide exactly when English does. */
const optionalText = ['metric', 'review'] as const

/** One structural pattern: what it matches, when it reports and how to address it. */
export const patternSchema = z
  .object({
    summary: text,
    signature: signatureSchema,
    threshold: thresholdSchema,
    /** Why the threshold sits where it does, for reviewers of a contribution. */
    rationale: text,
    remediation: z.object({ hint: text, advice: text }),
    /** Label for a before and after chart of the measurement. */
    metric: text.optional(),
    /** Reviewer guidance that replaces the default priority rationale. */
    review: text.optional(),
    /** The same text in each supported language other than English. */
    translations: z.object({ es: patternTextSchema }),
  })
  .superRefine((pattern, context) => {
    for (const field of optionalText)
      if (
        (pattern[field] === undefined) !==
        (pattern.translations.es[field] === undefined)
      )
        context.addIssue({
          code: 'custom',
          path: ['translations', 'es', field],
          message: 'Translate ' + field + ' exactly when English has it',
        })
  })
export type Pattern = z.infer<typeof patternSchema>
