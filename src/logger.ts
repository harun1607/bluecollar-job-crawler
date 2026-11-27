/**
 * Logger
 * Logger terstruktur untuk semua aktivitas crawler.
 * Format: JSON per baris — mudah di-filter dan di-monitor.
 * Tidak pernah menulis credential ke log.
 */

import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type LogLevel = "DEBUG" | "INFO" | "WARN" | "ERROR" | "FATAL";

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  executionId: string;
  module: string;
  message: string;
  channelUsername?: string;
  messageId?: number;
  operation?: string;
  errorCode?: string;
  errorDetails?: string;
  /** Data tambahan bebas — jangan masukkan credential di sini. */
  meta?: Record<string, unknown>;
}

export interface ExecutionSummary {
  executionId: string;
  startTime: string;
  endTime: string;
  channelsProcessed: number;
  messagesRetrieved: number;
  messagesProcessed: number;
  accepted: number;
  review: number;
  rejected: number;
  duplicates: number;
  failed: number;
  status: "completed" | "completed_with_errors" | "failed";
}

// ---------------------------------------------------------------------------
// Logger class
// ---------------------------------------------------------------------------

export class Logger {
  private readonly executionId: string;
  private readonly logFile: string | null;
  /** Level minimum yang ditulis. DEBUG paling verbose, FATAL paling sedikit. */
  private readonly minLevel: LogLevel;

  private static readonly LEVEL_RANK: Record<LogLevel, number> = {
    DEBUG: 0,
    INFO:  1,
    WARN:  2,
    ERROR: 3,
    FATAL: 4,
  };

  constructor(options: {
    executionId: string;
    /** Path file log. Null = hanya ke console. */
    logFile?: string;
    /** Default: INFO */
    minLevel?: LogLevel;
  }) {
    this.executionId = options.executionId;
    this.logFile     = options.logFile ?? null;
    this.minLevel    = options.minLevel ?? "INFO";
  }

  // ---------------------------------------------------------------------------
  // Public log methods
  // ---------------------------------------------------------------------------

  debug(module: string, message: string, meta?: Record<string, unknown>): void {
    this.write("DEBUG", module, message, meta);
  }

  info(module: string, message: string, meta?: Record<string, unknown>): void {
    this.write("INFO", module, message, meta);
  }

  warn(module: string, message: string, meta?: Record<string, unknown>): void {
    this.write("WARN", module, message, meta);
  }

  error(
    module: string,
    message: string,
    err?: unknown,
    meta?: Record<string, unknown>
  ): void {
    const errorDetails = this.extractError(err);
    this.write("ERROR", module, message, { ...meta, ...errorDetails });
  }

  fatal(
    module: string,
    message: string,
    err?: unknown,
    meta?: Record<string, unknown>
  ): void {
    const errorDetails = this.extractError(err);
    this.write("FATAL", module, message, { ...meta, ...errorDetails });
  }

  // ---------------------------------------------------------------------------
  // Context helpers — untuk log yang terkait channel atau pesan tertentu
  // ---------------------------------------------------------------------------

  forChannel(channelUsername: string): ChannelLogger {
    return new ChannelLogger(this, channelUsername);
  }

  // ---------------------------------------------------------------------------
  // Execution summary
  // ---------------------------------------------------------------------------

  summary(data: ExecutionSummary): void {
    this.info("orchestrator", "Eksekusi selesai", {
      executionId:       data.executionId,
      startTime:         data.startTime,
      endTime:           data.endTime,
      channelsProcessed: data.channelsProcessed,
      messagesRetrieved: data.messagesRetrieved,
      messagesProcessed: data.messagesProcessed,
      accepted:          data.accepted,
      review:            data.review,
      rejected:          data.rejected,
      duplicates:        data.duplicates,
      failed:            data.failed,
      status:            data.status,
    });
  }

  // ---------------------------------------------------------------------------
  // Internal
  // ---------------------------------------------------------------------------

  /** Dipanggil oleh ChannelLogger — tidak untuk dipanggil langsung dari luar. */
  _writeEntry(entry: Omit<LogEntry, "timestamp" | "executionId">): void {
    const rank = Logger.LEVEL_RANK[entry.level];
    if (rank < Logger.LEVEL_RANK[this.minLevel]) return;

    const full: LogEntry = {
      timestamp:   new Date().toISOString(),
      executionId: this.executionId,
      ...entry,
    };

    const line = JSON.stringify(full);

    // Tulis ke console dengan warna sederhana
    this.printConsole(full.level, line);

    // Tulis ke file jika dikonfigurasi (non-blocking, error diabaikan)
    if (this.logFile) {
      this.appendToFile(line).catch(() => {
        // Gagal tulis log tidak boleh crash crawler
      });
    }
  }

  private write(
    level: LogLevel,
    module: string,
    message: string,
    meta?: Record<string, unknown>
  ): void {
    this._writeEntry({ level, module, message, meta });
  }

