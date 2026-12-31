/** @file Share the fixed frame of the dashboard's flat, non-roaming treemaps. */

/** Fill the host, disable roaming and drill-down, and separate tiles with a thin gap. */
export const treemapFrame = {
  type: 'treemap',
  left: 0,
  right: 0,
  top: 0,
  bottom: 0,
  roam: false,
  nodeClick: false,
  breadcrumb: { show: false },
  visibleMin: 0,
  itemStyle: { gapWidth: 3, borderWidth: 0, borderColor: '#fff' },
} as const
