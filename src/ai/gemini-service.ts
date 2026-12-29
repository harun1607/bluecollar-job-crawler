/**
 * Gemini Service — orkestrasi satu permintaan ekstraksi AI.
 *
 * Menangani: cache, quota guard, retry/backoff, circuit breaker,
 * pemetaan error, dan penyimpanan hasil ke registry.
 * Tidak menulis CSV dan tidak menentukan status akhir lowongan.
 */

import { readFile } from "node:fs/promises";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { GeminiClient } from "./gemini-client.ts";
import type { GeminiImageInput } from "./gemini-client.ts";
import { GeminiError, classifyError } from "./gemini-errors.ts";
import type { GeminiErrorCategory } from "./gemini-errors.ts";
import { validateGeminiResponse } from "./gemini-response-validator.ts";
import { buildCacheKey, hashBytes } from "./gemini-registry.ts";
import type { GeminiRegistry, GeminiRegistryEntry } from "./gemini-registry.ts";
import {
  GEMINI_PROMPT_VERSION,
  GEMINI_SCHEMA_VERSION,
} from "./gemini-types.ts";
import type { GeminiExtraction, GeminiMode, AiLogger } from "./gemini-types.ts";
import type { ExtractedJob } from "../extractor.ts";

export interface GeminiServiceConfig {
  enabled:           boolean;
  mode:              GeminiMode;
  model:             string;
  timeoutMs:         number;
  maxRetries:        number;
  retryBaseDelayMs:  number;
  maxRequestsPerRun: number;
  maxRequestsPerDay: number;
  cacheEnabled:      boolean;
  /** Circuit breaker terbuka setelah N kegagalan beruntun. */
  circuitBreakerThreshold: number;
}

export interface GeminiImageRef {
  filePath: string;
  mimeType: string;
}

export interface GeminiExtractParams {
  images:            GeminiImageRef[];
  telegramText:      string | null;
  ocrText:           string | null;
  combinedText:      string | null;
  initialExtraction: ExtractedJob;
  channelUsername?:  string;
  messageId?:        number;
  groupedId?:        string;
}

export type GeminiOutcome =
  | {
      status:       "success";
      extraction:   GeminiExtraction;
      invalidFields: string[];
      violations:   string[];
      cacheHit:     boolean;
      latencyMs:    number;
      inputTokens?: number;
      outputTokens?: number;
      model:        string;
      mediaHash?:   string;
    }
  | {
      status:   "skipped";
      reason:   string;
      cacheHit: boolean;
    }
  | {
      status:      "failed";
      errorCode:   GeminiErrorCategory;
      errorMessage: string;
      retryable:   boolean;
      latencyMs:   number;
      cacheHit:    boolean;
      mediaHash?:  string;
    };

/** Penghitung kuota harian — bertahan antar-run lewat file JSON. */
class GeminiUsageTracker {
  private count = 0;
  private date = "";

  constructor(private readonly filePath: string) {}

  async load(): Promise<void> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as { date?: string; count?: number };
      this.date  = parsed.date ?? "";
      this.count = typeof parsed.count === "number" ? parsed.count : 0;
    } catch {
      this.date  = "";
      this.count = 0;
    }
  }

  private async persist(): Promise<void> {
    try {
      await mkdir(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      await writeFile(tmp, JSON.stringify({ date: this.date, count: this.count }), "utf8");
      await rename(tmp, this.filePath);
    } catch {
      // Kegagalan menulis counter tidak boleh menghentikan pipeline.
    }
  }

  /** True bila kuota harian sudah habis. */
  async isExhausted(maxPerDay: number): Promise<boolean> {
    if (maxPerDay <= 0) return false;
    const today = new Date().toISOString().slice(0, 10);
    if (this.date !== today) {
      this.date  = today;
      this.count = 0;
    }
    return this.count >= maxPerDay;
  }

  async increment(): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    if (this.date !== today) {
      this.date  = today;
      this.count = 0;
    }
    this.count++;
    await this.persist();
  }

  get todayCount(): number {
    return this.count;
  }
}

/** Module name untuk field `module` pada log terstruktur. */
const AI_MODULE = "ai/gemini-service";

