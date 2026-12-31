/** @file Normalize SPDX package relationships and inventory quality indicators. */

import { z } from 'zod'
import type { Sbom } from '@commit-fit/domain'

const text = z.string().trim().min(1)
const spdxPackage = z.object({
  name: text,
  SPDXID: text,
  versionInfo: z.string().optional(),
  licenseConcluded: z.string().optional(),
  licenseDeclared: z.string().optional(),
  externalRefs: z
    .array(z.object({ referenceType: text, referenceLocator: text }))
    .default([]),
})
const relationship = z.object({
  relationshipType: text,
  spdxElementId: text,
  relatedSpdxElement: text,
})
const spdx = z.object({
  spdxVersion: text.regex(/^SPDX-2\.\d+$/),
  creationInfo: z.object({ created: text.optional() }).optional(),
  documentDescribes: z.array(text).default([]),
  packages: z.array(spdxPackage),
  relationships: z.array(relationship).default([]),
})

type Spdx = z.infer<typeof spdx>
type SpdxPackage = z.infer<typeof spdxPackage>
type Relationship = z.infer<typeof relationship>
type Index = Map<string, Set<string>>
type Graph = { roots: Set<string>; incoming: Index; outgoing: Index }

const placeholders = ['', 'NOASSERTION', 'NONE']
const none: ReadonlySet<string> = new Set()

/**
 * Exclude placeholder SPDX values from declared information.
 * @param value - Optional SPDX field.
 * @returns The trimmed value when it carries usable information.
 */
function known(value = '') {
  const trimmed = value.trim()
  return placeholders.includes(trimmed) ? undefined : trimmed
}

/**
 * Validate a GitHub export or a standalone SPDX document.
 * @param data - Untrusted JSON.
 * @returns The SPDX document.
 * @throws If neither form validates.
 */
function readDocument(data: unknown) {
  const envelope = z.object({ sbom: z.unknown() }).safeParse(data)
  const parsed = spdx.safeParse(envelope.success ? envelope.data.sbom : data)
  if (!parsed.success)
    throw Error('Expected an SPDX 2.x JSON document or a GitHub SBOM response')
  return parsed.data
}

/**
 * Collect the package identifiers of a document.
 * @param doc - SPDX document.
 * @returns Distinct package IDs.
 * @throws If a package ID is repeated.
 */
function packageIds(doc: Spdx) {
  const ids = new Set(doc.packages.map((item) => item.SPDXID))
  if (ids.size !== doc.packages.length)
    throw Error('Duplicate SPDX package identifier')
  return ids
}

/**
 * Collect the elements that stand for the described repository.
 * @param doc - SPDX document.
 * @returns The conventional root, described elements and DESCRIBES targets.
 */
function rootIds(doc: Spdx) {
  return new Set([
    'SPDXRef-Repository',
    ...doc.documentDescribes,
    ...doc.relationships
      .filter((link) => link.relationshipType === 'DESCRIBES')
      .map((link) => link.relatedSpdxElement),
  ])
}

/**
 * Record a unique directed relationship.
 * @param index - Adjacency index.
 * @param a - Source package ID.
 * @param b - Target package ID.
 */
function link(index: Index, a: string, b: string) {
  const set = index.get(a) ?? new Set<string>()
  set.add(b)
  index.set(a, set)
}

/**
 * Read the linked identifiers of one package.
 * @param index - Adjacency index.
 * @param id - Package ID.
 * @returns Linked IDs, or an empty set for an unlinked package.
 */
function linked(index: Index, id: string) {
  return index.get(id) ?? none
}

/**
 * Orient a dependency relationship from the dependent to its dependency.
 * @param r - SPDX relationship.
 * @returns One dependent and dependency pair, or nothing for other relationships.
 */
function dependency(r: Relationship): [string, string][] {
  if (r.relationshipType === 'DEPENDS_ON')
    return [[r.spdxElementId, r.relatedSpdxElement]]
  if (r.relationshipType === 'DEPENDENCY_OF')
    return [[r.relatedSpdxElement, r.spdxElementId]]
  return []
}

/**
 * Index the dependencies between distinct known packages.
 * @param doc - SPDX document.
 * @param ids - Known package IDs.
 * @returns Root elements with dependents and dependencies per package.
 */
function dependencyGraph(doc: Spdx, ids: Set<string>): Graph {
  const incoming: Index = new Map()
  const outgoing: Index = new Map()
  const pairs = doc.relationships
    .flatMap(dependency)
    .filter(([a, b]) => ids.has(a) && ids.has(b) && a !== b)
  for (const [a, b] of pairs) {
    link(incoming, b, a)
    link(outgoing, a, b)
  }
  return { roots: rootIds(doc), incoming, outgoing }
}

/**
 * Read the package URL among the external references of a package.
 * @param p - SPDX package.
 * @returns The first package URL, if any.
 */
function purlOf(p: SpdxPackage) {
  return p.externalRefs.find(
    (ref) => ref.referenceType.toLowerCase() === 'purl',
  )?.referenceLocator
}

/**
 * Read the ecosystem segment of a package URL.
 * @param purl - Package URL.
 * @returns The package type, or a label for a URL without one.
 */
function ecosystemOf(purl: string) {
  return /^pkg:([^/]+)\//.exec(purl)?.[1] ?? 'Unspecified'
}

/**
 * Identify a package by its package URL, or by name without one.
 * @param p - SPDX package.
 * @returns The package URL, its ecosystem and a version-independent identity.
 */
function identify(p: SpdxPackage) {
  const purl = purlOf(p)
  if (purl === undefined)
    return { purl, ecosystem: 'Unspecified', identity: p.name }
  return {
    purl,
    ecosystem: ecosystemOf(purl),
    identity: purl.replace(/[@?#][^/]*$/, ''),
  }
}

/**
 * Describe one package and record its version under its identity.
 * @param p - SPDX package.
 * @param graph - Root elements and dependency indexes.
 * @param versions - Distinct versions per identity, updated in place.
 * @returns The package row with its identity.
 */
function packageRow(p: SpdxPackage, graph: Graph, versions: Index) {
  const identity = identify(p)
  const version = known(p.versionInfo)
  if (version) link(versions, identity.identity, version)
  const parents = linked(graph.incoming, p.SPDXID)
  return {
    name: p.name,
    ...identity,
    version,
    license: known(p.licenseConcluded) ?? known(p.licenseDeclared),
    direct: [...parents].some((id) => graph.roots.has(id)),
    requiredBy: parents.size,
    requires: linked(graph.outgoing, p.SPDXID).size,
  }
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
  const doc = readDocument(data)
  const graph = dependencyGraph(doc, packageIds(doc))
  const versions: Index = new Map()
  const packages = doc.packages
    .filter((p) => !graph.roots.has(p.SPDXID))
    .map((p) => packageRow(p, graph, versions))
    .map(({ identity, ...item }) => ({
      ...item,
      versions: linked(versions, identity).size,
    }))
  const links = [...graph.incoming.values()]
  return {
    format: doc.spdxVersion,
    source,
    captured,
    created: doc.creationInfo?.created,
    relationships: links.reduce((sum, v) => sum + v.size, 0),
    direct: packages.filter((p) => p.direct).length,
    multipleVersions: [...versions.values()].filter((v) => v.size > 1).length,
    unknownLicenses: packages.filter((p) => !p.license).length,
    packages,
  }
}
