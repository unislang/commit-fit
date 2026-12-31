/** @file Travel through the measured codebase by period and folder, from the map or from ranked files. */
import { render } from 'lit-html'
import {
  codebaseAt,
  emptyNode,
  filesAt,
  pathTrajectory,
  type CodebaseHistory,
  type CodebaseNode,
  type ConcernKey,
} from '@commit-fit/reporting'
import { init, use } from 'echarts/core'
import { TreemapChart } from 'echarts/charts'
import { TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { codebaseSeries, type ColorMode } from './codebase-options.js'
import {
  mapTemplate,
  type MapActions,
  type MapMode,
  type MapModel,
} from './codebase-view.js'

use([TreemapChart, TooltipComponent, CanvasRenderer])

export const tileLimit = 60
export const rankLimit = 20
const stepMs = 1100

type Open = (label: string, ids: string[]) => void

/**
 * Total the children of the open folder into one summary node.
 * @param folder - Directory prefix ending in a slash, or empty for the root.
 * @param nodes - Every child of the folder at the selected period.
 * @returns A folder node covering all children.
 */
export function folderSummary(folder: string, nodes: readonly CodebaseNode[]) {
  const name = folder.slice(folder.lastIndexOf('/', folder.length - 2) + 1)
  const total = { ...emptyNode(name, folder), folder: true }
  for (const node of nodes) {
    total.files += node.files
    total.lines += node.lines
    total.complexity += node.complexity
    total.added += node.added
    total.deleted += node.deleted
    total.growth += node.growth
    total.total += node.total
    total.recent += node.recent
    total.commits.push(...node.commits)
  }
  total.commits = [...new Set(total.commits)]
  return total
}

/** Choices that survive a new selection where they still apply. */
export interface MapState {
  history: CodebaseHistory
  index: number
  folder: string
  selected: string
  mode: MapMode
  color: ColorMode
  concern: ConcernKey
  playing: boolean
}

/**
 * Derive everything on screen from the current choices.
 * @param state - Period, folder, selection and display choices.
 * @returns A complete view model with bounded lists.
 */
export function mapModel(state: MapState): MapModel {
  const { history, index, folder, selected, concern } = state
  const nodes = codebaseAt(history, index, folder, concern)
  const ranked = filesAt(history, index, folder, concern)
  const focus =
    [...nodes, ...ranked].find((n) => n.path === selected) ??
    folderSummary(folder, nodes)
  const steps = focus.path ? pathTrajectory(history, focus.path, concern) : []
  return {
    periods: history.periods,
    index,
    playing: state.playing,
    folder,
    mode: state.mode,
    color: state.color,
    concern,
    nodes: nodes.slice(0, tileLimit),
    hiddenNodes: Math.max(0, nodes.length - tileLimit),
    ranked: ranked.slice(0, rankLimit),
    hiddenRanked: Math.max(0, ranked.length - rankLimit),
    focus,
    trail: steps.map((step) => step.total),
    everChanged: [...new Set(steps.flatMap((step) => step.commits))],
  }
}

/** Keep the treemap, lists and detail panel on one period, folder and selection. */
class CodebaseMap {
  private readonly state: MapState = {
    history: { precision: 7, periods: [], pulse: [], files: new Map() },
    index: 0,
    folder: '',
    selected: '',
    mode: 'map',
    color: 'level',
    concern: 'complexity',
    playing: false,
  }
  private model = mapModel(this.state)
  private chart: ReturnType<typeof init> | undefined
  private timer: number | undefined
  private readonly actions: MapActions

  /**
   * Bind the map's commands once.
   * @param root - Host for the map.
   * @param open - Open a labeled set of revisions.
   * @param onPeriod - Report the period on screen to the rest of the story.
   */
  constructor(
    private readonly root: HTMLElement,
    open: Open,
    private readonly onPeriod: (index: number) => void,
  ) {
    this.actions = {
      open,
      /** Start or stop playback. */
      play: () => {
        this.toggle()
      },
      /**
       * Stop playback and show one period.
       * @param index - Period position.
       */
      seek: (index) => {
        this.pause()
        this.seek(index)
      },
      /**
       * Open a folder and clear the selection.
       * @param folder - Folder path, or empty for the repository.
       */
      go: (folder) => {
        this.change({ folder, selected: '' })
      },
      /**
       * Select a path, or clear it when it is already selected.
       * @param path - Folder or file path.
       */
      select: (path) => {
        this.change({ selected: this.state.selected === path ? '' : path })
      },
      /**
       * Switch between the map and the ranked list.
       * @param mode - View to show.
       */
      setMode: (mode) => {
        this.change({ mode }, false)
      },
      /**
       * Choose what tile color encodes.
       * @param color - Color measure.
       */
      setColor: (color) => {
        this.change({ color }, false)
      },
    }
  }

  /**
   * Apply a choice and redraw, pausing playback for navigation.
   * @param patch - State fields to replace.
   * @param stop - Whether the choice interrupts playback.
   */
  private change(patch: Partial<MapState>, stop = true) {
    if (stop) this.pause()
    Object.assign(this.state, patch)
    this.draw()
  }

  /** Stop playback and release its timer. */
  private pause() {
    window.clearInterval(this.timer)
    this.timer = undefined
    this.state.playing = false
  }

  /**
   * Find the newest period position.
   * @returns Last valid index, or zero for an empty history.
   */
  private last() {
    return Math.max(0, this.state.history.periods.length - 1)
  }

  /**
   * Move to a period within range and tell the story.
   * @param index - Requested period position.
   */
  private seek(index: number) {
    this.state.index = Math.min(this.last(), Math.max(0, index))
    this.onPeriod(this.state.index)
    this.draw()
  }

  /** Advance one period, stopping at the newest. */
  private tick() {
    if (this.state.index + 1 >= this.last()) this.pause()
    this.seek(this.state.index + 1)
  }

  /** Start from the oldest period when already at the end, or pause. */
  private toggle() {
    if (this.state.playing) {
      this.pause()
      this.draw()
      return
    }
    if (this.state.index >= this.last()) this.state.index = -1
    this.state.playing = true
    this.timer = window.setInterval(() => {
      this.tick()
    }, stepMs)
    this.tick()
  }

  /**
   * Open a clicked folder tile or select a clicked file tile.
   * @param path - Path of the clicked tile.
   */
  private pick(path: string) {
    const node = this.model.nodes.find((n) => n.path === path)
    if (!node) return
    if (node.folder) this.actions.go(node.path)
    else this.actions.select(node.path)
  }
  /**
   * Create the chart on first use and route tile clicks to drill-down or selection.
   * @param plot - Persistent chart host.
   * @returns The mounted chart.
   */
  private mount(plot: HTMLElement) {
    const chart = init(plot, undefined, { renderer: 'canvas' })
    chart.on('click', (params) => {
      this.pick(params.name)
    })
    new ResizeObserver(() => {
      chart.resize()
    }).observe(plot)
    return chart
  }

  /**
   * Find the chart host when the map view is showing.
   * @returns The visible host, or undefined in the ranked view or an empty folder.
   */
  private visiblePlot() {
    const plot = this.root.querySelector<HTMLElement>('.cb-plot')
    return plot && !plot.hidden ? plot : undefined
  }
  /**
   * Refresh the treemap, creating the chart on first use.
   * @param plot - Visible chart host.
   */
  private paint(plot: HTMLElement) {
    this.chart ??= this.mount(plot)
    this.chart.resize()
    this.chart.setOption({
      tooltip: { renderMode: 'richText', confine: true },
      series: [
        codebaseSeries(
          this.model.nodes,
          { mode: this.state.color, concern: this.state.concern },
          this.state.selected,
        ),
      ],
    })
  }
  /** Render the controls and refresh the treemap when it is visible. */
  private draw() {
    this.model = mapModel(this.state)
    render(mapTemplate(this.model, this.actions), this.root)
    const plot = this.visiblePlot()
    if (plot) this.paint(plot)
  }
  /**
   * Replace the history, keeping the folder and moving to the newest period.
   * @param history - Indexed file revisions for the current selection.
   */
  update(history: CodebaseHistory) {
    this.pause()
    this.state.history = history
    this.state.selected = ''
    this.seek(history.periods.length - 1)
  }

  /**
   * Color and rank by another concern, keeping the period, folder and selection.
   * @param concern - Concern to follow.
   */
  follow(concern: ConcernKey) {
    this.change({ concern }, false)
  }
  /**
   * Show a period chosen elsewhere in the story.
   * @param index - Period position.
   */
  show(index: number) {
    this.actions.seek(index)
  }
}

/**
 * Mount the codebase map in a host element.
 * @param root - Host for the map.
 * @param open - Open a labeled set of revisions.
 * @param onPeriod - Report the period on screen to the rest of the story.
 * @returns Updaters for a new history, a followed concern and an externally chosen period.
 */
export function codebaseMap(
  root: HTMLElement,
  open: Open,
  onPeriod: (index: number) => void,
) {
  return new CodebaseMap(root, open, onPeriod)
}
