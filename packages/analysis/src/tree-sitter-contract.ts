/** @file Read JSDoc contracts from tree-sitter nodes with the same rules as the Babel contract. */

import type { Node } from 'web-tree-sitter'
import type { DocumentationMode, SyntaxRole } from '@commit-fit/domain'
import type { FunctionContract } from './structure.js'

const modifiers = new Set([
  'accessibility_modifier',
  'override_modifier',
  'readonly',
])

/**
 * Read a node's parent, skipping parentheses that Babel would drop.
 * @param node - Syntax node.
 * @returns The nearest ancestor that is not a parenthesized expression.
 */
export function parentOf(node: Node) {
  let parent = node.parent
  while (parent?.type === 'parenthesized_expression') parent = parent.parent
  return parent
}

/**
 * Read the type of a node's parent, skipping parentheses.
 * @param node - Syntax node.
 * @returns The parent's node type, or undefined at the root.
 */
export function parentType(node: Node) {
  return parentOf(node)?.type
}

/**
 * Report whether a member is named with a private `#name`, which Babel models
 * as a separate node type that the documentation policy skips.
 * @param member - Method or class field.
 * @returns True for private members.
 */
function isPrivate(member: Node) {
  return (
    member.childForFieldName('name')?.type === 'private_property_identifier'
  )
}

/**
 * Find the closest sibling before a node, skipping decorators.
 * @param owner - Callable or declaring statement.
 * @returns The preceding node, or null at the start of its parent.
 */
function leadingSibling(owner: Node) {
  let sibling = owner.previousSibling
  while (sibling?.type === 'decorator') sibling = sibling.previousSibling
  return sibling
}

/**
 * Tell a JSDoc block from ordinary comments and other nodes.
 * @param node - Candidate node, when there is one.
 * @returns True for a comment that opens with `/**`.
 */
function isJsDoc(node: Node | null): node is Node {
  return node?.type === 'comment' && node.text.startsWith('/**')
}

/**
 * Read the closest JSDoc block before a node, skipping decorators.
 * @param owner - Callable or declaring statement.
 * @returns Normalized JSDoc text, excluding file headers and ordinary comments.
 */
function description(owner: Node) {
  const comment = leadingSibling(owner)
  if (!isJsDoc(comment)) return ''
  const text = comment.text
    .slice(2, -2)
    .replace(/^\s*\*\s?/gm, '')
    .trim()
  return /^@(file|fileoverview)\b/.test(text) ? '' : text
}

/**
 * Let a node carry its own documentation.
 * @param node - Declaration or object property.
 * @returns The same node.
 */
function self(node: Node) {
  return node
}

/**
 * Let a public class member carry documentation.
 * @param member - Method or class field.
 * @returns The member, or undefined when it is private.
 */
function publicMember(member: Node) {
  return isPrivate(member) ? undefined : member
}

type OwnerReader = (node: Node) => Node | undefined

/** Function node types that carry their own documentation. */
const ownOwners = new Map<string, OwnerReader>([
  ['function_declaration', self],
  ['generator_function_declaration', self],
  ['method_definition', publicMember],
])

/** Parent node types that carry the documentation of the function they hold. */
const holderOwners = new Map<string, OwnerReader>([
  ['pair', self],
  ['public_field_definition', publicMember],
])

/**
 * Choose the object or class member that holds a function.
 * @param fn - Function or arrow that is not a declaration or method.
 * @returns The documented member, or nothing for anonymous callbacks and private members.
 */
function holderOwner(fn: Node) {
  const parent = parentOf(fn)
  return parent && holderOwners.get(parent.type)?.(parent)
}

/**
 * Choose the node whose comment documents a named local helper: the
 * declaration itself, a public method, or the object or class member that
 * holds it.
 * @param fn - Function, method or arrow that is not a variable initializer.
 * @returns The documented node, or undefined for anonymous callbacks and private members.
 */
function namedOwner(fn: Node) {
  const own = ownOwners.get(fn.type)
  return own ? own(fn) : holderOwner(fn)
}

/**
 * Find the variable declarator that a function initializes.
 * @param fn - Function, method or arrow.
 * @returns The declarator, or undefined for other functions.
 */
function declaratorOf(fn: Node) {
  const parent = parentOf(fn)
  return parent?.type === 'variable_declarator' ? parent : undefined
}

/**
 * Find the statement that would export a function: the parent of its
 * variable declaration, or its own parent.
 * @param fn - Function, method or arrow.
 * @returns The candidate statement, or nothing at the root.
 */
function wrapperOf(fn: Node) {
  const declarator = declaratorOf(fn)
  return declarator ? declarator.parent?.parent : parentOf(fn)
}

/**
 * Identify a directly exported implementation.
 * @param fn - Function, method or arrow.
 * @returns The export statement, or undefined for local functions.
 */
function exportOwner(fn: Node) {
  const wrapper = wrapperOf(fn)
  return wrapper?.type === 'export_statement' ? wrapper : undefined
}

/**
 * Identify a named local helper by its variable declaration or its own name.
 * @param fn - Function, method or arrow.
 * @returns The node carrying the comment, or nothing for anonymous callbacks.
 */
function localOwner(fn: Node) {
  const declarator = declaratorOf(fn)
  return declarator ? declarator.parent : namedOwner(fn)
}

/**
 * Identify an exported implementation or a named local helper.
 * @param fn - Function, method or arrow.
 * @returns The node carrying the comment, or nothing for anonymous callbacks.
 */
function exportOrLocalOwner(fn: Node) {
  return exportOwner(fn) ?? localOwner(fn)
}

/**
 * Exclude every function from documentation.
 * @returns Undefined.
 */