/**
 * Batas atas jeda retry. Tanpa batas ini, satu Retry-After yang panjang
 * bisa menggantung seluruh run crawl.
 */
export const MAX_BACKOFF_MS = 60_000;

/**
 * Hitung jeda sebelum mencoba lagi.
 *
 * Mengikuti Exponential Backoff + jitter, dengan dua penyesuaian:
 * - `provider_unavailable` (503) diberi jeda minimum 10 detik.
 * - `retryAfterMs` dari provider dipakai kalau ada (Retry-After / retryDelay).
 */
export function computeBackoffMs(
  baseDelayMs: number,
  attempt: number,
  category?: GeminiErrorCategory,
  retryAfterMs?: number
): number {
  const base = baseDelayMs * Math.pow(2, attempt - 1);
  const floor = category === "provider_unavailable" ? 10_000 : 0;
  return Math.min(Math.max(base, floor, retryAfterMs ?? 0), MAX_BACKOFF_MS);
}

export class GeminiService {
  private requestsThisRun = 0;
  private consecutiveFailures = 0;
  private circuitOpen = false;
  /** Kuota provider habis — request berikutnya di skip sampai proses berikutnya. */
  private providerQuotaExhausted = false;

  constructor(
    private readonly config: GeminiServiceConfig,
    private readonly client: GeminiClient,
    private readonly registry: GeminiRegistry,
    private readonly usage: GeminiUsageTracker,
    /** Logger opsional — tanpa logger modul tetap berjalan (mis. unit test). */
    private readonly logger?: AiLogger
  ) {}

  get isEnabled(): boolean {
    return this.config.enabled && this.config.mode !== "disabled";
  }

  get requestsMade(): number {
    return this.requestsThisRun;
  }

  /**
   * Reset circuit breaker.
   *
   * Dipakai setelah jeda (mis. pergantian jam) supaya error kapasitas
   * provider tidak mengunci pipeline sepanjang hari.
   */
  resetCircuitBreaker(): void {
    this.circuitOpen = false;
    this.consecutiveFailures = 0;
  }

