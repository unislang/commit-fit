/** @file Enforce documentation coverage across authored TypeScript and its domain folders. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, extname } from 'node:path'
import ts from 'typescript'

describe('documentation.ts', () => {
  const authored = /\.(?:[cm]?[jt]s|[jt]sx)$/
  const domains = new Set<string>()

  /**
   * Collect maintained TypeScript files and the domain directories that own them.
   * @param root - Workspace subtree to inventory.
   * @returns Paths of implementation, tool and test modules.
   * @throws If a source directory cannot be read.
   */
  function collect(root: string): string[] {
    domains.add(root)
    return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
      const path = join(root, entry.name)
      if (entry.isDirectory()) return subtree(entry.name, path)
      return isAuthored(entry.name) ? [path] : []
    })
  }

  /**
   * Descend into a source directory, leaving generated and installed output aside.
   * @param name - Directory name.
   * @param path - Directory path.
   * @returns Maintained files beneath the directory.
   * @throws If the directory cannot be read.
   */
  function subtree(name: string, path: string) {
    return ['dist', 'coverage', 'node_modules'].includes(name)
      ? []
      : collect(path)
  }

  /**
   * Tell hand-written modules from declaration files and other content.
   * @param name - File name.
   * @returns Whether the file is JavaScript or TypeScript source.
   */
  function isAuthored(name: string) {
    return authored.test(name) && !name.endsWith('.d.ts')
  }

  const files = [
    ...['.github', 'apps', 'docs', 'examples', 'packages', 'scripts'].flatMap(
      collect,
    ),
    ...readdirSync('.').filter((name) => authored.test(name)),
  ]

  type Implementation =
    | ts.FunctionDeclaration
    | ts.ConstructorDeclaration
    | ts.MethodDeclaration
    | ts.GetAccessorDeclaration
    | ts.SetAccessorDeclaration
    | ts.FunctionExpression
    | ts.ArrowFunction

  /**
   * Identify direct throws and returned values without inheriting nested callbacks’ contracts.
   * @param fn - Function being documented.
   * @returns Whether a result and explicit error description are required.
   */
  function requirements(fn: Implementation) {
    if (!fn.body || !ts.isBlock(fn.body))
      return { returns: true, throws: false }
    const nodes = ownNodes(fn.body)
    return {
      returns: nodes.some(
        (node) => ts.isReturnStatement(node) && Boolean(node.expression),
      ),
      throws: nodes.some((node) => ts.isThrowStatement(node)),
    }
  }

  /**
   * List the nodes of the current lexical function, stopping at nested functions.
   * @param node - Syntax node reached during traversal.
   * @returns The node and its descendants outside nested functions.
   */
  function ownNodes(node: ts.Node): ts.Node[] {
    if (ts.isFunctionLike(node)) return []
    const nodes = [node]
    ts.forEachChild(node, (child) => {
      nodes.push(...ownNodes(child))
    })
    return nodes
  }

  /**
   * Find the JSDoc block closest to a declaration.
   * @param node - Declaration that may carry documentation.
   * @returns The nearest JSDoc, if any.
   */
  function nearestDoc(node: ts.Node) {
    return ts.getJSDocCommentsAndTags(node).filter(ts.isJSDoc).at(-1)
  }

  /**
   * Tell a JSDoc block with a description from a missing or empty one.
   * @param doc - Nearest JSDoc, if any.
   * @returns Whether the block describes its declaration.
   */
  function described(doc: ts.JSDoc | undefined): doc is ts.JSDoc {
    return Boolean(doc?.comment)
  }

  /**
   * Compare a parameter that has a plain name with its documented name.
   * @param parameter - Declared parameter.
   * @param name - Name in the JSDoc tag at the same position.
   * @returns Whether the tag names another parameter.
   */
  function misnamed(parameter: ts.ParameterDeclaration, name?: string) {
    return ts.isIdentifier(parameter.name) && parameter.name.text !== name
  }

  /**
   * Check one parameter against the JSDoc tag at the same position.
   * @param parameter - Declared parameter.
   * @param tag - Tag at the same position, if any.
   * @param name - Name in that tag.
   * @returns Whether the description is missing or belongs to another name.
   */
  function undocumented(
    parameter: ts.ParameterDeclaration,
    tag: ts.JSDocParameterTag | undefined,
    name: string | undefined,
  ) {
    return !tag?.comment || misnamed(parameter, name)
  }

  /**
   * List duplicate, stale and miscounted parameter tags in reporting order.
   * @param tags - Tags of the nearest JSDoc.
   * @param fn - Named implementation with its parameters.
   * @param source - Module that contains the declaration.
   * @returns Gap labels without their location.
   */
  function parameterGaps(
    tags: readonly ts.JSDocTag[],
    fn: Implementation,
    source: ts.SourceFile,
  ) {
    const parameters = tags.filter(ts.isJSDocParameterTag)
    const names = parameters.map((tag) => tag.name.getText(source))
    const duplicate =
      new Set(names).size !== names.length ? ['duplicate @param'] : []
    const stale = fn.parameters
      .filter((p, index) => undocumented(p, parameters[index], names[index]))
      .map((p) => `@param ${p.name.getText(source)}`)
    const count =
      parameters.length !== fn.parameters.length ? ['parameter count'] : []
    return [...duplicate, ...stale, ...count]
  }

  /**
   * List the result and error descriptions that the implementation requires.
   * @param tags - Tags of the nearest JSDoc.
   * @param fn - Named implementation with its body.
   * @returns Gap labels without their location.
   */
  function outcomeGaps(tags: readonly ts.JSDocTag[], fn: Implementation) {
    const { returns, throws } = requirements(fn)
    const contracts = [
      { needed: returns, label: '@returns', matches: ts.isJSDocReturnTag },
      { needed: throws, label: '@throws', matches: ts.isJSDocThrowsTag },
    ]
    return contracts
      .filter(
        (contract) =>
          contract.needed &&
          !tags.some((tag) => contract.matches(tag) && tag.comment),
      )
      .map((contract) => contract.label)
  }

  /**
   * Check a callable's parameter names and result and error contracts.
   * @param declaration - Owner of the nearest JSDoc.
   * @param fn - Named implementation with its parameters and body.
   * @param gaps - Accumulator of actionable locations.
   */
  function check(declaration: ts.Node, fn: Implementation, gaps: string[]) {
    const source = declaration.getSourceFile()
    const doc = nearestDoc(declaration)
    const line =
      source.getLineAndCharacterOfPosition(declaration.getStart()).line + 1
    const location = `${source.fileName}#${line.toString()}`
    if (!described(doc)) {
      gaps.push(`${location} description`)
      return
    }
    const tags = Array.from(doc.tags ?? [])
    const found = [...parameterGaps(tags, fn, source), ...outcomeGaps(tags, fn)]
    gaps.push(...found.map((gap) => `${location} ${gap}`))
  }

  /**
   * Recognize functions bound to variables, object properties and class fields.
   * @param node - Candidate syntax node.
   * @returns The JSDoc owner and implementation, when present.
   */
  function callable(node: ts.Node) {
    return declared(node) ?? bound(node) ?? namedExpression(node)
  }

  type Declared =
    | ts.FunctionDeclaration
    | ts.MethodDeclaration
    | ts.ConstructorDeclaration
    | ts.GetAccessorDeclaration
    | ts.SetAccessorDeclaration
  type Holder =
    ts.VariableDeclaration | ts.PropertyDeclaration | ts.PropertyAssignment
  type Documented = { owner: ts.Node; fn: Implementation }
  const declaredKinds: ReadonlySet<ts.SyntaxKind> = new Set([
    ts.SyntaxKind.FunctionDeclaration,
    ts.SyntaxKind.MethodDeclaration,
    ts.SyntaxKind.Constructor,
    ts.SyntaxKind.GetAccessor,
    ts.SyntaxKind.SetAccessor,
  ])
  const holderKinds: ReadonlySet<ts.SyntaxKind> = new Set([
    ts.SyntaxKind.VariableDeclaration,
    ts.SyntaxKind.PropertyDeclaration,
    ts.SyntaxKind.PropertyAssignment,
  ])

  /**
   * Recognize function, method, constructor and accessor declarations.
   * @param node - Candidate syntax node.
   * @returns Whether the node declares a callable by its own syntax.
   */
  function isDeclared(node: ts.Node): node is Declared {
    return declaredKinds.has(node.kind)
  }

  /**
   * Recognize variables, class fields and object properties.
   * @param node - Candidate syntax node.
   * @returns Whether the node can hold a function value under a name.
   */
  function isHolder(node: ts.Node): node is Holder {
    return holderKinds.has(node.kind)
  }

  /**
   * Recognize an inline function used as a value.
   * @param node - Initializer, if any.
   * @returns Whether the value is a function expression or an arrow function.
   */
  function isFunctionValue(
    node: ts.Node | undefined,
  ): node is ts.FunctionExpression | ts.ArrowFunction {
    return (
      node !== undefined &&
      (ts.isFunctionExpression(node) || ts.isArrowFunction(node))
    )
  }

  /**
   * Accept a declaration that has an implementation rather than an overload.
   * @param node - Candidate syntax node.
   * @returns The declaration as its own JSDoc owner, when it has a body.
   */
  function declared(node: ts.Node): Documented | undefined {
    return isDeclared(node) && node.body ? { owner: node, fn: node } : undefined
  }

  /**
   * Accept a function bound to a variable, class field or object property.
   * @param node - Candidate syntax node.
   * @returns The statement or member that carries the JSDoc, with the function.
   */
  function bound(node: ts.Node): Documented | undefined {
    if (!isHolder(node) || !isFunctionValue(node.initializer)) return undefined
    return { owner: ownerOf(node), fn: node.initializer }
  }

  /**
   * Find the node that carries the JSDoc of a named function value.
   * @param node - Variable, class field or object property.
   * @returns The variable statement, or the member itself.
   */
  function ownerOf(node: Holder): ts.Node {
    return ts.isVariableDeclaration(node) ? node.parent.parent : node
  }

  /**
   * Recognize a function expression that carries its own name.
   * @param node - Candidate syntax node.
   * @returns Whether the node is a named function expression.
   */
  function isNamedExpression(node: ts.Node): node is ts.FunctionExpression {
    return ts.isFunctionExpression(node) && Boolean(node.name)
  }

  /**
   * Tell whether an interface is part of the module's public surface.
   * @param node - Interface declaration.
   * @returns Whether the declaration carries the export keyword.
   */
  function isExported(node: ts.InterfaceDeclaration) {
    return Boolean(
      node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword),
    )
  }

  /**
   * Accept a named function expression that no variable or property names.
   * @param node - Candidate syntax node.
   * @returns The expression as its own JSDoc owner.
   */
  function namedExpression(node: ts.Node): Documented | undefined {
    if (!isNamedExpression(node) || isHolder(node.parent)) return undefined
    return { owner: node, fn: node }
  }

  /**
   * Find an exported interface that lacks a description.
   * @param node - Candidate syntax node.
   * @returns Whether the node is an undocumented exported interface.
   */
  function bareInterface(node: ts.Node): node is ts.InterfaceDeclaration {
    return (
      ts.isInterfaceDeclaration(node) &&
      isExported(node) &&
      !described(nearestDoc(node))
    )
  }

  /**
   * Check named declarations and function-valued properties including local helpers.
   * @param source - Parsed TypeScript module with parent links.
   * @returns Locations of missing descriptions, parameters, results or errors.
   */
  function missingDocumentation(source: ts.SourceFile) {
    const gaps: string[] = []
    if (
      !/^(?:#![^\n]*\n|\/\/ @vitest-environment [^\n]*\n)?\s*\/\*\* @file [^\s*]/.test(
        source.text,
      )
    )
      gaps.push(source.fileName + ' @file')
    /**
     * Find named implementations while leaving anonymous inline callbacks with their enclosing operation.
     * @param node - Current syntax node.
     */
    function visit(node: ts.Node) {
      if (bareInterface(node))
        gaps.push(source.fileName + ' interface ' + node.name.text)
      const implementation = callable(node)
      if (implementation) check(implementation.owner, implementation.fn, gaps)
      ts.forEachChild(node, visit)
    }
    visit(source)
    return gaps
  }

  /**
   * Report domain guides missing a check or a required section.
   * @param dir - Domain directory to inspect.
   * @returns Missing documentation in reading order.
   */
  function guideGaps(dir: string) {
    const path = join(dir, 'README.md')
    const body = existsSync(path) ? readFileSync(path, 'utf8') : ''
    const check = body.includes('**Check from root** · `pnpm ')
      ? []
      : [path + ' check']
    const sections = ['Purpose', 'Structure', 'Expectations', 'Example']
      .filter(
        (heading) =>
          !new RegExp('^## ' + heading + '\\s+[^#\\s]', 'm').test(body),
      )
      .map((heading) => path + ' ' + heading)
    return [...check, ...sections]
  }

  /**
   * Verify local targets and heading anchors without sending requests.
   * @param file - Document whose relative links are checked.
   * @returns Broken targets with their source file names.
   */
  function brokenLinks(file: string) {
    const body = readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '')
    return Array.from(body.matchAll(/\]\(([^)\s]+)\)/g), (match) => match[1])
      .filter(isLocal)
      .filter((url) => unresolved(file, url))
      .map((url) => file + ' → ' + url)
  }

  /**
   * Keep relative targets, leaving URLs with a scheme unchecked.
   * @param url - Link target as written, if captured.
   * @returns Whether the target is a local path or anchor.
   */
  function isLocal(url: string | undefined): url is string {
    return Boolean(url) && !/^\w+:/.test(String(url))
  }

  /**
   * List the heading anchors of a Markdown document.
   * @param target - Markdown file to read.
   * @returns Anchors in the form GitHub derives from each heading.
   */
  function anchors(target: string) {
    return Array.from(
      readFileSync(target, 'utf8').matchAll(/^#+ (.+)$/gm),
      (m) =>
        String(m[1])
          .toLowerCase()
          .replace(/[^\w -]/g, '')
          .replaceAll(' ', '-'),
    )
  }

  /**
   * Check the anchor of a link into an existing Markdown document.
   * @param target - Existing link target.
   * @param anchor - Fragment after the hash, if any.
   * @returns Whether a Markdown target lacks the heading.
   */
  function missingAnchor(target: string, anchor: string | undefined) {
    if (!anchor || extname(target) !== '.md') return false
    return !anchors(target).includes(anchor)
  }

  /**
   * Resolve one relative link and its optional anchor.
   * @param file - Document that contains the link.
   * @param url - Local link target as written.
   * @returns Whether the file or its heading does not exist.
   */
  function unresolved(file: string, url: string) {
    const [name, anchor] = url.split('#')
    const target = name ? join(dirname(file), name) : file
    return !existsSync(target) || missingAnchor(target, anchor)
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('missingDocumentation', () => {
    it('should document all source files and named implementations', () => {
      const gaps = files.flatMap((path) =>
        missingDocumentation(
          ts.createSourceFile(
            path,
            readFileSync(path, 'utf8'),
            ts.ScriptTarget.Latest,
            true,
          ),
        ),
      )
      expect(gaps).toEqual([])
    })
    it.each(['js', 'mjs', 'cjs', 'ts'])(
      'should inspect named functions in %s and skip inline callbacks',
      (ext) => {
        const path = `sample.${ext}`
        const body =
          '/** @file Audit fixture. */\nclass Sample { constructor(){} action = () => 1 }\n[1].map(x=>x)'
        expect(
          missingDocumentation(
            ts.createSourceFile(path, body, ts.ScriptTarget.Latest, true),
          ),
        ).toEqual([`${path}#2 description`, `${path}#2 description`])
      },
    )
    it('should identify stale names and missing result and failure contracts', () => {
      const invalid = ts.createSourceFile(
        'bad.ts',
        '/** Example. @param old - Old value. */\nfunction f(value:string){if(!value)throw Error();return value}',
        ts.ScriptTarget.Latest,
        true,
      )
      expect(missingDocumentation(invalid)).toEqual([
        'bad.ts @file',
        'bad.ts#2 @param value',
        'bad.ts#2 @returns',
        'bad.ts#2 @throws',
      ])
    })
    it('should reject repeated names for destructured parameters', () => {
      const invalid = ts.createSourceFile(
        'duplicate.ts',
        '/** @file Example. */\n/** Example. @param options - Input. @param options - Output. */\nfunction f({x}:{x:string},options:string){}',
        ts.ScriptTarget.Latest,
        true,
      )
      expect(missingDocumentation(invalid)).toContain(
        'duplicate.ts#3 duplicate @param',
      )
    })
    it('should cover exported interfaces and accessors in addition to named functions', () => {
      const input = ts.createSourceFile(
        'sample.ts',
        '/** @file Example. */\nexport interface Sample{}\nconst s={get value(){return 1}}',
        ts.ScriptTarget.Latest,
        true,
      )
      expect(missingDocumentation(input)).toEqual([
        'sample.ts interface Sample',
        'sample.ts#3 description',
      ])
    })
  })

  describe('collect', () => {
    it('should document each domain and its checks', () => {
      const guided = Array.from(domains).filter((dir) => dir !== '.github')
      expect(guided.flatMap(guideGaps)).toEqual([])
    })
    it('should leave the repository front page to the root README', () => {
      // GitHub shows .github/README.md in place of the root README.
      expect(existsSync(join('.github', 'README.md'))).toBe(false)
      expect(existsSync('README.md')).toBe(true)
    })
    it('should resolve guide and reference links locally', () => {
      const documents = new Set([
        'README.md',
        'llm.txt',
        'AGENTS.md',
        'apps/AGENTS.md',
        'scripts/AGENTS.md',
        'packages/AGENTS.md',
        '.husky/README.md',
        ...Array.from(domains)
          .filter((dir) => dir !== '.github')
          .map((dir) => join(dir, 'README.md')),
        ...readdirSync('docs')
          .filter((name) => name.endsWith('.md'))
          .map((name) => join('docs', name)),
      ])
      expect(Array.from(documents).flatMap(brokenLinks)).toEqual([])
    })
  })
})
