/** @file Write command results to stdout independently of diagnostic logging. */

/**
 * Bind result writers to a terminal or an injected capture sink.
 * @param sink - Destination for command output.
 * @returns Writers for rendered text, JSON documents and tabular data.
 */
export function createOutput(
  sink: Pick<Console, 'log' | 'table'> = globalThis.console,
) {
  return {
    /**
     * Print a complete result or a single row.
     * @param text - Preformatted output, including any intentional line breaks.
     */
    write(text: string) {
      sink.log(text)
    },
    /**
     * Print an indented document for downstream consumers.
     * @param value - Serializable command data.
     * @throws If the value cannot be serialized as JSON.
     */
    json(value: unknown) {
      sink.log(JSON.stringify(value, null, 2))
    },
    /**
     * Preserve native terminal formatting for structured tables.
     * @param rows - Tabular result data.
     */
    table(rows: unknown) {
      sink.table(rows)
    },
  }
}

export const output = createOutput()