  /** Orkestrasi satu request ekstraksi. */
  async extract(params: GeminiExtractParams): Promise<GeminiOutcome> {
    if (!this.isEnabled) {
      this.logger?.debug(AI_MODULE, "Gemini dinonaktifkan — request dilewati.", {
        reason: "gemini_disabled",
      });
      return { status: "skipped", reason: "gemini_disabled", cacheHit: false };
    }

    if (this.circuitOpen) {
      this.logger?.warn(AI_MODULE, "Circuit breaker terbuka — request dilewati.", {
        reason:             "ai_skipped_circuit_open",
        consecutiveFailures: this.consecutiveFailures,
      });
      return { status: "skipped", reason: "ai_skipped_circuit_open", cacheHit: false };
    }

    if (this.providerQuotaExhausted) {
      this.logger?.info(AI_MODULE, "Kuota provider habis — request dilewati.", {
        reason: "ai_skipped_provider_quota",
      });
      return { status: "skipped", reason: "ai_skipped_provider_quota", cacheHit: false };
    }

    if (this.config.maxRequestsPerRun > 0 &&
        this.requestsThisRun >= this.config.maxRequestsPerRun) {
      this.logger?.info(AI_MODULE, "Quota per-run habis — request dilewati.", {
        reason:          "ai_skipped_quota_guard",
        scope:           "per_run",
        limit:           this.config.maxRequestsPerRun,
        requestsThisRun: this.requestsThisRun,
      });
      return { status: "skipped", reason: "ai_skipped_quota_guard", cacheHit: false };
    }

    if (await this.usage.isExhausted(this.config.maxRequestsPerDay)) {
      this.logger?.info(AI_MODULE, "Quota harian habis — request dilewati.", {
        reason: "ai_skipped_quota_guard",
        scope:  "per_day",
        limit:  this.config.maxRequestsPerDay,
      });
      return { status: "skipped", reason: "ai_skipped_quota_guard", cacheHit: false };
    }

    // Baca gambar sekali: dipakai untuk hash (cache key) dan request.
    const images: GeminiImageInput[] = [];
    const mediaHashes: string[] = [];
    for (const ref of params.images) {
      try {
        const bytes = await readFile(ref.filePath);
        mediaHashes.push(hashBytes(bytes));
        images.push({
          base64:   bytes.toString("base64"),
          mimeType: ref.mimeType,
        });
      } catch {
        // File hilang / tidak terbaca — lewati gambar ini saja.
      }
    }

    if (images.length === 0) {
      this.logger?.warn(AI_MODULE, "Tidak ada gambar terbaca — request dilewati.", {
        reason:    "ai_skipped_no_readable_image",
        requested: params.images.length,
        readable:  images.length,
      });
      return { status: "skipped", reason: "ai_skipped_no_readable_image", cacheHit: false };
    }

    const cacheKey = buildCacheKey({
      mediaHashes,
      promptVersion: GEMINI_PROMPT_VERSION,
      schemaVersion: GEMINI_SCHEMA_VERSION,
      model:         this.config.model,
    });

    if (this.config.cacheEnabled) {
      const cached = this.registry.get(cacheKey);
      if (cached?.status === "success" && cached.extraction) {
        this.logger?.info(AI_MODULE, "Cache hit — request tidak dikirim.", {
          cacheKey,
          latencyMs: cached.latencyMs ?? 0,
          model:     cached.model,
        });
        return {
          status:       "success",
          extraction:   cached.extraction,
          invalidFields: [],
          violations:   [],
          cacheHit:     true,
          latencyMs:    cached.latencyMs ?? 0,
          inputTokens:  cached.inputTokens,
          outputTokens: cached.outputTokens,
          model:        cached.model,
          mediaHash:    cached.mediaHash,
        };
      }
    }

    const startedAt = Date.now();
    let attempt = 0;

    while (attempt <= this.config.maxRetries) {
      attempt++;
      this.requestsThisRun++;
      await this.usage.increment();

      this.logger?.debug(AI_MODULE, "Mengirim request ke Gemini.", {
        attempt,
        model:    this.config.model,
        images:   images.length,
        cacheKey,
      });

      try {
        const raw = await this.client.extract(
          {
            telegramText:    params.telegramText,
            ocrText:         params.ocrText,
            initialExtraction: params.initialExtraction,
          },
          images
        );

        const outcome = validateGeminiResponse(raw.text, {
          telegramText: params.telegramText,
          ocrText:      params.ocrText,
          combinedText: params.combinedText,
        });

        const latencyMs = Date.now() - startedAt;
        this.consecutiveFailures = 0;

        if (!outcome.ok || !outcome.extraction) {
          // Respons tidak valid — retry sekali kalau boleh, lalu fallback.
          this.logger?.warn(AI_MODULE, "Respons Gemini tidak valid.", {
            attempt,
            invalidFields: outcome.invalidFields,
            violations:    outcome.violations,
          });
          if (attempt <= this.config.maxRetries) {
            await this.backoff(attempt);
            continue;
          }
          this.consecutiveFailures++;
          this.saveEntry({
            cacheKey, mediaHashes, params, latencyMs,
            status: "failed_permanent", errorCode: "invalid_response",
          });
          return {
            status:       "failed",
            errorCode:    "invalid_response",
            errorMessage: outcome.violations.join("; ") || "Respons Gemini tidak valid.",
            retryable:    false,
            latencyMs,
            cacheHit:     false,
            mediaHash:    mediaHashes.join(","),
          };
        }

        this.saveEntry({
          cacheKey, mediaHashes, params, latencyMs,
          status: "success",
          extraction: outcome.extraction,
          inputTokens: raw.inputTokens,
          outputTokens: raw.outputTokens,
        });

        this.logger?.info(AI_MODULE, "Gemini berhasil.", {
          attempt,
          latencyMs,
          model:        raw.model,
          inputTokens:  raw.inputTokens,
          outputTokens: raw.outputTokens,
          invalidFields: outcome.invalidFields,
        });

        return {
          status:       "success",
          extraction:   outcome.extraction,
          invalidFields: outcome.invalidFields,
          violations:   outcome.violations,
          cacheHit:     false,
          latencyMs,
          inputTokens:  raw.inputTokens,
          outputTokens: raw.outputTokens,
          model:        raw.model,
          mediaHash:    mediaHashes.join(","),
        };
      } catch (err) {
        const error = classifyError(err);

        // Kuota provider habis dan tidak akan berubah dengan mencoba lagi.
        // Hentikan request berikutnya di run ini supaya kuota tidak terkuras.
        if (error.category === "rate_limit" && !error.retryable) {
          this.providerQuotaExhausted = true;
          this.logger?.error(AI_MODULE, "Kuota provider habis — request berikutnya dilewati.", error, {
            errorCode: error.category,
          });
        }

        if (error.retryable && attempt <= this.config.maxRetries) {
          this.logger?.warn(AI_MODULE, "Request Gemini gagal — dicoba ulang.", {
            attempt,
            maxRetries: this.config.maxRetries,
            errorCode:  error.category,
            retryable:  error.retryable,
          });
          await this.backoff(attempt, error.category, error.retryAfterMs);
          continue;
        }

        this.consecutiveFailures++;
        if (this.consecutiveFailures >= this.config.circuitBreakerThreshold) {
          this.circuitOpen = true;
          this.logger?.error(AI_MODULE, "Circuit breaker dibuka.", undefined, {
            consecutiveFailures: this.consecutiveFailures,
            threshold:          this.config.circuitBreakerThreshold,
            errorCode:          error.category,
          });
        }

        this.saveEntry({
          cacheKey, mediaHashes, params,
          latencyMs: Date.now() - startedAt,
          status: error.retryable ? "failed_retryable" : "failed_permanent",
          errorCode: error.category,
        });

        this.logger?.error(AI_MODULE, "Request Gemini gagal.", error, {
          attempt,
          errorCode:  error.category,
          retryable:  error.retryable,
          latencyMs:  Date.now() - startedAt,
        });

        return {
          status:       "failed",
          errorCode:    error.category,
          errorMessage: error.message,
          retryable:    error.retryable,
          latencyMs:    Date.now() - startedAt,
          cacheHit:     false,
          mediaHash:    mediaHashes.join(","),
        };
      }
    }

    this.logger?.error(AI_MODULE, "Retry habis — request gagal.", undefined, {
      attempts:   attempt,
      maxRetries: this.config.maxRetries,
    });

    return {
      status:       "failed",
      errorCode:    "unknown",
      errorMessage: "Retry habis.",
      retryable:    false,
      latencyMs:    Date.now() - startedAt,
      cacheHit:     false,
    };
  }

