/** @file Color and label codebase tiles by the followed concern, through the selected period or inside it. */
import type { TreemapSeriesOption } from 'echarts'
import type { CodebaseNode, ConcernKey } from '@commit-fit/reporting'
import { chartMotion } from './chart-motion.js'
import { concernCopy } from './concerns.js'
import { number } from './locale.js'
import { colors, heat } from './palette.js'
import { treemapFrame } from './treemap-frame.js'

export type ColorMode = 'level' | 'change'

/** What tile color encodes: a concern, read through the period or inside it. */
export interface Look {
  mode: ColorMode
  concern: ConcernKey
}

/**
 * Name the two color measures in the words of the followed concern.
 * @param concern - Concern being followed.
 * @returns Value and caption for each choice.
 */
export function colorModes(concern: ConcernKey): [ColorMode, string][] {
  const { map } = concernCopy[concern]
  return concern === 'complexity'
    ? [
        ['level', 'Complexity'],
        ['change', 'Change in this period'],
      ]
    : [
        ['level', map + ' so far'],
        ['change', map + ' in this period'],
      ]
}

/** A fill with a readable text color and the meaning shown in the legend. */
export interface Tone {
  color: string
  ink: string
  label: string
}

const bands = ['None', 'Lowest', 'Low', 'Medium', 'High', 'Highest']
const changeTones: Record<'grew' | 'fell' | 'changed' | 'same', Tone> = {
  grew: { color: colors.warning, ink: '#fff', label: '↑ Complexity grew' },
  fell: { color: colors.positive, ink: '#fff', label: '↓ Complexity fell' },
  changed: { color: colors.cobalt, ink: '#fff', label: '• Changed' },
  same: { color: colors.track, ink: colors.ink, label: 'Unchanged' },
}

/**
 * Place a value in one of five bands relative to the largest visible value.
 * @param value - Amount for one node.
 * @param max - Largest amount on screen.
 * @returns Band index from 0 (none) to 5 (highest).
 */
export function band(value: number, max: number) {
  if (value <= 0 || max <= 0) return 0
  return Math.min(5, 1 + Math.floor((5 * value) / max))
}

/**
 * Read the amount that drives a node's color.
 * @param node - Folder or file at the selected period.
 * @param mode - Through the period, or inside it.
 * @returns The concern's total or its movement in the period.
 */
export function shade(node: CodebaseNode, mode: ColorMode) {
  return mode === 'level' ? node.total : node.recent
}

/**
 * Describe one band as a legend entry.
 * @param index - Band index from 0 to 5.
 * @returns Fill, text color and meaning.
 */
function bandTone(index: number): Tone {
  return {
    color: index ? String(heat[index]) : colors.track,
    ink: index > 2 ? '#fff' : colors.ink,
    label: String(bands[index]),
  }
}

/**
 * Decide whether color shows the direction of a complexity change instead of an amount.
 * @param look - Active color measure.
 * @returns True for complexity read inside one period.
 */
const directional = (look: Look) =>
  look.mode === 'change' && look.concern === 'complexity'

/**
 * Show whether a node changed in the period when its complexity held steady.
 * @param node - Folder or file at the selected period.
 * @returns The changed or unchanged tone.
 */
const touched = (node: CodebaseNode) =>
  node.commits.length ? changeTones.changed : changeTones.same

/**
 * Show the direction of a node's complexity change in the period.
 * @param node - Folder or file at the selected period.
 * @returns The grew, fell, changed or unchanged tone.
 */
function directionTone(node: CodebaseNode) {
  if (node.recent > 0) return changeTones.grew
  if (node.recent < 0) return changeTones.fell
  return touched(node)
}

/**
 * Choose the fill, text color and meaning for one node.
 * @param node - Folder or file at the selected period.
 * @param look - Active color measure.
 * @param max - Largest amount among the visible nodes.
 * @returns Presentation for the tile, list marker and legend.
 */
export function tone(node: CodebaseNode, look: Look, max: number): Tone {
  return directional(look)
    ? directionTone(node)
    : bandTone(band(shade(node, look.mode), max))
}

/**
 * List the legend entries for a color measure in reading order.
 * @param look - Active color measure.
 * @returns Swatches with their meaning.
 */
