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
    readonly status?: number
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

/** Ambil status HTTP dari error SDK / fetch tanpa Rethrow. */
export function extractStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const e = err as Record<string, unknown>;
  for (const key of ["status", "statusCode", "code"]) {
    const v = e[key];
    if (typeof v === "number" && v >= 100 && v < 600) return v;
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

  if (status === 401 || status === 403) {
    return new GeminiError("authentication", message, false, status);
  }
  if (status === 429) {
    return new GeminiError("rate_limit", message, true, status);
  }
  if (status !== undefined && status >= 500) {
    return new GeminiError("provider_unavailable", message, true, status);
  }
  if (status !== undefined && status >= 400) {
    return new GeminiError("invalid_input", message, false, status);
  }
  if (/timeout|timed out|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|network/i.test(message)) {
    return new GeminiError("network", message, true, status);
  }
  if (/aborted|abort/i.test(message)) {
    return new GeminiError("network", message, true, status);
  }
  return new GeminiError("unknown", message, true, status);
}

/** Buang apa pun yang menyerupai credential dari pesan error. */
export function sanitizeMessage(message: string): string {
  return message
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED_API_KEY]")
    .replace(/(api[_-]?key|apikey|authorization)\s*[:=]\s*\S+/gi, "$1=[REDACTED]")
    .slice(0, 500);
}
