/** @file Normalize SPDX package relationships and inventory quality indicators. */

import { z } from 'zod'
import type { Sbom } from '@commit-fit/domain'

const text = z.string().trim().min(1)
const spdx = z.object({
  spdxVersion: text.regex(/^SPDX-2\.\d+$/),
  creationInfo: z.object({ created: text.optional() }).optional(),
  documentDescribes: z.array(text).default([]),
  packages: z.array(
    z.object({
      name: text,
      SPDXID: text,
      versionInfo: z.string().optional(),
      licenseConcluded: z.string().optional(),
      licenseDeclared: z.string().optional(),
      externalRefs: z
        .array(z.object({ referenceType: text, referenceLocator: text }))
        .default([]),
    }),
  ),
  relationships: z
    .array(
      z.object({
        relationshipType: text,
        spdxElementId: text,
        relatedSpdxElement: text,
      }),
    )
    .default([]),
})
/**
 * Exclude placeholder SPDX values from declared information.
 * @param value - Optional SPDX field.
 * @returns Whether the value carries usable information.
 */
function known(value?: string) {
  const trimmed = value?.trim()
  return trimmed && !['NOASSERTION', 'NONE'].includes(trimmed)
    ? trimmed
    : undefined
}
/**
 * Normalize GitHub exports or standalone SPDX documents into report data.
 * @param data - Untrusted JSON.
 * @param source - Provenance label.
 * @param captured - Capture timestamp.
 * @returns Package inventory, relationship counts and missing metadata.
 * @throws If the document is invalid or a package ID is repeated.
 */
export function parseSbom(
  data: unknown,
  source: string,
  captured: string,
): Sbom {
  const envelope = z.object({ sbom: z.unknown() }).safeParse(data)
  const parsed = spdx.safeParse(envelope.success ? envelope.data.sbom : data)
  if (!parsed.success)
    throw Error('Expected an SPDX 2.x JSON document or a GitHub SBOM response')
  const doc = parsed.data
  const roots = new Set(['SPDXRef-Repository', ...doc.documentDescribes])
  const ids = new Set(doc.packages.map((item) => item.SPDXID))
  if (ids.size !== doc.packages.length)
    throw Error('Duplicate SPDX package identifier')
  for (const link of doc.relationships)
    if (link.relationshipType === 'DESCRIBES')
      roots.add(link.relatedSpdxElement)
  const incoming = new Map<string, Set<string>>()
  const outgoing = new Map<string, Set<string>>()
  /**
   * Record a unique directed relationship.
   * @param index - Adjacency index.
   * @param a - Source package ID.
   * @param b - Target package ID.
   */
  function link(index: Map<string, Set<string>>, a: string, b: string) {
    const set = index.get(a) ?? new Set<string>()
    set.add(b)
    index.set(a, set)
  }
  for (const r of doc.relationships) {
    if (!['DEPENDS_ON', 'DEPENDENCY_OF'].includes(r.relationshipType)) continue
    let a = r.spdxElementId,
      b = r.relatedSpdxElement
    if (r.relationshipType === 'DEPENDENCY_OF') [a, b] = [b, a]
    if (!ids.has(a) || !ids.has(b) || a === b) continue
    link(incoming, b, a)
    link(outgoing, a, b)
  }
  const versions = new Map<string, Set<string>>()
  const rows = doc.packages
    .filter((p) => !roots.has(p.SPDXID))
    .map((p) => {
      const purl = p.externalRefs.find(
        (ref) => ref.referenceType.toLowerCase() === 'purl',
      )?.referenceLocator
      const ecosystem = purl?.match(/^pkg:([^/]+)\//)?.[1] ?? 'Unspecified'
      const identity = purl?.replace(/[@?#][^/]*$/, '') ?? p.name
      const version = known(p.versionInfo)
      if (version) link(versions, identity, version)
      const parents = incoming.get(p.SPDXID)
      return {
        name: p.name,
        identity,
        purl,
        ecosystem,
        version,
        license: known(p.licenseConcluded) ?? known(p.licenseDeclared),
        direct:
          parents !== undefined && [...parents].some((id) => roots.has(id)),
        requiredBy: parents?.size ?? 0,
        requires: outgoing.get(p.SPDXID)?.size ?? 0,
      }
    })
  const packages = rows.map(({ identity, ...item }) => ({
    ...item,
    versions: versions.get(identity)?.size ?? 0,
  }))
  return {
    format: doc.spdxVersion,
    source,
    captured,
    created: doc.creationInfo?.created,
    relationships: [...incoming.values()].reduce((sum, v) => sum + v.size, 0),
    direct: packages.filter((p) => p.direct).length,
    multipleVersions: [...versions.values()].filter((v) => v.size > 1).length,
    unknownLicenses: packages.filter((p) => !p.license).length,
    packages,
  }
}
