/** @file Read callable signatures and JSDoc from the existing syntax traversal. */
import * as ast from '@babel/types'
import type { DocumentationMode } from '@commit-fit/domain'

export type Parents = readonly { node: ast.Node }[]

/**
 * Tell a JSDoc block from line comments and ordinary block comments.
 * @param comment - Comment attached to a node.
 * @returns Whether the comment is a block that opens with a second asterisk.
 */
function isJsdoc(comment: ast.Comment) {
  return comment.type === 'CommentBlock' && comment.value.startsWith('*')
}

/**
 * Read the raw text of the closest JSDoc block before a node.
 * @param owner - Callable or declaring statement.
 * @returns Comment body, or undefined when the last comment is not JSDoc.
 */
function jsdocOf(owner: ast.Node) {
  const [comment] = (owner.leadingComments ?? []).slice(-1).filter(isJsdoc)
  return comment?.value
}

/**
 * Read the closest JSDoc attached to the implementation or its declaration.
 * @param owner - Callable or declaring statement.
 * @returns Normalized JSDoc text, excluding file headers and ordinary comments.
 */
function description(owner: ast.Node) {
  const value = jsdocOf(owner)
  if (value === undefined) return ''
  const text = value.replace(/^\s*\*\s?/gm, '').trim()
  return /^@(file|fileoverview)\b/.test(text) ? '' : text
}

/**
 * Read an ancestor by its distance from the function.
 * @param parents - Parser ancestry, nearest parent last.
 * @param index - Negative position, with minus one for the direct parent.
 * @returns The ancestor node, or undefined beyond the root.
 */
function ancestor(parents: Parents, index: number) {
  return parents.at(index)?.node
}

/**
 * Find the statement that would export a function or the variable it initializes.
 * @param parents - Parser ancestry, nearest parent last.
 * @returns The parent, or the statement around a variable declaration.
 */
function declarationSite(parents: Parents) {
  const parent = ancestor(parents, -1)
  return ast.isVariableDeclarator(parent) ? ancestor(parents, -3) : parent
}

/**
 * Find the declaration that names a local implementation, when the policy asks for it.
 * @param fn - Function, method or arrow.
 * @param parents - Parser ancestry, nearest parent last.
 * @param mode - Selected documentation policy.
 * @returns The naming declaration, or undefined outside named mode.
 */
function localOwner(
  fn: ast.Function,
  parents: Parents,
  mode: DocumentationMode,
) {
  return mode === 'named' ? namedOwner(fn, parents) : undefined
}

/**
 * Find the export statement that directly declares a function.
 * @param parents - Parser ancestry, nearest parent last.
 * @returns The export declaration, or undefined for other implementations.
 */
function exportOf(parents: Parents) {
  const wrapper = declarationSite(parents)
  if (ast.isExportNamedDeclaration(wrapper)) return wrapper
  return ast.isExportDefaultDeclaration(wrapper) ? wrapper : undefined
}

/**
 * Check whether a function carries its own name as a declaration or method.
 * @param fn - Function, method or arrow.
 * @returns True for function declarations, object methods and class methods.
 */
function isNamedImplementation(fn: ast.Function) {
  return (
    ast.isFunctionDeclaration(fn) ||
    ast.isObjectMethod(fn) ||
    ast.isClassMethod(fn)
  )
}

/**
 * Find the property that names a function-valued member.
 * @param parent - Direct parent of the function.
 * @returns The object or class property, or undefined for other parents.
 */
function propertyOf(parent: ast.Node | undefined) {
  if (ast.isObjectProperty(parent)) return parent
  return ast.isClassProperty(parent) ? parent : undefined
}

/**
 * Find the declaration that names a local implementation.
 * @param fn - Function, method or arrow.
 * @param parents - Parser ancestry, nearest parent last.
 * @returns The naming declaration, or undefined for anonymous implementations.
 */
function namedOwner(fn: ast.Function, parents: Parents) {
  const parent = ancestor(parents, -1)
  if (ast.isVariableDeclarator(parent)) return ancestor(parents, -2)
  if (isNamedImplementation(fn)) return fn
  return propertyOf(parent)
}

/**
 * Identify directly exported implementations and optionally named local helpers.
 * @param fn - Function, method or arrow.
 * @param parents - Parser ancestry, nearest parent last.
 * @param mode - Selected documentation policy.
 * @returns The declaration carrying the comment, or undefined for excluded implementations.
 */
function owner(fn: ast.Function, parents: Parents, mode: DocumentationMode) {
  if (mode === 'off') return undefined
  return exportOf(parents) ?? localOwner(fn, parents, mode)
}

/**
 * Unwrap a default or rest parameter to the pattern it binds.
 * @param param - One declared function input.
 * @returns The underlying binding pattern.
 */
