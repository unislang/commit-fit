/** @file Read callable signatures and JSDoc from the existing syntax traversal. */
import * as ast from '@babel/types'
import type { Settings } from '@commit-fit/domain'

type Mode = Settings['analysis']['complexity']['documentation']
export type Parents = readonly { node: ast.Node }[]

/**
 * Read the closest JSDoc attached to the implementation or its declaration.
 * @param owner - Callable or declaring statement.
 * @returns Normalized JSDoc text, excluding file headers and ordinary comments.
 */
function description(owner: ast.Node) {
  const comment = owner.leadingComments?.at(-1)
  if (comment?.type !== 'CommentBlock' || !comment.value.startsWith('*'))
    return ''
  const text = comment.value.replace(/^\s*\*\s?/gm, '').trim()
  return /^@(file|fileoverview)\b/.test(text) ? '' : text
}

/**
 * Identify directly exported implementations and optionally named local helpers.
 * @param fn - Function, method or arrow.
 * @param parents - Parser ancestry, nearest parent last.
 * @param mode - Selected documentation policy.
 * @returns The declaration carrying the comment, or undefined for excluded implementations.
 */
function owner(fn: ast.Function, parents: Parents, mode: Mode) {
  if (mode === 'off') return
  const parent = parents.at(-1)?.node
  const variable = ast.isVariableDeclarator(parent)
  const wrapper = variable ? parents.at(-3)?.node : parent
  if (
    ast.isExportNamedDeclaration(wrapper) ||
    ast.isExportDefaultDeclaration(wrapper)
  )
    return wrapper
  if (mode !== 'named') return
  if (variable) return parents.at(-2)?.node
  if (
    ast.isFunctionDeclaration(fn) ||
    ast.isObjectMethod(fn) ||
    ast.isClassMethod(fn)
  )
    return fn
  if (ast.isObjectProperty(parent) || ast.isClassProperty(parent)) return parent
  return undefined
}

/**
 * Resolve defaults and rest syntax to their underlying parameter.
 * @param param - One declared function input.
 * @returns A name when the underlying binding is a simple identifier.
 */
function bindingName(param: ast.Function['params'][number]) {
  const p = ast.isAssignmentPattern(param)
    ? param.left
    : ast.isRestElement(param)
      ? param.argument
      : param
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
 * Count runtime parameter positions and follow direct return and throw statements.
 * @param fn - Current implementation.
 * @param parents - Parser ancestry for finding JSDoc on the surrounding declaration.
 * @param mode - Direct exports, named implementations or disabled documentation checks.
 * @returns Signature size and a scope-local set of missing contract elements.
 */
export function functionContract(
  fn: ast.Function,
  parents: Parents,
  mode: Mode,
) {
  const params = runtimeParameters(fn)
  const target = owner(fn, parents, mode)
  const missing = new Set<string>()
  const text = target ? description(target) || description(fn) : ''
  if (target) {
    if (!text || text.startsWith('@')) missing.add('description')
    const names = new Set(
      Array.from(
        text.matchAll(
          /(?:^|\s)@param\s+(?:\{[^}]*\}\s*)?\[?(?:\.\.\.)?([\w$]+)/g,
        ),
        (m) => m[1],
      ),
    )
    for (const param of params) {
      const name = bindingName(param)
      if (name && !names.has(name)) missing.add('@param ' + name)
    }
  }
  /**
   * Record the need for result or error documentation only in this function.
   * @param node - Node in the current lexical scope.
   */
  function observe(node: ast.Node) {
    if (!target) return
    if (
      ((ast.isReturnStatement(node) && node.argument) ||
        (ast.isArrowFunctionExpression(node) &&
          !ast.isBlockStatement(node.body))) &&
      !/@returns?\b/.test(text)
    )
      missing.add('@returns')
    if (ast.isThrowStatement(node) && !/@throws?\b/.test(text))
      missing.add('@throws')
  }
  return { count: params.length, missing, observe }
}
