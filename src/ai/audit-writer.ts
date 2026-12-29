/**
 * Audit Writer — jejak proses AI dalam format JSONL.
 *
 * Berisi input ringkas, hasil Gemini, hasil rekonsiliasi, alasan routing,
 * model, latency, token usage, dan error code. Tidak boleh memuat secret.
 */

import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

export interface GeminiAuditRecord {
  event:           string;
  timestamp:       string;
  channel?:        string;
  messageId?:      number;
  groupedId?:      string;
  mediaHash?:      string;
  model:           string;
  mode:            string;
  status:          string;
  reason?:         string;
  latencyMs?:      number;
  cacheHit?:       boolean;
  routingReasons?: string[];
  fieldsRecovered?: string[];
  conflicts?:      string[];
  /** Konflik yang menurunkan status posting ke review (T-5). */
  blockingConflicts?: string[];
  /** Konflik kosmetik — dicatat, tidak memblokir. */
  cosmeticConflicts?: string[];
  invalidFields?:  string[];
  violations?:     string[];
  inputTokens?:    number;
  outputTokens?:   number;
  errorCode?:      string;
  errorMessage?:   string;
}

export class AuditWriter {
  constructor(
    private readonly filePath: string,
    private readonly enabled: boolean
  ) {}

  async write(record: GeminiAuditRecord): Promise<void> {
    if (!this.enabled) return;
    try {
      await mkdir(path.dirname(this.filePath), { recursive: true });
      await appendFile(this.filePath, JSON.stringify(record) + "\n", "utf8");
    } catch {
      // Kegagalan audit tidak boleh menghentikan pipeline.
    }
  }
}
