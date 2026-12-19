/** @file Provide a keyboard-operable table equivalent for a chart. */

// Use plain HTML for both keyboard filtering and nonvisual chart access.
/**
 * Link a chart and its table to the same row selection behavior.
 * @param view - Toggle button, data table region and associated chart.
 * @param title - Accessible table name.
 * @param headings - Column labels.
 * @param onSelect - Row selection callback.
 * @returns An updater accepting the current chart rows.
 */
export function chartTable(
  view: {
    toggle: HTMLButtonElement
    tableArea: HTMLElement
    plot: HTMLElement
  },
  title: string,
  headings: string[],
  onSelect: (key: string) => void,
) {
  const { toggle, tableArea, plot } = view
  let data: string[][] = []
  /**
   * Build the accessible header and selectable rows from the current data.
   */
  function render() {
    const table = document.createElement('table')
    table.setAttribute('aria-label', title)
    const header = table.createTHead().insertRow()
    for (const text of headings) {
      const heading = document.createElement('th')
      heading.scope = 'col'
      heading.textContent = text
      header.append(heading)
    }
    const body = table.createTBody()
    for (const [id, ...values] of data) {
      if (!id) continue
      const row = body.insertRow()
      const button = document.createElement('button')
      button.className = 'link'
      button.textContent = id
      button.setAttribute('aria-label', 'Filter by ' + id)
      button.onclick = () => {
        onSelect(id)
      }
      row.insertCell().append(button)
      for (const value of values) row.insertCell().textContent = value
    }
    tableArea.replaceChildren(table)
    if (!data.length) tableArea.textContent = 'No matching commits'
  }
  toggle.onclick = () => {
    plot.hidden = !plot.hidden
    tableArea.hidden = !plot.hidden
    toggle.textContent = plot.hidden ? 'View chart' : 'View data'
    toggle.setAttribute('aria-label', toggle.textContent + ' for ' + title)
    toggle.setAttribute('aria-expanded', String(plot.hidden))
    if (plot.hidden) render()
    else tableArea.replaceChildren()
  }
  /**
   * Replace table data and refresh only when visible.
   * @param rows - Rows corresponding to the current chart values.
   */
  const updateTable = (rows: string[][]) => {
    data = rows
    if (plot.hidden) render()
  }
  return updateTable
}
