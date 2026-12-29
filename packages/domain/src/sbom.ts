/** @file Validate normalized software inventory and dependency relationship summaries. */

import { z } from 'zod'

const count = z.int().nonnegative()
const sbomPackage = z.object({
  name: z.string(),
  ecosystem: z.string(),
  version: z.string().optional(),
  license: z.string().optional(),
  direct: z.boolean(),
  versions: count,
  requiredBy: count,
  requires: count,
  purl: z.string().optional(),
})
export type SbomPackage = z.infer<typeof sbomPackage>
export const sbomSchema = z.object({
  source: z.string(),
  captured: z.string(),
  created: z.string().optional(),
  format: z.string(),
  relationships: count,
  direct: count,
  unknownLicenses: count,
  multipleVersions: count,
  packages: z.array(sbomPackage),
})
export type Sbom = z.infer<typeof sbomSchema>
