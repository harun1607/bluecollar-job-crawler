/**
 * Config Manager
 * Memuat semua konfigurasi dari environment variables dan channels.json.
 * Tidak ada credential yang ditulis di sini — semua dari .env.
 */

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TelegramChannel {
  /** Username publik channel, misal: "lokerjakarta" (tanpa @). */
  username: string;
  /** Nama tampilan untuk log. */
  label: string;
  /** Aktif atau tidak. Set false untuk nonaktifkan tanpa hapus entry. */
  active: boolean;
}

export type GeminiMode = "disabled" | "shadow" | "active";

export interface GeminiConfig {
  /** false = Gemini tidak diinisialisasi dan tidak pernah dipanggil. */
  enabled:           boolean;
  /** disabled = tidak dipanggil; shadow = hasil disimpan tapi tidak mengubah data; active = hasil dipakai. */
  mode:              GeminiMode;
  /** API key. Wajib ada bila enabled=true dan mode bukan disabled. */
  apiKey:            string;
  /** Model multimodal yang dipakai. Wajib diisi saat Gemini aktif. */
  model:             string;
  timeoutMs:         number;
  maxRetries:        number;
  retryBaseDelayMs:  number;
  /** Batas request per run. 0 = tanpa batas internal. */
  maxRequestsPerRun: number;
  /** Batas request per hari. 0 = tanpa batas internal. */
  maxRequestsPerDay: number;
  /** Ambang confidence OCR. 0 = tidak ada ambang (belum dikalibrasi). */
  minOcrConfidence:  number;
  /** Panjang teks gabungan minimum sebelum hasil dianggap mencurigakan. */
  minTextLength:     number;
  cacheEnabled:      boolean;
  auditEnabled:      boolean;
  auditFile:         string;
  registryFile:      string;
  usageFile:         string;
  /** Circuit breaker terbuka setelah N kegagalan beruntun. */
  circuitBreakerThreshold: number;
}

export interface AppConfig {
  telegram: {
    apiId: number;
    apiHash: string;
    /** String sesi MTProto. Jangan di-commit. */
    session: string;
  };
  channels: TelegramChannel[];
    crawler: {
    /** Jumlah pesan per batch per request ke Telegram API. */
    batchSize: number;
    /** Jeda antar request dalam milidetik. */
    requestDelayMs: number;
    /** Maksimum retry per operasi. */
    maxRetries: number;
    /** Base delay exponential backoff dalam milidetik. */
    retryBaseDelayMs: number;
    /**
     * Maksimum pesan yang diambil per channel per run.
     * 0 = tanpa batas (default produksi).
     */
    maxMessagesPerChannel: number;
    /**
     * Urutan pengambilan pesan.
     * "oldest" = dari checkpoint ke atas (aman untuk produksi).
     * "latest" = N pesan terbaru saja (untuk sampling/test).
     */
    fetchOrder: "oldest" | "latest";
  };
  gemini: GeminiConfig;
  storage: {
    /** Path direktori output CSV. */
    csvOutputDir: string;
    /** Path file checkpoint JSON. */
    checkpointFile: string;
  };
  channelsFile: string;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value || value.trim() === "") {
    throw new Error(
      `Environment variable "${key}" wajib diisi tapi tidak ditemukan.\n` +
      `Pastikan file .env sudah dibuat dari .env.example.`
    );
  }
  return value.trim();
}

function optionalEnvInt(key: string, defaultValue: number): number {
  const value = process.env[key];
  if (!value || value.trim() === "") return defaultValue;
  const parsed = parseInt(value.trim(), 10);
  if (isNaN(parsed)) {
    throw new Error(
      `Environment variable "${key}" harus berupa angka integer, bukan "${value}".`
    );
  }
  return parsed;
}

/**
 * Timeout request Gemini.
 *
 * Nama env yang diterima: GEMINI_TIMEOUT_MS (utama) atau
 * GEMINI_REQUEST_TIMEOUT_MS (alias). Default 120000 — pengukuran awal
 * menunjukkan panggilan multimodal butuh 35–90 detik, jadi 30 detik
 * terlalu pendek dan memicu abort palsu.
 */
function geminiTimeoutMs(): number {
  const primary   = process.env.GEMINI_TIMEOUT_MS?.trim();
  const alias     = process.env.GEMINI_REQUEST_TIMEOUT_MS?.trim();
  const raw       = primary && primary !== "" ? primary : alias;
  if (!raw || raw === "") return 120000;
  const parsed = parseInt(raw, 10);
  if (isNaN(parsed)) {
    throw new Error(
      `Environment variable "GEMINI_TIMEOUT_MS" harus berupa angka integer, bukan "${raw}".`
    );
  }
  return parsed;
}