function noOwner() {
  return undefined
}

/** How each documentation policy finds the node that carries the comment. */
const owners: Record<DocumentationMode, (fn: Node) => Node | null | undefined> =
  {
    off: noOwner,
    exports: exportOwner,
    named: exportOrLocalOwner,
  }

/**
 * Identify directly exported implementations and optionally named local helpers.
 * @param fn - Function, method or arrow.
 * @param mode - Selected documentation policy.
 * @returns The node carrying the comment, or nothing for excluded implementations.
 */
function owner(fn: Node, mode: DocumentationMode) {
  return owners[mode](fn)
}

/**
 * Unwrap rest syntax to the pattern it collects into.
 * @param param - One declared function input.
 * @returns The parameter's pattern, or the first node inside a rest pattern.
 */
function innerPattern(param: Node) {
  const pattern = param.childForFieldName('pattern')
  return pattern?.type === 'rest_pattern' ? pattern.namedChildren[0] : pattern
}

/**
 * Read the text of a simple identifier.
 * @param node - Candidate binding, when there is one.
 * @returns The identifier's name, or undefined for destructuring and missing nodes.
 */
function identifierText(node: Node | null | undefined) {
  return node?.type === 'identifier' ? node.text : undefined
}

/**
 * Resolve defaults and rest syntax to their underlying parameter. A
 * TypeScript parameter property, such as `private x`, has no simple name.
 * @param param - One declared function input.
 * @returns A name when the underlying binding is a simple identifier.
 */
export function bindingName(param: Node) {
  if (param.type === 'identifier') return param.text
  if (param.children.some(({ type }) => modifiers.has(type))) return undefined
  return identifierText(innerPattern(param))
}

/**
 * List the parameter names that a JSDoc block documents.
 * @param text - Normalized JSDoc text.
 * @returns Names following `@param`, without types, brackets or rest dots.
 */
function documentedNames(text: string) {
  return new Set(
    Array.from(
      text.matchAll(
        /(?:^|\s)@param\s+(?:\{[^}]*\}\s*)?\[?(?:\.\.\.)?([\w$]+)/g,
      ),
      (m) => m[1],
    ),
  )
}

/**
 * Report whether JSDoc text lacks a leading behaviour description.
 * @param text - Normalized JSDoc text.
 * @returns True for empty text and text that opens with a tag.
 */
function lacksDescription(text: string) {
  return !text || text.startsWith('@')
}

/**
 * Find the description and parameter names missing from a function's JSDoc.
 * @param text - Normalized JSDoc text.
 * @param params - Runtime parameter nodes.
 * @returns Missing description and `@param` entries.
 */
function missingEntries(text: string, params: readonly Node[]) {
  const names = documentedNames(text)
  const entries = params.flatMap((param) => {
    const name = bindingName(param)
    return name && !names.has(name) ? ['@param ' + name] : []
  })
  return new Set([
    ...(lacksDescription(text) ? ['description'] : []),
    ...entries,
  ])
}

/**
 * Report whether a node is an arrow whose body is an expression.
 * @param node - Node in the function's lexical scope.
 * @returns True for arrows such as `() => value`.
 */
function isExpressionArrow(node: Node) {
  return (
    node.type === 'arrow_function' &&
    node.childForFieldName('body')?.type !== 'statement_block'
  )
}

/**
 * Report whether a node returns a value from the current function.
 * @param node - Node in the function's lexical scope.
 * @returns True for `return value` and expression-bodied arrows.
 */
function returnsValue(node: Node) {
  if (node.type === 'return_statement')
    return node.namedChildren.some(({ type }) => type !== 'comment')
  return isExpressionArrow(node)
}

/**
 * Report whether a node throws from the current function.
 * @param node - Node in the function's lexical scope.
 * @returns True for a `throw` statement.
 */
function throwsError(node: Node) {
  return node.type === 'throw_statement'
}

/** Tags that a function needs once its body shows the matching behaviour. */
const bodyTags = [
  { entry: '@returns', documented: /@returns?\b/, applies: returnsValue },
  { entry: '@throws', documented: /@throws?\b/, applies: throwsError },
]

/**
 * Read the JSDoc of a documented node, falling back to the function itself.
 * @param target - Node carrying the comment, when the policy covers the function.
 * @param fn - Function node.
 * @returns Normalized JSDoc text, or an empty string without a target.
 */
function documentation(target: Node | null | undefined, fn: Node) {
  return target ? description(target) || description(fn) : ''
}

/**
 * Read a function's JSDoc contract as the evaluator expects it.
 * @param fn - Function node.
 * @param params - Runtime parameter nodes.
 * @param mode - Which function declarations require JSDoc.
 * @returns Observer for nested nodes and missing documentation elements.
 */
export function treeSitterContract(
  fn: Node,
  params: readonly Node[],
  mode: DocumentationMode,
): FunctionContract<Node> {
  const target = owner(fn, mode)
  const text = documentation(target, fn)
  const missing = target ? missingEntries(text, params) : new Set<string>()
  const pending = target
    ? bodyTags.filter(({ documented }) => !documented.test(text))
    : []
  return {
    /**
     * Record the need for result or error documentation in this function.
     * @param node - Node in the current lexical scope.
     */
    observe(node) {
      for (const tag of pending) if (tag.applies(node)) missing.add(tag.entry)
    },
    /**
     * Return the live missing set for documentation.
     * @param role - Captured role.
     * @returns Missing documentation elements.
     * @throws When the role is not documentation.
     */
    missing(role: SyntaxRole) {
      if (role !== 'documentation')
        throw Error(
          'The tree-sitter binding measures missing documentation only',
        )
      return missing
    },
  }
}
