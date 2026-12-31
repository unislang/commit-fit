/** @file Route CLI diagnostics to stderr with plain text or structured Pino events. */
import { pino, type DestinationStream } from 'pino'
import { z } from 'zod'
import { clean } from '@commit-fit/analysis'

export enum LogFormat {
  Text = 'text',
  Json = 'json',
}

export enum LogLevel {
  Debug = 'debug',
  Info = 'info',
  Warn = 'warn',
  Error = 'error',
}

/** Explicit diagnostic fields keep command options and source contents out of logs. */
type LogContext = Readonly<{
  command?: string
  component?: string
  commit?: string
  commits?: number
  alerts?: number
  modules?: number
  tests?: number
  completed?: number
  total?: number
  waitSeconds?: number
  stage?: string
}>

/**
 * Emit a diagnostic at the requested severity.
 * @param level - Severity of this event.
 * @param message - Human-readable description without credentials.
 * @param context - Structured event metadata for supporting sinks.
 */
export type LogMethod = (
  level: LogLevel,
  message: string,
  context?: LogContext,
) => void

/** One signature for every CLI diagnostic, independent of its destination. */
export interface ILogger {
  /** Emit a diagnostic at the requested severity. */
  log: LogMethod
}

/** Keep normal terminal sessions quiet and reserve stdout for command results. */
export class ConsoleLogger implements ILogger {
  /**
   * Bind the human-readable diagnostic channels.
   * @param sink - Warning and error channels backed by stderr.
   */
  constructor(
    private readonly sink: Pick<Console, 'warn' | 'error'> = globalThis.console,
  ) {}

  /**
   * Print one safe line, omitting debug events and structured metadata.
   * @param level - Diagnostic severity.
   * @param message - Standalone description of the event.
   */
  readonly log: LogMethod = (level, message) => {
    if (level === LogLevel.Debug) return
    if (level === LogLevel.Warn) this.sink.warn(clean(message))
    else this.sink.error(clean(message))
  }
}

/**
 * Create a diagnostic adapter for the selected event format.
 * @param format - Validated output format.
 * @param destination - JSON event destination, normally stderr.
 * @returns A logger that never writes command results.
 */
export function createLogger(
  format: LogFormat = LogFormat.Text,
  destination?: DestinationStream,
): ILogger {
  if (format !== LogFormat.Json) return new ConsoleLogger()
  return jsonLogger(destination)
}

/**
 * Create a logger that writes one structured Pino event per diagnostic.
 * @param destination - JSON event destination, normally stderr.
 * @returns A logger emitting every severity, including debug.
 */
function jsonLogger(destination: DestinationStream = process.stderr): ILogger {
  const sink = pino({ base: null, level: LogLevel.Debug }, destination)
  return {
    /**
     * Emit a structured event without interpreting message text as a format string.
     * @param level - Event severity.
     * @param message - Human-readable diagnostic.
     * @param context - Typed metadata specific to this operation.
     */
    log(level, message, context = {}) {
      sink[level](context, clean(message))
    },
  }
}

const format = z.enum(LogFormat).catch(LogFormat.Text)
export const logger = createLogger(
  format.parse(process.env.COMMIT_FIT_LOG_FORMAT),
)