/** Versi optionalEnvInt yang menolak angka negatif. */
function optionalEnvNonNegativeInt(key: string, defaultValue: number): number {
  const parsed = optionalEnvInt(key, defaultValue);
  if (parsed < 0) {
    throw new Error(`Environment variable "${key}" tidak boleh negatif (${parsed}).`);
  }
  return parsed;
}

function optionalEnvNumber(key: string, defaultValue: number): number {
  const value = process.env[key];
  if (!value || value.trim() === "") return defaultValue;
  const parsed = Number(value.trim());
  if (!Number.isFinite(parsed)) {
    throw new Error(
      `Environment variable "${key}" harus berupa angka, bukan "${value}".`
    );
  }
  return parsed;
}

function optionalEnvBool(key: string, defaultValue: boolean): boolean {
  const value = process.env[key]?.trim().toLowerCase();
  if (!value) return defaultValue;
  if (["1", "true", "yes", "on"].includes(value)) return true;
  if (["0", "false", "no", "off"].includes(value)) return false;
  throw new Error(
    `Environment variable "${key}" harus true/false, bukan "${value}".`
  );
}

// ---------------------------------------------------------------------------
// Channel loader
// ---------------------------------------------------------------------------

/**
 * Memuat daftar channel dari file JSON eksternal.
 * Tambah/kurangi channel cukup edit file JSON — tidak perlu ubah kode.
 *
 * Format channels.json:
 * [
 *   { "username": "lokerjakarta", "label": "Loker Jakarta", "active": true },
 *   { "username": "lowongankerja", "label": "Lowongan Kerja", "active": false }
 * ]
 *
 * - username : tanpa "@", sistem akan strip otomatis jika ada
 * - active   : false = channel diabaikan tapi entry tetap tersimpan
 */