  // -------------------------------------------------------------------------
  // Internal
  // -------------------------------------------------------------------------

  /**
   * Exponential backoff + jitter.
   *
   * Untuk error provider (503 "high demand") jeda minimum lebih panjang —
   * error kapasitas biasanya butuh beberapa detik untuk mereda.
   */
  private async backoff(
    attempt: number,
    category?: GeminiErrorCategory,
    retryAfterMs?: number
  ): Promise<void> {
    const wait = computeBackoffMs(
      this.config.retryBaseDelayMs,
      attempt,
      category,
      retryAfterMs
    );
    const jitter = Math.floor(Math.random() * Math.max(1, wait * 0.5));
    await new Promise((r) => setTimeout(r, wait + jitter));
  }

  private saveEntry(args: {
    cacheKey:    string;
    mediaHashes: string[];
    params:      GeminiExtractParams;
    latencyMs:   number;
    status:      GeminiRegistryEntry["status"];
    errorCode?:  string;
    extraction?: GeminiExtraction;
    inputTokens?: number;
    outputTokens?: number;
  }): void {
    if (!this.config.cacheEnabled) return;

    const entry: GeminiRegistryEntry = {
      cacheKey:        args.cacheKey,
      mediaHash:       args.mediaHashes.join(","),
      status:          args.status,
      model:           this.config.model,
      promptVersion:   GEMINI_PROMPT_VERSION,
      schemaVersion:   GEMINI_SCHEMA_VERSION,
      channelUsername: args.params.channelUsername,
      messageId:       args.params.messageId,
      groupedId:       args.params.groupedId,
      extraction:      args.extraction,
      errorCode:       args.errorCode,
      latencyMs:       args.latencyMs,
      inputTokens:     args.inputTokens,
      outputTokens:    args.outputTokens,
      createdAt:       new Date().toISOString(),
    };

    this.registry.set(entry);
  }
}

export { GeminiUsageTracker, GeminiError };
