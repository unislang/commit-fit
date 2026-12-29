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
      if (entry.isDirectory())
        return ['dist', 'coverage', 'node_modules'].includes(entry.name)
          ? []
          : collect(path)
      return authored.test(entry.name) && !entry.name.endsWith('.d.ts')
        ? [path]
        : []
    })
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
    let returns = false,
      throws = false
    /**
     * Inspect a statement in the current lexical function.
     * @param node - Syntax node reached during traversal.
     */
    function inspect(node: ts.Node) {
      if (ts.isFunctionLike(node)) return
      if (ts.isReturnStatement(node) && node.expression) returns = true
      if (ts.isThrowStatement(node)) throws = true
      ts.forEachChild(node, inspect)
    }
    if (fn.body && ts.isBlock(fn.body)) inspect(fn.body)
    else returns = true
    return { returns, throws }
  }

  /**
   * Check a callable's parameter names and result and error contracts.
   * @param declaration - Owner of the nearest JSDoc.
   * @param fn - Named implementation with its parameters and body.
   * @param gaps - Accumulator of actionable locations.
   */
  function check(declaration: ts.Node, fn: Implementation, gaps: string[]) {
    const source = declaration.getSourceFile()
    const doc = ts
      .getJSDocCommentsAndTags(declaration)
      .filter(ts.isJSDoc)
      .at(-1)
    const line =
      source.getLineAndCharacterOfPosition(declaration.getStart()).line + 1
    const location = `${source.fileName}#${line.toString()}`
    if (!doc?.comment) {
      gaps.push(`${location} description`)
      return
    }
    const tags = Array.from(doc.tags ?? [])
    const parameters = tags.filter(ts.isJSDocParameterTag)
    const names = parameters.map((tag) => tag.name.getText(source))
    if (new Set(names).size !== names.length)
      gaps.push(`${location} duplicate @param`)
    for (const [index, p] of fn.parameters.entries()) {
      const tag = parameters[index]
      if (
        !tag?.comment ||
        (ts.isIdentifier(p.name) && p.name.text !== names[index])
      )
        gaps.push(`${location} @param ${p.name.getText(source)}`)
    }
    if (parameters.length !== fn.parameters.length)
      gaps.push(`${location} parameter count`)
    const { returns, throws } = requirements(fn)
    if (returns && !tags.some((tag) => ts.isJSDocReturnTag(tag) && tag.comment))
      gaps.push(`${location} @returns`)
    if (throws && !tags.some((tag) => ts.isJSDocThrowsTag(tag) && tag.comment))
      gaps.push(`${location} @throws`)
  }

  /**
   * Recognize functions bound to variables, object properties and class fields.
   * @param node - Candidate syntax node.
   * @returns The JSDoc owner and implementation, when present.
   */
  function callable(node: ts.Node) {
    if (
      (ts.isFunctionDeclaration(node) ||
        ts.isMethodDeclaration(node) ||
        ts.isConstructorDeclaration(node) ||
        ts.isGetAccessorDeclaration(node) ||
        ts.isSetAccessorDeclaration(node)) &&
      node.body
    )
      return { owner: node, fn: node }
    if (
      (ts.isVariableDeclaration(node) ||
        ts.isPropertyDeclaration(node) ||
        ts.isPropertyAssignment(node)) &&
      node.initializer &&
      (ts.isFunctionExpression(node.initializer) ||
        ts.isArrowFunction(node.initializer))
    ) {
      return {
        owner: ts.isVariableDeclaration(node) ? node.parent.parent : node,
        fn: node.initializer,
      }
    }
    if (
      ts.isFunctionExpression(node) &&
      node.name &&
      !ts.isVariableDeclaration(node.parent) &&
      !ts.isPropertyAssignment(node.parent) &&
      !ts.isPropertyDeclaration(node.parent)
    )
      return { owner: node, fn: node }
    return undefined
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
      if (
        ts.isInterfaceDeclaration(node) &&
        node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) &&
        !ts.getJSDocCommentsAndTags(node).filter(ts.isJSDoc).at(-1)?.comment
      )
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
    const gaps: string[] = []
    if (!body.includes('**Check from root** · `pnpm '))
      gaps.push(path + ' check')
    for (const heading of ['Purpose', 'Structure', 'Expectations', 'Example']) {
      if (!new RegExp('^## ' + heading + '\\s+[^#\\s]', 'm').test(body))
        gaps.push(path + ' ' + heading)
    }
    return gaps
  }

  /**
   * Verify local targets and heading anchors without sending requests.
   * @param file - Document whose relative links are checked.
   * @returns Broken targets with their source file names.
   */
  function brokenLinks(file: string) {
    const broken: string[] = []
    const body = readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '')
    for (const [, url] of body.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (!url || /^\w+:/.test(url)) continue
      const [name, anchor] = url.split('#')
      const target = name ? join(dirname(file), name) : file
      if (!existsSync(target)) broken.push(file + ' → ' + url)
      else if (anchor && extname(target) === '.md') {
        const headings = Array.from(
          readFileSync(target, 'utf8').matchAll(/^#+ (.+)$/gm),
          (m) =>
            String(m[1])
              .toLowerCase()
              .replace(/[^\w -]/g, '')
              .replaceAll(' ', '-'),
        )
        if (!headings.includes(anchor)) broken.push(file + ' → ' + url)
      }
    }
    return broken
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