function bindingOf(param: ast.FunctionParameter | ast.TSParameterProperty) {
  if (ast.isAssignmentPattern(param)) return param.left
  if (ast.isRestElement(param)) return param.argument
  return param
}

/**
 * Resolve defaults and rest syntax to their underlying parameter.
 * @param param - One declared function input.
 * @returns A name when the underlying binding is a simple identifier.
 */
function bindingName(param: ast.FunctionParameter | ast.TSParameterProperty) {
  const p = bindingOf(param)
  return ast.isIdentifier(p) ? p.name : undefined
}

/**
 * List the parameters a caller passes, excluding a TypeScript `this` annotation.
 * @param fn - Function node.
 * @returns Runtime parameter nodes in declaration order.
 */
export function runtimeParameters(fn: ast.Function) {
  return fn.params.filter((p) => !ast.isIdentifier(p, { name: 'this' }))
}

/**
 * Read the JSDoc of a documented implementation, preferring its declaration.
 * @param target - Declaration carrying the comment, if documentation is required.
 * @param fn - Current implementation.
 * @returns JSDoc text, or an empty string when none is required or found.
 */
function contractText(target: ast.Node | undefined, fn: ast.Function) {
  if (!target) return ''
  return description(target) || description(fn)
}

/**
 * List the simply named parameters that the JSDoc does not describe.
 * @param text - Normalized JSDoc text.
 * @param params - Runtime parameters in declaration order.
 * @returns A missing `@param` element for each undocumented name.
 */
function undocumentedParameters(
  text: string,
  params: readonly (ast.FunctionParameter | ast.TSParameterProperty)[],
) {
  const names = new Set(
    Array.from(
      text.matchAll(
        /(?:^|\s)@param\s+(?:\{[^}]*\}\s*)?\[?(?:\.\.\.)?([\w$]+)/g,
      ),
      (m) => m[1],
    ),
  )
  return params.flatMap((param) => {
    const name = bindingName(param)
    return name && !names.has(name) ? ['@param ' + name] : []
  })
}

/**
 * List the contract elements that the signature alone shows to be missing.
 * @param text - Normalized JSDoc text.
 * @param params - Runtime parameters in declaration order.
 * @returns A missing description, then missing parameters in order.
 */
function declaredGaps(
  text: string,
  params: readonly (ast.FunctionParameter | ast.TSParameterProperty)[],
) {
  const summary = !text || text.startsWith('@') ? ['description'] : []
  return [...summary, ...undocumentedParameters(text, params)]
}

/**
 * Recognize a return statement that yields a value.
 * @param node - Node in the current lexical scope.
 * @returns Whether the node returns an argument.
 */
function returnsArgument(node: ast.Node) {
  return ast.isReturnStatement(node) && Boolean(node.argument)
}

/**
 * Recognize an arrow function whose body is its result.
 * @param node - Node in the current lexical scope.
 * @returns Whether the node is an arrow with an expression body.
 */
function isExpressionArrow(node: ast.Node) {
  return ast.isArrowFunctionExpression(node) && !ast.isBlockStatement(node.body)
}

/** Body evidence that requires a JSDoc tag, and how the tag is recognized. */
const effects: readonly {
  tag: string
  documented: RegExp
  shown: (node: ast.Node) => boolean
}[] = [
  {
    tag: '@returns',
    documented: /@returns?\b/,
    /**
     * Recognize a node that gives the function a result.
     * @param node - Node in the current lexical scope.
     * @returns Whether the node returns a value.
     */
    shown: (node) => returnsArgument(node) || isExpressionArrow(node),
  },
  {
    tag: '@throws',
    documented: /@throws?\b/,
    /**
     * Recognize a node that raises an error.
     * @param node - Node in the current lexical scope.
     * @returns Whether the node is a throw statement.
     */
    shown: (node) => ast.isThrowStatement(node),
  },
]

/**
 * Count runtime parameter positions and follow direct return and throw statements.
 * @param fn - Current implementation.
 * @param parents - Parser ancestry for finding JSDoc on the surrounding declaration.
 * @param mode - Direct exports, named implementations or disabled documentation checks.
 * @returns Signature size and a scope-local set of missing contract elements.
 */
export function functionContract(
  fn: ast.Function,
  parents: Parents,
  mode: DocumentationMode,
) {
  const params = runtimeParameters(fn)
  const target = owner(fn, parents, mode)
  const text = contractText(target, fn)
  const missing = new Set(target ? declaredGaps(text, params) : [])
  const pending = target
    ? effects.filter((effect) => !effect.documented.test(text))
    : []
  /**
   * Record the need for result or error documentation only in this function.
   * @param node - Node in the current lexical scope.
   */
  function observe(node: ast.Node) {
    for (const effect of pending)
      if (effect.shown(node)) missing.add(effect.tag)
  }
  return { count: params.length, missing, observe }
}
