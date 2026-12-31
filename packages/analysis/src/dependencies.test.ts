/** @file Test manifest declaration extraction. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { dependencies } from './dependencies.js'

describe('dependencies.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('dependencies', () => {
    it('should extract literal declaration names only without scripts, versions, comments or credentials', () => {
      expect(
        dependencies(
          'web/package.json',
          JSON.stringify({
            packageManager: 'pnpm@10.1',
            dependencies: { '@demo/core': 'secret-url', 'https://token': 'v2' },
          }),
        ),
      ).toEqual({ parsed: true, libraries: ['@demo/core'], declared: 'pnpm' })
      expect(
        dependencies('composer.json', '{"require":{"team/lib":"*"}}').libraries,
      ).toEqual(['team/lib'])
      expect(
        dependencies(
          'pom.xml',
          '<project><!-- <dependency>bad</dependency> --><dependency><groupId>a.b</groupId><artifactId>c</artifactId></dependency><dependency></dependency></project>',
        ).libraries,
      ).toEqual(['a.b:c'])
      expect(
        dependencies(
          'requirements-prod.txt',
          'fastapi==1\n-r other\nhttps://a.b@url\nrequests',
        ).libraries,
      ).toEqual(['fastapi', 'requests'])
      expect(
        dependencies('x.csproj', '<PackageReference Include="Example" />')
          .libraries,
      ).toEqual(['Example'])
      expect(dependencies('package.json', '{').parsed).toBe(false)
      expect(dependencies('setup.py', 'run()').parsed).toBe(false)
      expect(
        dependencies(
          'pom.xml',
          '<dependency><groupId>a</groupId><artifactId>b</artifactId></dependency>',
        ),
      ).toEqual({ parsed: false, libraries: [], declared: undefined })
    })
  })
})
