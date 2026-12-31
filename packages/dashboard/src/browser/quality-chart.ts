/** @file Build ECharts series for time-based quality observations. */

import type {
  EChartsOption,
  CandlestickSeriesOption,
  BarSeriesOption,
  LineSeriesOption,
  ScatterSeriesOption,
  YAXisComponentOption,
  DataZoomComponentOption,
} from 'echarts'
import type { Period } from '@commit-fit/reporting'
import { chartMotion, connected } from './chart-motion.js'
import { colors } from './palette.js'

/**
 * Draw each period's complexity range, leaving gaps for missing observations.
 * @param periods - Ordered calendar data.
 * @returns Candlestick series.
 */
function candles(periods: Period[]): CandlestickSeriesOption {
  return {
    type: 'candlestick',
    name: 'Open / close / low / high',
    barMaxWidth: 28,
    data: periods.map((p) =>
      p.close === null
        ? [NaN, NaN, NaN, NaN]
        : [p.open, p.close, p.low, p.high],
    ),
    itemStyle: {
      color: '#ffd2a5',
      color0: '#a0ebd3',
      borderColor: colors.warning,
      borderColor0: colors.positive,
      borderWidth: 2,
    },
  }
}

/**
 * Draw the share of affected commits in each period.
 * @param periods - Ordered calendar data.
 * @returns Bar series.
 */
function bars(periods: Period[]): BarSeriesOption {
  return {
    type: 'bar',
    name: 'Affected commits (%)',
    data: periods.map((p) => p.close),
    barMaxWidth: 26,
    itemStyle: {
      color: '#82b6f5',
      borderColor: colors.cobalt,
      borderWidth: 1,
    },
  }
}

/**
 * Trace closing values and their moving average.
 * @param periods - Ordered calendar data.
 * @param complexity - Whether complexity is selected.
 * @param average - Caption of the moving average.
 * @returns Closing and average line series.
 */
function trends(
  periods: Period[],
  complexity: boolean,
  average: string,
): LineSeriesOption[] {
  return [
    {
      type: 'line',
      name: complexity ? 'Closing balance' : 'Rate (%)',
      data: periods.map((p) => p.close),
      symbol: 'circle',
      symbolSize: 7,
      color: colors.cobalt,
      lineStyle: { width: 3 },
    },
    {
      type: 'line',
      name: average,
      data: periods.map((p) => p.average),
      color: colors.ink,
      symbol: 'none',
      lineStyle: { width: 2, type: 'dashed' },
    },
  ]
}

/**
 * Place the cursor on the selected period when it has an observation.
 * @param periods - Ordered calendar data.
 * @param index - Selected position.
 * @returns At most one highlighted point.
 */
function cursorPoint(periods: Period[], index: number) {
  const selected = periods[index]
  if (!selected || selected.close === null) return []
  return [{ id: 'cursor', name: selected.date, value: [index, selected.close] }]
}

/**
 * Mark the active selection above the other series.
 * @param periods - Ordered calendar data.
 * @param index - Selected position.
 * @returns Scatter series holding the cursor.
 */
function selection(periods: Period[], index: number): ScatterSeriesOption {
  return {
    type: 'scatter',
    name: 'Selected',
    tooltip: { show: false },
    data: cursorPoint(periods, index),
    symbolSize: 16,
    itemStyle: {
      color: 'white',
      borderColor: colors.cobalt,
      borderWidth: 4,
      opacity: 1,
    },
    z: 8,
  }
}

/**
 * Scale complexity freely and bound rates to a percentage.
 * @param complexity - Whether complexity is selected.
 * @returns Value axis.
 */
function valueAxis(complexity: boolean): YAXisComponentOption {
  const range = complexity ? {} : { min: 0, max: 100 }
  return {
    type: 'value',
    scale: complexity,
    minInterval: 1,
    axisLabel: {
      color: colors.axis,
      formatter: complexity ? '{value}' : '{value}%',
    },
    ...range,
  }
}

/**
 * Offer a zoom slider around the selection once periods outgrow the plot.
 * @param count - Number of periods.
 * @param index - Selected position.
 * @returns Bottom margin and zoom controls.
 */
function zoom(
  count: number,
  index: number,
): { bottom: number; dataZoom: DataZoomComponentOption[] } {
  if (count <= 14) return { bottom: 38, dataZoom: [] }
  const slider: DataZoomComponentOption = {
    type: 'slider',
    bottom: 6,
    height: 22,
    startValue: Math.max(0, index - 13),
    endValue: Math.min(count - 1, Math.max(13, index)),
  }
  return { bottom: 74, dataZoom: [slider] }
}

/**
 * Align complexity candles or quality counts with trend lines and the active selection.
 * @param periods - Ordered calendar data.
 * @param complexity - Whether complexity is selected.
 * @param window - Moving average window.
 * @param cursor - Current and previous positions in the same calendar window.
 * @param unit - Display unit.
 * @returns Chart configuration preserving missing observations.
 */
export function qualityOptions(
  periods: Period[],
  complexity: boolean,
  window: number,
  cursor: { index: number; previous: number },
  unit: string,
): EChartsOption {
  const { index, previous } = cursor
  const { bottom, dataZoom } = zoom(periods.length, index)
  const average = String(window) + '-' + unit + ' average'
  return {
    ...chartMotion(connected(periods, previous, index)),
    aria: { enabled: true },
    tooltip: {
      trigger: 'axis',
      renderMode: 'richText',
      confine: true,
      axisPointer: { type: 'line' },
    },
    grid: { left: 52, right: 24, bottom, top: 16 },
    xAxis: {
      type: 'category',
      data: periods.map((p) => p.date),
      axisLabel: { color: colors.axis, hideOverlap: true },
    },
    yAxis: valueAxis(complexity),
    dataZoom,
    series: [
      complexity ? candles(periods) : bars(periods),
      ...trends(periods, complexity, average),
      selection(periods, index),
    ],
  }
}
