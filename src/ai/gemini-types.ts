/**
 * Tipe kontrak integrasi Gemini Vision.
 *
 * Kontrak ini mengikuti field extractor (src/extractor.ts) — bukan membuat
 * field baru. Semua nilai yang tidak punya bukti harus null.
 */

import type { Category, EmploymentType, SalaryPeriod } from "../job-posting.ts";

export type GeminiMode = "disabled" | "shadow" | "active";

/** Asal nilai field: bukti visual, caption, OCR, atau tidak ada. */
export type GeminiFieldSource = "image" | "caption" | "ocr" | "none";

/** Label confidence dari model — sinyal kasar, bukan probabilitas terkalibrasi. */
export type GeminiConfidence = "high" | "medium" | "low" | "none";

export type GeminiExtractionStatus = "success" | "partial" | "failed";

export interface GeminiFieldValue {
  value:      string | number | null;
  evidence:   string | null;
  source:     GeminiFieldSource;
  confidence: GeminiConfidence;
}

export interface GeminiExtraction {
  schemaVersion:    string;
  extractionStatus: GeminiExtractionStatus;
  fields:           Record<string, GeminiFieldValue>;
  conflicts:        string[];
  warnings:         string[];
}

/** Nama field yang boleh muncul di respons Gemini. */
export const GEMINI_FIELD_KEYS = [
  "jobTitle",
  "companyName",
  "category",
  "employmentType",
  "locationCity",
  "locationProvince",
  "salaryMin",
  "salaryMax",
  "salaryPeriod",
  "salaryText",
  "requirements",
  "applyContact",
  "applicationDeadline",
] as const;

export type GeminiFieldKey = (typeof GEMINI_FIELD_KEYS)[number];

/** Kontrak enum yang dipakai validasi lokal (TDD §7.3). */
export const GEMINI_ENUMS = {
  category:       [
    "driver", "kurir", "gudang", "security", "kebersihan", "produksi",
    "retail", "fnb", "konstruksi", "teknisi", "lainnya",
  ] as readonly Category[],
  employmentType: [
    "full_time", "part_time", "contract", "daily", "freelance",
  ] as readonly EmploymentType[],
  salaryPeriod:  [
    "month", "day", "hour",
  ] as readonly SalaryPeriod[],
} as const;

export const GEMINI_SOURCES: readonly GeminiFieldSource[] = [
  "image", "caption", "ocr", "none",
];

export const GEMINI_CONFIDENCES: readonly GeminiConfidence[] = [
  "high", "medium", "low", "none",
];

/**
 * Alias enum yang sering dipakai model (dalam berbagai ejaan).
 *
 * Model sering menulis "F&B", "Full Time", "per bulan", dsb. Tanpa
 * alias, nilai sebenarnya benar tapi field dibuang karena tidak sama
 * persis dengan enum kontrak. Alias ini memetakan ke nilai kontrak —
 * TIDAK menambah kategori baru.
 */
export const GEMINI_ENUM_ALIASES: Record<string, Record<string, string>> = {
  category: {
    "f&b":            "fnb",
    "fnb":            "fnb",
    "food_and_beverage": "fnb",
    "restaurant":     "fnb",
    "restoran":       "fnb",
    "cafe":           "fnb",
    "kafe":           "fnb",
    "sopir":          "driver",
    "kurir_motor":    "kurir",
    "satpam":         "security",
    "office_boy":     "kebersihan",
    "office_girl":    "kebersihan",
    "spg":            "retail",
    "kasir":          "retail",
    "operator_mesin": "produksi",
    "staf_gudang":    "gudang",
  },
  employmentType: {
    "full_time":      "full_time",
    "waktu_penuh":   "full_time",
    "permanent":      "full_time",
    "part_time":      "part_time",
    "contract":       "contract",
    "kontrak":        "contract",
    "daily":          "daily",
    "harian":         "daily",
    "freelance":      "freelance",
  },
  salaryPeriod: {
    "per_bulan":      "month",
    "bulanan":        "month",
    "per_hari":       "day",
    "harian":         "day",
    "per_jam":        "hour",
    "per_jam_kerja":  "hour",
  },
};

export const GEMINI_SCHEMA_VERSION = "1.0";
export const GEMINI_PROMPT_VERSION = "1.0";

/**
 * Antarmuka logger minimal untuk modul AI.
 *
 * Sengaja structural — bukan class Logger — supaya src/ai/ tidak terikat
 * pada implementasi logger dan mudah diuji dengan stub. Logger di
 * src/logger.ts memenuhi antarmuka ini.
 */
export interface AiLogger {
  debug(module: string, message: string, meta?: Record<string, unknown>): void;
  info(module: string, message: string, meta?: Record<string, unknown>): void;
  warn(module: string, message: string, meta?: Record<string, unknown>): void;
  error(
    module: string,
    message: string,
    err?: unknown,
    meta?: Record<string, unknown>
  ): void;
}

/** Field yang nilai angkanya berupa number, bukan string. */
export const GEMINI_NUMBER_FIELDS: readonly GeminiFieldKey[] = [
  "salaryMin", "salaryMax",
];
