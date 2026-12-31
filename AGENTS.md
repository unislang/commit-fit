# Commit Fit

Start with [llm.txt](llm.txt) for task routes and [quality gates](docs/quality-gates.md) for verification. Preserve unrelated changes and keep real repository data private.

## Source and testing contract

- Use strict TypeScript and ESM. Keep dependencies one-way, import public package APIs, and avoid circular references. Check the smallest domain README before changing its boundaries.
- Limit functions to 35 lines of code, five parameters and a cyclomatic complexity of 3, tests included. Limit source files to 350 lines of code. Exclude comments and blank lines. Test files are exempt from the file limit. Only `describe`, `it` and `test` callbacks are exempt from the function limit. Test helpers keep the same limits as production code.
- Add a file description and JSDoc for every named JavaScript or TypeScript function, including local helpers, methods, constructors and function-valued variables or properties. Describe behavior, each `@param` in signature order, `@returns` for results and `@throws` for failure conditions. Anonymous callbacks are exempt.
- Colocate `name.test.ts` with `name.ts`. Apply the same test and coverage requirements to JavaScript, including `.mjs` and `.cjs`. Require **95% per file** for statements, branches, functions and lines independently.
- Put imports first. Use one root `describe('name.ts')` and scope immutable values, mocks, setup and teardown there. Group cases under a nested `describe` for each function. Use `it('should …')` or `it.each` for concrete success, false, edge and error cases.
- Keep unit tests fast, isolated and repeatable. Mock module dependencies, storage, subprocesses, network and clocks. Use the in-memory filesystem for file contracts. Reserve real resources for integration or end-to-end suites and close them after each test.
- Share repeated test setup through a colocated `name.fixtures.ts` module with its own test. Keep fixtures inside their package and out of its public entry.
- Keep branching out of test bodies. Use explicit assertions for preconditions. Verify call counts **and** arguments, as well as outputs and side effects. Vitest clears and restores mocks before every test, so do not add hooks for that. Call `vi.restoreAllMocks()` in a hook only when later teardown in that hook needs the real behaviour. Restore globals, environment, timers and DOM state. Explain the scenario and expected result in end-to-end tests.
- Run `pnpm test:unit`, `pnpm test:integration` and `pnpm check`. Pre-commit runs Prettier and ESLint on staged files. Run `pnpm test:playwright` for browser changes.

## Example

```ts
import { describe, expect, it } from 'vitest'
import { rate } from './presentation.js'

describe('presentation.ts', () => {
  describe('rate', () => {
    it.each([
      [0, 0, 'No observations'],
      [0, 4, '0/4 (0.0%)'],
      [1, 4, '1/4 (25.0%)'],
    ] as const)('should format %i of %i', (hits, total, expected) => {
      expect(rate(hits, total)).toBe(expected)
    })
  })
})
```
