/** @file Build ECharts series for time-based quality observations. */

import type {
  EChartsOption,
  CandlestickSeriesOption,
  BarSeriesOption,
  LineSeriesOption,
  ScatterSeriesOption,
} from 'echarts'
import type { Period } from '@commit-fit/reporting'
import { chartMotion, connected } from './chart-motion.js'
import { colors } from './palette.js'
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
  const selected = periods[index]
  const line = periods.map((p) => p.close)
  const source = periods.map((p) =>
    p.close === null ? [NaN, NaN, NaN, NaN] : [p.open, p.close, p.low, p.high],
  )
  const series: (
    | CandlestickSeriesOption
    | BarSeriesOption
    | LineSeriesOption
    | ScatterSeriesOption
  )[] = [
    complexity
      ? {
          type: 'candlestick',
          name: 'Open / close / low / high',
          barMaxWidth: 28,
          data: source,
          itemStyle: {
            color: '#ffd2a5',
            color0: '#a0ebd3',
            borderColor: colors.warning,
            borderColor0: colors.positive,
            borderWidth: 2,
          },
        }
      : {
          type: 'bar',
          name: 'Affected commits (%)',
          data: line,
          barMaxWidth: 26,
          itemStyle: {
            color: '#82b6f5',
            borderColor: colors.cobalt,
            borderWidth: 1,
          },
        },
    {
      type: 'line',
      name: complexity ? 'Closing balance' : 'Rate (%)',
      data: line,
      symbol: 'circle',
      symbolSize: 7,
      color: colors.cobalt,
      lineStyle: { width: 3 },
    },
    {
      type: 'line',
      name: String(window) + '-' + unit + ' average',
      data: periods.map((p) => p.average),
      color: colors.ink,
      symbol: 'none',
      lineStyle: { width: 2, type: 'dashed' },
    },
    {
      type: 'scatter',
      name: 'Selected',
      tooltip: { show: false },
      data:
        selected && selected.close !== null
          ? [
              {
                id: 'cursor',
                name: selected.date,
                value: [index, selected.close],
              },
            ]
          : [],
      symbolSize: 16,
      itemStyle: {
        color: 'white',
        borderColor: colors.cobalt,
        borderWidth: 4,
        opacity: 1,
      },
      z: 8,
    },
  ]
  return {
    ...chartMotion(connected(periods, previous, index)),
    aria: { enabled: true },
    tooltip: {
      trigger: 'axis',
      renderMode: 'richText',
      confine: true,
      axisPointer: { type: 'line' },
    },
    grid: {
      left: 52,
      right: 24,
      bottom: periods.length > 14 ? 74 : 38,
      top: 16,
    },
    xAxis: {
      type: 'category',
      data: periods.map((p) => p.date),
      axisLabel: { color: colors.axis, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      scale: complexity,
      minInterval: 1,
      axisLabel: {
        color: colors.axis,
        formatter: complexity ? '{value}' : '{value}%',
      },
      ...(complexity ? {} : { min: 0, max: 100 }),
    },
    dataZoom:
      periods.length > 14
        ? [
            {
              type: 'slider',
              bottom: 6,
              height: 22,
              startValue: Math.max(0, index - 13),
              endValue: Math.min(periods.length - 1, Math.max(13, index)),
            },
          ]
        : [],
    series,
  }
}