async function loadChannels(filePath: string): Promise<TelegramChannel[]> {
  try {
    const raw = await readFile(filePath, "utf8");
    const parsed: unknown = JSON.parse(raw);

    if (!Array.isArray(parsed)) {
      throw new Error(
        `channels.json harus berupa array JSON, bukan ${typeof parsed}.`
      );
    }

    const channels: TelegramChannel[] = [];
    const seen = new Set<string>();

    for (const item of parsed) {
      if (
        typeof item !== "object" ||
        item === null ||
        typeof (item as Record<string, unknown>).username !== "string" ||
        typeof (item as Record<string, unknown>).label !== "string" ||
        typeof (item as Record<string, unknown>).active !== "boolean"
      ) {
        throw new Error(
          `Setiap entry channels.json harus punya: username (string), label (string), active (boolean).\n` +
          `Entry bermasalah: ${JSON.stringify(item)}`
        );
      }

      const ch = item as Record<string, unknown>;
      const username = (ch.username as string).trim().replace(/^@/, "");
      const key = username.toLowerCase();

      if (seen.has(key)) {
        console.warn(`[config] Channel duplikat diabaikan: ${username}`);
        continue;
      }
      seen.add(key);

      channels.push({
        username,
        label:  ch.label as string,
        active: ch.active as boolean,
      });
    }

    return channels;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(
        `File channels tidak ditemukan: ${filePath}\n` +
        `Buat dari contoh dengan perintah: cp channels.example.json channels.json`
      );
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Gemini config
// ---------------------------------------------------------------------------

/**
 * Muat konfigurasi Gemini.
 *
 * Aturan penting:
 * - enabled=false → tidak ada inisialisasi/panggilan sama sekali.
 * - enabled=true tapi mode=disabled → diperlakukan sebagai tidak aktif.
 * - enabled=true, mode!=disabled, API key/model kosong → gagal dengan pesan
 *   jelas. Tidak boleh diam-diam berpura-pura AI aktif.
 */
function loadGeminiConfig(): GeminiConfig {
  const enabled = optionalEnvBool("GEMINI_ENABLED", false);

  const rawMode = process.env.GEMINI_MODE?.trim().toLowerCase();
  // Default `active` sejak 30 Des 2026 (Tahap D3). Tidak berbahaya selama
  // GEMINI_ENABLED=false — integrasi hanya hidup kalau pengguna menyalakannya
  // sendiri, dan saat itu memang niatnya memakai hasil AI.
  let mode: GeminiMode = "active";
  if (rawMode === "disabled" || rawMode === "shadow" || rawMode === "active") {
    mode = rawMode;
  } else if (rawMode) {
    throw new Error(
      `Environment variable "GEMINI_MODE" harus disabled/shadow/active, bukan "${rawMode}".`
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const model  = process.env.GEMINI_MODEL?.trim() ?? "";

  const active = enabled && mode !== "disabled";

  if (active) {
    if (!apiKey) {
      throw new Error(
        "GEMINI_ENABLED=true dan GEMINI_MODE bukan disabled, tetapi GEMINI_API_KEY kosong.\n" +
        "Isi GEMINI_API_KEY, atau set GEMINI_ENABLED=false bila integrasi belum siap."
      );
    }
    if (!model) {
      throw new Error(
        "GEMINI_ENABLED=true dan GEMINI_MODE bukan disabled, tetapi GEMINI_MODEL kosong.\n" +
        "Tentukan model multimodal yang lolos benchmark, contoh: GEMINI_MODEL=gemini-2.5-flash"
      );
    }
  }

  return {
    enabled:           enabled,
    mode:              mode,
    apiKey:            apiKey,
    model:             model,
    timeoutMs:         geminiTimeoutMs(),
    maxRetries:        optionalEnvNonNegativeInt("GEMINI_MAX_RETRIES", 2),
    retryBaseDelayMs:  optionalEnvNonNegativeInt("GEMINI_RETRY_BASE_DELAY_MS", 2000),
    maxRequestsPerRun: optionalEnvNonNegativeInt("GEMINI_MAX_REQUESTS_PER_RUN", 30),
    maxRequestsPerDay: optionalEnvNonNegativeInt("GEMINI_MAX_REQUESTS_PER_DAY", 30),
    minOcrConfidence:  optionalEnvNumber("GEMINI_MIN_OCR_CONFIDENCE", 0),
    minTextLength:     optionalEnvNonNegativeInt("GEMINI_MIN_TEXT_LENGTH", 20),
    cacheEnabled:      optionalEnvBool("GEMINI_CACHE_ENABLED", true),
    auditEnabled:      optionalEnvBool("GEMINI_AUDIT_ENABLED", true),
    auditFile:         process.env.GEMINI_AUDIT_FILE ?? "data/audit/gemini-audit.jsonl",
    registryFile:      process.env.GEMINI_REGISTRY_FILE ?? "data/gemini-registry.json",
    usageFile:         process.env.GEMINI_USAGE_FILE ?? "data/gemini-usage.json",
    circuitBreakerThreshold: optionalEnvNonNegativeInt("GEMINI_CIRCUIT_BREAKER_THRESHOLD", 5),
  };
}

// ---------------------------------------------------------------------------
// Main loader — panggil sekali di awal
// ---------------------------------------------------------------------------

export async function loadConfig(): Promise<AppConfig> {
  const channelsFile = resolve(
    process.env.CHANNELS_FILE ?? "channels.json"
  );

  const channels = await loadChannels(channelsFile);

  const apiId = parseInt(requireEnv("TELEGRAM_API_ID"), 10);
  if (isNaN(apiId)) {
    throw new Error("TELEGRAM_API_ID harus berupa angka integer.");
  }

  return {
    telegram: {
      apiId,
      apiHash: requireEnv("TELEGRAM_API_HASH"),
      session:  requireEnv("TELEGRAM_SESSION"),
    },
    channels,
        crawler: {
      batchSize:             optionalEnvInt("CRAWLER_BATCH_SIZE",             5),
      requestDelayMs:        optionalEnvInt("CRAWLER_REQUEST_DELAY_MS",    1500),
      maxRetries:            optionalEnvInt("CRAWLER_MAX_RETRIES",             3),
      retryBaseDelayMs:      optionalEnvInt("CRAWLER_RETRY_BASE_DELAY_MS", 2000),
      maxMessagesPerChannel: optionalEnvInt("CRAWLER_MAX_MESSAGES_PER_CHANNEL", 0),
      fetchOrder: ((): "oldest" | "latest" => {
        const val = process.env.CRAWLER_FETCH_ORDER?.trim().toLowerCase();
        if (val === "latest") return "latest";
        return "oldest";
      })(),
    },
    gemini: loadGeminiConfig(),
    storage: {
      csvOutputDir:   process.env.CSV_OUTPUT_DIR   ?? "data/output",
      checkpointFile: process.env.CHECKPOINT_FILE  ?? "data/checkpoint.json",
    },
    channelsFile,
  };
}