  private extractError(err: unknown): Record<string, string> {
    if (!err) return {};
    if (err instanceof Error) {
      return {
        errorCode:    err.name,
        errorDetails: err.message,
      };
    }
    return { errorDetails: String(err) };
  }

  private printConsole(level: LogLevel, line: string): void {
    const colors: Record<LogLevel, string> = {
      DEBUG: "\x1b[90m", // abu-abu
      INFO:  "\x1b[36m", // cyan
      WARN:  "\x1b[33m", // kuning
      ERROR: "\x1b[31m", // merah
      FATAL: "\x1b[35m", // magenta
    };
    const reset = "\x1b[0m";
    const color = colors[level];

    if (level === "ERROR" || level === "FATAL") {
      process.stderr.write(`${color}${line}${reset}\n`);
    } else {
      process.stdout.write(`${color}${line}${reset}\n`);
    }
  }

  private async appendToFile(line: string): Promise<void> {
    if (!this.logFile) return;
    await mkdir(dirname(this.logFile), { recursive: true });
    await appendFile(this.logFile, line + "\n", "utf8");
  }
}

// ---------------------------------------------------------------------------
// ChannelLogger — wrapper dengan context channel sudah ter-attach
// ---------------------------------------------------------------------------

export class ChannelLogger {
  constructor(
    private readonly parent: Logger,
    private readonly channelUsername: string
  ) {}

  debug(module: string, message: string, meta?: Record<string, unknown>): void {
    this.write("DEBUG", module, message, meta);
  }

  info(module: string, message: string, meta?: Record<string, unknown>): void {
    this.write("INFO", module, message, meta);
  }

  warn(module: string, message: string, meta?: Record<string, unknown>): void {
    this.write("WARN", module, message, meta);
  }

  error(
    module: string,
    message: string,
    err?: unknown,
    meta?: Record<string, unknown>
  ): void {
    const errorDetails = this.extractError(err);
    this.write("ERROR", module, message, { ...meta, ...errorDetails });
  }

  forMessage(messageId: number): MessageLogger {
    return new MessageLogger(this.parent, this.channelUsername, messageId);
  }

  private write(
    level: LogLevel,
    module: string,
    message: string,
    meta?: Record<string, unknown>
  ): void {
    this.parent._writeEntry({
      level,
      module,
      message,
      channelUsername: this.channelUsername,
      meta,
    });
  }

  private extractError(err: unknown): Record<string, string> {
    if (!err) return {};
    if (err instanceof Error) {
      return { errorCode: err.name, errorDetails: err.message };
    }
    return { errorDetails: String(err) };
  }
}

// ---------------------------------------------------------------------------
// MessageLogger — wrapper dengan context channel + messageId sudah ter-attach
// ---------------------------------------------------------------------------

export class MessageLogger {
  constructor(
    private readonly parent: Logger,
    private readonly channelUsername: string,
    private readonly messageId: number
  ) {}

  debug(module: string, message: string, meta?: Record<string, unknown>): void {
    this.write("DEBUG", module, message, meta);
  }

  info(module: string, message: string, meta?: Record<string, unknown>): void {
    this.write("INFO", module, message, meta);
  }

  warn(module: string, message: string, meta?: Record<string, unknown>): void {
    this.write("WARN", module, message, meta);
  }

  error(
    module: string,
    message: string,
    err?: unknown,
    meta?: Record<string, unknown>
  ): void {
    const errorDetails = this.extractError(err);
    this.write("ERROR", module, message, { ...meta, ...errorDetails });
  }

  private write(
    level: LogLevel,
    module: string,
    message: string,
    meta?: Record<string, unknown>
  ): void {
    this.parent._writeEntry({
      level,
      module,
      message,
      channelUsername: this.channelUsername,
      messageId:       this.messageId,
      meta,
    });
  }

  private extractError(err: unknown): Record<string, string> {
    if (!err) return {};
    if (err instanceof Error) {
      return { errorCode: err.name, errorDetails: err.message };
    }
    return { errorDetails: String(err) };
  }
}

// ---------------------------------------------------------------------------
// Factory helper — buat Logger baru dengan executionId otomatis
// ---------------------------------------------------------------------------

/**
 * Buat instance Logger baru.
 * executionId di-generate otomatis dari timestamp.
 *
 * Contoh:
 *   const log = createLogger({ logFile: "logs/crawler.log" });
 *   log.info("config", "Konfigurasi berhasil dimuat");
 *   const chLog = log.forChannel("lokerjakarta");
 *   chLog.info("collector", "Mulai ambil pesan");
 */
export function createLogger(options?: {
  logFile?: string;
  minLevel?: LogLevel;
}): Logger {
  // Format: exec-20261127-143022-abc
  const now    = new Date();
  const date   = now.toISOString().slice(0, 10).replace(/-/g, "");
  const time   = now.toTimeString().slice(0, 8).replace(/:/g, "");
  const suffix = Math.random().toString(36).slice(2, 5);
  const executionId = `exec-${date}-${time}-${suffix}`;

  return new Logger({
    executionId,
    logFile:  options?.logFile,
    minLevel: options?.minLevel,
  });
}