export function legend(look: Look): Tone[] {
  return directional(look)
    ? Object.values(changeTones)
    : bands.map((_, index) => bandTone(index))
}

/**
 * Word a node's complexity change in the period.
 * @param node - Folder or file at the selected period.
 * @returns Signed text, or an empty string when complexity held steady.
 */
function complexityMove(node: CodebaseNode) {
  if (!node.growth) return ''
  const sign = node.growth > 0 ? '+' : '−'
  return ` · complexity ${sign}${number(Math.abs(node.growth))}`
}

/**
 * Word what the period changed in a node.
 * @param node - Folder or file at the selected period.
 * @returns Lines and complexity moved, or a note that nothing changed.
 */
function periodMove(node: CodebaseNode) {
  return node.commits.length
    ? `This period: +${number(node.added)} −${number(node.deleted)} lines` +
        complexityMove(node)
    : 'Unchanged in this period'
}

/**
 * Word the followed concern for a node, unless it is complexity.
 * @param node - Folder or file at the selected period.
 * @param concern - Concern being followed.
 * @returns One line, or none for complexity.
 */
function followedLine(node: CodebaseNode, concern: ConcernKey) {
  return concern === 'complexity'
    ? []
    : [
        `${concernCopy[concern].map}: ${number(node.total)} so far · ${number(node.recent)} in this period`,
      ]
}

/**
 * Word a node's standing size and complexity.
 * @param node - Folder or file at the selected period.
 * @returns Lines, complexity and, for a folder, its file count.
 */
function standing(node: CodebaseNode) {
  return (
    `${number(node.lines)} lines · complexity ${number(node.complexity)}` +
    (node.folder ? ` · ${number(node.files)} files` : '')
  )
}

/**
 * Describe a node's size, complexity, followed concern and movement on separate lines.
 * @param node - Folder or file at the selected period.
 * @param concern - Concern being followed.
 * @returns Plain text for tooltips and accessible names.
 */
export function describe(node: CodebaseNode, concern: ConcernKey) {
  return [
    node.path,
    standing(node),
    ...followedLine(node, concern),
    periodMove(node),
  ].join('\n')
}

/**
 * Build a flat, clickable treemap whose tile ids stay stable while time moves.
 * @param nodes - Visible children of the current folder.
 * @param look - Active color measure.
 * @param selected - Path of the highlighted node, if any.
 * @returns ECharts treemap series.
 */
export function codebaseSeries(
  nodes: readonly CodebaseNode[],
  look: Look,
  selected: string,
): TreemapSeriesOption {
  const max = Math.max(0, ...nodes.map((n) => shade(n, look.mode)))
  return {
    ...treemapFrame,
    ...chartMotion(),
    emphasis: { itemStyle: { borderWidth: 3, borderColor: colors.ink } },
    data: nodes.map((node) =>
      tile(node, tone(node, look, max), {
        selected,
        summary: describe(node, look.concern),
      }),
    ),
  }
}

const labelStyle = {
  show: true,
  fontWeight: 600,
  fontSize: 14,
  lineHeight: 20,
  align: 'left',
  position: 'insideTopLeft',
  distance: 8,
  overflow: 'truncate',
} as const

/**
 * Bind one node to a tile with its own label, tooltip and fill.
 * @param node - Folder or file at the selected period.
 * @param fill - Presentation chosen for the node.
 * @param context - Path of the highlighted node, if any, and the node's tooltip text.
 * @returns Treemap data item keyed by path.
 */
export function tile(
  node: CodebaseNode,
  fill: Tone,
  context: { selected: string; summary: string },
) {
  const text = node.name + '\n' + number(node.lines) + ' lines'
  const { selected, summary } = context
  return {
    id: node.path,
    name: node.path,
    value: Math.max(1, node.lines),
    label: {
      ...labelStyle,
      color: fill.ink,
      /**
       * Label the tile with its name and size.
       * @returns Two-line tile text.
       */
      formatter: () => text,
    },
    tooltip: {
      /**
       * Describe the hovered node.
       * @returns Multiline tooltip text.
       */
      formatter: () => summary,
    },
    itemStyle: {
      color: fill.color,
      borderWidth: node.path === selected ? 3 : 0,
      borderColor: colors.ink,
    },
  }
}
