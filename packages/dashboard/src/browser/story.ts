/** @file Connect the overview story: vital signs, one followed concern over time and the codebase map. */
import type { Commit } from '@commit-fit/domain'
import {
  codebaseHistory,
  concernTotals,
  vitals,
  type ConcernKey,
} from '@commit-fit/reporting'
import { codebaseMap } from './codebase-map.js'
import { requiredElement } from './element.js'
import { growthPanel } from './growth-panel.js'
import { drawLens } from './lens.js'
import { jump } from './personas.js'
import { drawVitals } from './vitals-panel.js'

type Open = (label: string, ids: string[]) => void

/** Keep the chooser, the trend chart and the map on one selection, concern and period. */
class Story {
  private concern: ConcernKey = 'complexity'
  private history = codebaseHistory([])
  private readonly map: ReturnType<typeof codebaseMap>
  private readonly growth: ReturnType<typeof growthPanel>

  /**
   * Mount the panels once and link their period choices.
   * @param open - Open a labeled set of revisions in the change log.
   */
  constructor(private readonly open: Open) {
    this.map = codebaseMap(requiredElement('#codebase-map'), open, (index) => {
      this.growth.mark(index)
    })
    this.growth = growthPanel((index, reveal) => {
      this.map.show(index)
      if (reveal) jump(requiredElement('#codebase'))
    })
  }

  /** Redraw the chooser and the trend chart for the followed concern. */
  private trend() {
    drawLens(requiredElement('#lens'), this.concern, (key) => {
      this.follow(key)
    })
    this.growth.update(concernTotals(this.history, this.concern), this.concern)
  }

  /**
   * Follow another concern on the chart and the map without moving the period.
   * @param key - Concern to follow.
   */
  private follow(key: ConcernKey) {
    this.concern = key
    this.trend()
    this.map.follow(key)
  }

  /**
   * Show a new selection, keeping the followed concern.
   * @param rows - Selected revisions.
   */
  show(rows: readonly Commit[]) {
    this.history = codebaseHistory(rows)
    drawVitals(
      requiredElement('#vitals'),
      vitals(rows, this.history.precision),
      this.open,
    )
    this.trend()
    this.map.update(this.history)
  }
}

/**
 * Mount the story panels once and keep them on the same selection, concern and period.
 * @param open - Open a labeled set of revisions in the change log.
 * @returns A renderer for the current selection.
 * @throws If the story markup is missing.
 */
export function story(open: Open) {
  const panels = new Story(open)
  return (rows: readonly Commit[]) => {
    panels.show(rows)
  }
}
