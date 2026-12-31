/** @file Provide a keyboard-operable table equivalent for a chart. */

/**
 * Append one selectable row, skipping records without an identifier.
 * @param body - Table body receiving the row.
 * @param record - Identifier followed by its display values.
 * @param onSelect - Activate an individual row.
 */
function dataRow(
  body: HTMLTableSectionElement,
  record: string[],
  onSelect: (id: string) => void,
) {
  const [id, ...values] = record
  if (!id) return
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

/**
 * Add the column headings of the table.
 * @param table - Table receiving a header row.
 * @param headings - Column labels.
 */
function headerRow(table: HTMLTableElement, headings: string[]) {
  const header = table.createTHead().insertRow()
  for (const text of headings) {
    const heading = document.createElement('th')
    heading.scope = 'col'
    heading.textContent = text
    header.append(heading)
  }
}

/**
 * Refresh a table from the same labels and ordered data as the plot.
 * @param tableArea - Table host.
 * @param title - Accessible table title.
 * @param headings - Column labels.
 * @param onSelect - Activate an individual row.
 * @param data - Current page of values.
 */
function renderTable(
  tableArea: HTMLElement,
  title: string,
  headings: string[],
  onSelect: (id: string) => void,
  data: string[][],
) {
  const table = document.createElement('table')
  table.setAttribute('aria-label', title)
  headerRow(table, headings)
  const body = table.createTBody()
  for (const values of data) dataRow(body, values, onSelect)
  tableArea.replaceChildren(table)
  if (!data.length) tableArea.textContent = 'No matching commits'
}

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
  /** Refresh the table when chart data changes. */
  function render() {
    renderTable(tableArea, title, headings, onSelect, data)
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
