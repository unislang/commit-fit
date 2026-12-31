/** @file Share codebase map nodes, view models and command spies across the map's view tests. */

import { vi } from 'vitest'
import type { CodebaseNode } from '@commit-fit/reporting'
import type { MapModel } from './codebase-detail.js'

/**
 * Build one quiet, measured node named after the last segment of its path.
 * @param path - Repository-relative path, ending in a slash for a folder.
 * @param extra - Field overrides.
 * @returns Node fixture.
 */
export const mapNode = (
  path: string,
  extra: Partial<CodebaseNode> = {},
): CodebaseNode => ({
  name: path.slice(path.lastIndexOf('/', path.length - 2) + 1),
  path,
  folder: path.endsWith('/'),
  files: 1,
  lines: 100,
  complexity: 10,
  added: 0,
  deleted: 0,
  growth: 0,
  total: 10,
  recent: 0,
  commits: [],
  ...extra,
})

/**
 * Build a paused map of the src folder at the newest of two periods, listing nothing.
 * @param focus - Node the detail panel describes.
 * @param extra - Field overrides.
 * @returns Model fixture.
 */
export const mapView = (
  focus: CodebaseNode,
  extra: Partial<MapModel> = {},
): MapModel => ({
  periods: ['2025-01', '2025-02'],
  index: 1,
  playing: false,
  folder: 'src/',
  mode: 'map',
  color: 'level',
  concern: 'complexity',
  nodes: [],
  hiddenNodes: 0,
  ranked: [],
  hiddenRanked: 0,
  focus,
  trail: [],
  everChanged: ['c1', 'c2'],
  ...extra,
})

/**
 * Create spies for every map command.
 * @returns Action mocks.
 */
export const mapSpies = () => ({
  play: vi.fn<() => void>(),
  seek: vi.fn<(index: number) => void>(),
  go: vi.fn<(folder: string) => void>(),
  locate: vi.fn<(folder: string, path: string) => void>(),
  more: vi.fn<() => void>(),
  select: vi.fn<(path: string) => void>(),
  setMode: vi.fn<(mode: 'map' | 'list') => void>(),
  setColor: vi.fn<(color: 'level' | 'change') => void>(),
  open: vi.fn<(label: string, ids: string[]) => void>(),
})
