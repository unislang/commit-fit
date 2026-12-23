/** @file Test SPDX relationships and package normalization. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { parseSbom } from './sbom.js'

describe('sbom.ts', () => {
  /**
   * Create a fixture package.
   * @param name - Display name.
   * @param id - SPDX identifier.
   * @returns SPDX package entry.
   */
  const pkg = (name: string, id: string) => ({ name, SPDXID: id })

  /**
   * Build a versioned dependency reference.
   * @param version - Version label.
   * @returns Package reference.
   */
  const ref = (version: string) => [
    {
      referenceType: 'purl',
      referenceLocator: 'pkg:npm/%40team/foo@' + version,
    },
  ]

  /**
   * Connect two SPDX entries.
   * @param a - Source identifier.
   * @param b - Target identifier.
   * @param relationshipType - Relationship kind.
   * @returns SPDX relationship record.
   */
  const edge = (a: string, b: string, relationshipType = 'DEPENDS_ON') => ({
    spdxElementId: a,
    relatedSpdxElement: b,
    relationshipType,
  })

  const doc = {
    spdxVersion: 'SPDX-2.3',
    packages: [
      pkg('repo', 'root'),
      {
        ...pkg('foo', 'a'),
        versionInfo: '1',
        licenseDeclared: 'MIT',
        externalRefs: ref('1'),
      },
      {
        ...pkg('foo', 'b'),
        versionInfo: '2',
        licenseConcluded: 'Apache-2.0',
        externalRefs: ref('2'),
      },
      {
        ...pkg('bar', 'c'),
        versionInfo: 'NOASSERTION',
        licenseConcluded: 'NONE',
      },
      { ...pkg('empty', 'd'), versionInfo: '1' },
    ],
    relationships: [
      edge('doc', 'root', 'DESCRIBES'),
      edge('root', 'a'),
      edge('root', 'a'),
      edge('b', 'a', 'DEPENDENCY_OF'),
      edge('a', 'x'),
      edge('a', 'c'),
      edge('b', 'c'),
      edge('c', 'c'),
    ],
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('parseSbom', () => {
    it('should distinguish root, direct and shared dependencies, version families and missing licenses', () => {
      const result = parseSbom({ sbom: doc }, 'example', 'now')
      expect(result).toMatchObject({
        direct: 1,
        relationships: 4,
        unknownLicenses: 2,
        multipleVersions: 1,
      })
      expect(result.packages).toHaveLength(4)
      expect(result.packages[0]).toMatchObject({
        name: 'foo',
        ecosystem: 'npm',
        versions: 2,
        direct: true,
        requires: 2,
        license: 'MIT',
      })
      expect(result.packages[2]).toMatchObject({
        direct: false,
        requiredBy: 2,
        license: undefined,
      })
      expect(
        parseSbom({ spdxVersion: doc.spdxVersion, packages: [] }, 'file', 'now')
          .packages,
      ).toEqual([])
      expect(() => parseSbom(null, '', '')).toThrow('SPDX')
      expect(() =>
        parseSbom({ ...doc, packages: [pkg('a', '1'), pkg('b', '1')] }, '', ''),
      ).toThrow('Duplicate')
    })
  })
})
