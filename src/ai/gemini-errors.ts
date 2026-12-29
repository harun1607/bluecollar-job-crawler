/**
 * Pemetaan error Gemini ke kategori internal.
 * Kategori menentukan apakah request boleh di-retry (TDD §13.1, §13.2).
 */

export type GeminiErrorCategory =
  | "configuration"
  | "authentication"
  | "rate_limit"
  | "provider_unavailable"
  | "network"
  | "invalid_input"
  | "invalid_response"
  | "schema_violation"
  | "safety_refusal"
  | "unknown";

export class GeminiError extends Error {
  constructor(
    readonly category: GeminiErrorCategory,
    message: string,
    readonly retryable: boolean,
    readonly status?: number,
    /** Berapa lama provider meminta kita menunggu sebelum mencoba lagi. */
    readonly retryAfterMs?: number
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

/**
 * Pola "tunggu sebentar lagi" yang dipakai provider.
 * Google API menulis `retryDelay` di dalam payload error; provider lain
 * memakai header `Retry-After`.
 */
const RETRY_AFTER_PATTERNS: RegExp[] = [
  /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i,
  /retryDelay["']?\s*[:=]\s*"?(\d+(?:\.\d+)?)"?\s*s\b/i,
  /retry[- ]after[:\s]+(\d+(?:\.\d+)?)\s*(?:s\b|sec|second)/i,
  /\bin (\d+(?:\.\d+)?)\s*(?:s\b|sec|second)/i,
];

/**
 * Ambil durasi tunggu dari error provider (ms).
 * Tidak ada pola yang cocok → undefined (pakai backoff bawaan).
 */
export function extractRetryAfterMs(err: unknown): number | undefined {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  for (const pattern of RETRY_AFTER_PATTERNS) {
    const match = raw.match(pattern);
    if (match?.[1]) {
      const seconds = Number.parseFloat(match[1]);
      if (Number.isFinite(seconds) && seconds > 0) return Math.round(seconds * 1000);
    }
  }
  return undefined;
}

/** Ambil status HTTP dari error SDK / fetch tanpa Rethrow. */
export function extractStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const e = err as Record<string, unknown>;
  for (const key of ["status", "statusCode", "code"]) {
    const v = e[key];
    if (typeof v === "number" && v >= 100 && v < 600) return v;
  }
  // SDK sering membungkus status di dalam pesan JSON:
  // {"error":{"code":503,"message":"...","status":"UNAVAILABLE"}}
  if (err instanceof Error) {
    const m = err.message.match(/"code"\s*:\s*(\d{3})/);
    if (m) return parseInt(m[1]!, 10);
  }
  return undefined;
}

/**
 * Terjemahkan error mentah menjadi GeminiError.
 * Pesan error disanitasi — API key tidak boleh ikut terbawa.
 */
export function classifyError(err: unknown): GeminiError {
  if (err instanceof GeminiError) return err;

  const status  = extractStatus(err);
  const rawMsg  = err instanceof Error ? err.message : String(err);
  const message = sanitizeMessage(rawMsg);
  const retryAfterMs = extractRetryAfterMs(err);

  // Sebagian error SDK tidak exposes field status; status ada di dalam
  // pesan JSON. Teks pesan juga dipakai sebagai fallback penentu kategori.
  const text = message.toLowerCase();

  if (status === 401 || status === 403 ||
      /api key not valid|permission denied|unauthorized|forbidden/.test(text)) {
    return new GeminiError("authentication", message, false, status);
  }
  if (status === 429 ||
      /rate limit|rate_limit|quota exceeded|resource exhausted|too many requests/.test(text)) {
    // Kuota harian yang sudah habis tidak akan berubah dengan mencoba lagi.
    // Kalau provider memberi tahu kapan boleh mencoba lagi (retryDelay),
    // retry tetap masuk akal.
    const quotaExhausted =
      /exceeded your current quota|quota exceeded|resource exhausted|billing/.test(text);
    const retryable = !quotaExhausted || retryAfterMs !== undefined;
    return new GeminiError("rate_limit", message, retryable, status, retryAfterMs);
  }
  if (status !== undefined && status >= 500) {
    return new GeminiError("provider_unavailable", message, true, status, retryAfterMs);
  }
  if (status !== undefined && status >= 400) {
    return new GeminiError("invalid_input", message, false, status);
  }
  // 503 "high demand" sering datang tanpa status field.
  if (/unavailable|high demand|overloaded|internal error|bad gateway|service unavailable/.test(text)) {
    return new GeminiError("provider_unavailable", message, true, status, retryAfterMs);
  }
  if (/timeout|timed out|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|network/i.test(message)) {
    return new GeminiError("network", message, true, status, retryAfterMs);
  }
  if (/aborted|abort/i.test(message)) {
    return new GeminiError("network", message, true, status, retryAfterMs);
  }
  return new GeminiError("unknown", message, true, status, retryAfterMs);
}

/** Buang apa pun yang menyerupai credential dari pesan error. */
export function sanitizeMessage(message: string): string {
  return message
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED_API_KEY]")
    .replace(/(api[_-]?key|apikey|authorization)\s*[:=]\s*\S+/gi, "$1=[REDACTED]")
    .slice(0, 500);
}
