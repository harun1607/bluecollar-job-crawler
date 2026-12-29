/**
 * Validasi respons Gemini.
 *
 * JSON valid BUKAN berarti isi faktual. Validasi lokal tetap memeriksa
 * bentuk, tipe, enum, panjang, keberadaan evidence, dan apakah nilai
 * benar-benar didukung input (TDD §6.7).
 */

import {
  GEMINI_CONFIDENCES,
  GEMINI_ENUMS,
  GEMINI_ENUM_ALIASES,
  GEMINI_FIELD_KEYS,
  GEMINI_NUMBER_FIELDS,
  GEMINI_SCHEMA_VERSION,
  GEMINI_SOURCES,
} from "./gemini-types.ts";
import type {
  GeminiConfidence,
  GeminiExtraction,
  GeminiFieldKey,
  GeminiFieldSource,
  GeminiFieldValue,
} from "./gemini-types.ts";

export interface GeminiValidationContext {
  telegramText: string | null;
  ocrText:      string | null;
  /** Teks gabungan — dipakai sebagai sumber pendukung terakhir. */
  combinedText?: string | null;
}

export interface GeminiValidationOutcome {
  ok:         boolean;
  extraction: GeminiExtraction | null;
  /** Field yang ditolak karena tidak valid / tidak punya bukti. */
  invalidFields: string[];
  /** Pelanggaran schema/format yang tercatat untuk audit. */
  violations:   string[];
}

/** Batas panjang string per field. */
const MAX_LENGTH: Partial<Record<GeminiFieldKey, number>> = {
  jobTitle: 100,
  companyName: 150,
  locationCity: 100,
  locationProvince: 100,
  salaryText: 200,
  requirements: 500,
  applyContact: 200,
  applicationDeadline: 80,
};

const MAX_SALARY = 100_000_000;

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Pecah teks ternormalisasi menjadi token. */
function tokenize(text: string): string[] {
  return normalizeText(text).split(" ").filter((token) => token !== "");
}

/**
 * Toleransi fuzzy (Tahap D1): berapa banyak token nilai yang ditemukan di
 * sumber.
 *
 * -model sering menulis ulang baris poster (pemisah `;` vs `\n`) dan OCR
 * occasionally salah baca satu kata ("bengalaman" vs "pengalaman"). Pencocokan
 * substring persis menolak nilai yang isinya benar, sehingga field
 * `requirements` — yang paling butuh AI — justru paling sering dibuang.
 *
 * Pencocokan memakai subsequence: token sumber boleh disisipkan di antara
 * token nilai (baris poster disusun ulang), dan token nilai boleh hilang
 * (typo OCR), tapi urutan token nilai harus tetap terjaga supaya dua bagian
 * poster yang tidak berhubungan tidak disambung.
 */
const FUZZY_TOKEN_OVERLAP_THRESHOLD = 0.6;

/** Minimal jumlah token nilai sebelum jalur fuzzy dipakai (lihat isSupported). */
const FUZZY_MIN_TOKENS = 3;

function fuzzyTokenOverlap(value: string, source: string): number {
  const valueTokens = tokenize(value);
  if (valueTokens.length === 0) return 0;

  const sourceTokens = tokenize(source);
  let matched = 0;
  let cursor = 0;
  for (const token of valueTokens) {
    while (cursor < sourceTokens.length && sourceTokens[cursor] !== token) cursor++;
    if (cursor >= sourceTokens.length) break;
    matched++;
    cursor++;
  }
  return matched / valueTokens.length;
}

function digitsOnly(text: string): string {
  return text.replace(/\D+/g, "");
}

/** Buang pagar markdown yang kadang ditambahkan model. */
function stripCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1] : trimmed;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Apakah nilai didukung oleh salah satu sumber teks?
 *
 *Empat jalur, dari yang paling ketat:
 * 1. nilai ada sebagai substring persis di sumber;
 * 2. evidence ada sebagai substring persis di sumber;
 * 3. nilai cocok fuzzy (token overlap ≥ 60 %, urutan token terjaga);
 * 4. evidence cocok fuzzy terhadap sumber.
 *
 * Jalur 3–4 dipakai karena model sering menulis ulang baris poster
 * (pemisah `;` vs baris baru) dan OCR kadang salah baca satu kata.
 * Tanpa keduanya, field `requirements` — yang paling butuh AI — justru
 * paling sering dibuang oleh validator.
 */
function isSupported(
  value: string | number,
  evidence: string | null,
  sources: string[]
): boolean {
  const hasEvidence = evidence !== null && evidence.trim() !== "";

  for (const source of sources) {
    if (!source) continue;
    const normSource = normalizeText(source);
    const normValue  = normalizeText(String(value));

    if (normValue && normSource.includes(normValue)) return true;
    if (hasEvidence && normSource.includes(normalizeText(evidence))) return true;

    if (typeof value === "number") {
      const sourceDigits = digitsOnly(source);
      const valueDigits  = digitsOnly(String(value));
      if (valueDigits && sourceDigits.includes(valueDigits)) return true;
    }
  }

  // ── Toleransi fuzzy ──────────────────────────────────────────────────────
  // Nilai pendek (1–2 token) tetap butuh substring persis: kalau tidak, dua
  // kata yang kebetulan ada di bagian poster berbeda bisa disambung jadi
  // nilai yang sama sekali tidak ada di sumber.
  if (tokenize(String(value)).length >= FUZZY_MIN_TOKENS) {
    for (const source of sources) {
      if (!source) continue;
      if (fuzzyTokenOverlap(String(value), source) >= FUZZY_TOKEN_OVERLAP_THRESHOLD) {
        return true;
      }
    }
  }

  // Evidence adalah kutipan sumber, jadi bisa menopang nilainya. Syaratnya:
  // nilai itu persis sama dengan evidence (D1: "persis pada string evidence")
  // dan evidence-nya cocok fuzzy dengan sumber. Tanpa syarat "persis sama",
  // nilai inferensi model (mis. kategori "konstruksi" dari poster purchasing)
  // ikut diterima karena evidence-nya memang ada di poster.
  if (hasEvidence && normalizeText(String(value)) === normalizeText(evidence)) {
    for (const source of sources) {
      if (!source) continue;
      if (fuzzyTokenOverlap(evidence, source) >= FUZZY_TOKEN_OVERLAP_THRESHOLD) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Samakan bentuk penulisan sebelum dicocokkan ke enum kontrak:
 * "Full Time" / "full-time" / "FULL_TIME" → "full_time".
 */
function normalizeEnumKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s\-/]+/g, "_")
    .replace(/[^a-z0-9&_]/g, "");
}

function coerceEnum<T extends string>(
  raw: unknown,
  allowed: readonly T[],
  aliases?: Record<string, string>
): T | null {
  if (typeof raw !== "string") return null;
  const key = normalizeEnumKey(raw);
  if (key === "") return null;

  const direct = allowed.find((a) => normalizeEnumKey(a) === key);
  if (direct) return direct;

  if (aliases) {
    const alias = aliases[key];
    if (alias) {
      const mapped = allowed.find((a) => normalizeEnumKey(a) === normalizeEnumKey(alias));
      if (mapped) return mapped;
    }
  }
  return null;
}

/** Validasi satu field. Return null kalau field tidak boleh dipakai. */
function validateField(
  key: GeminiFieldKey,
  raw: unknown,
  context: GeminiValidationContext,
  violations: string[]
): GeminiFieldValue | null {
  if (!isPlainObject(raw)) {
    violations.push(`${key}: bentuk field tidak valid.`);
    return null;
  }

  const rawValue = raw["value"];
  const rawEvidence = raw["evidence"];
  const rawSource = raw["source"];
  const rawConfidence = raw["confidence"];

  const evidence =
    typeof rawEvidence === "string" && rawEvidence.trim() !== ""
      ? rawEvidence.trim()
      : null;

  const source: GeminiFieldSource | null =
    coerceEnum(rawSource, GEMINI_SOURCES) ??
    (rawSource === undefined || rawSource === null ? "none" : null);

  const confidence: GeminiConfidence | null =
    coerceEnum(rawConfidence, GEMINI_CONFIDENCES) ??
    (rawConfidence === undefined || rawConfidence === null ? "none" : null);

  if (source === null) {
    violations.push(`${key}: source tidak dikenal.`);
    return null;
  }
  if (confidence === null) {
    violations.push(`${key}: confidence tidak dikenal.`);
    return null;
  }

  // Nilai kosong / null = tidak ada informasi.
  if (rawValue === null || rawValue === undefined || rawValue === "") {
    return { value: null, evidence, source: "none", confidence: "none" };
  }

  let value: string | number;

  if (typeof rawValue === "number") {
    if (!Number.isFinite(rawValue)) {
      violations.push(`${key}: angka tidak valid.`);
      return null;
    }
    value = rawValue;
  } else if (typeof rawValue === "string") {
    value = rawValue.trim();
  } else {
    violations.push(`${key}: tipe nilai tidak didukung.`);
    return null;
  }

  // Field angka: harus angka, dalam batas wajar.
  if (GEMINI_NUMBER_FIELDS.includes(key)) {
    const num = typeof value === "number" ? value : Number(String(value).replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(num) || num <= 0 || num > MAX_SALARY) {
      violations.push(`${key}: nilai angka di luar batas.`);
      return null;
    }
    value = Math.round(num);
  } else if (typeof value === "number") {
    value = String(value);
  }

  // Batas panjang string.
  const maxLength = MAX_LENGTH[key];
  if (maxLength !== undefined && typeof value === "string" && value.length > maxLength) {
    violations.push(`${key}: panjang melebihi ${maxLength} karakter.`);
    return null;
  }

  // Enum wajib sesuai kontrak Bluecollar (alias ejaan lain diterima).
  if (key === "category") {
    const mapped = coerceEnum(value, GEMINI_ENUMS.category, GEMINI_ENUM_ALIASES.category);
    if (!mapped) { violations.push(`${key}: nilai enum tidak dikenal.`); return null; }
    value = mapped;
  } else if (key === "employmentType") {
    const mapped = coerceEnum(value, GEMINI_ENUMS.employmentType, GEMINI_ENUM_ALIASES.employmentType);
    if (!mapped) { violations.push(`${key}: nilai enum tidak dikenal.`); return null; }
    value = mapped;
  } else if (key === "salaryPeriod") {
    const mapped = coerceEnum(value, GEMINI_ENUMS.salaryPeriod, GEMINI_ENUM_ALIASES.salaryPeriod);
    if (!mapped) { violations.push(`${key}: nilai enum tidak dikenal.`); return null; }
    value = mapped;
  }

  // ADR-05: nilai tanpa evidence ditolak.
  if (!evidence) {
    violations.push(`${key}: nilai tanpa evidence ditolak.`);
    return null;
  }

  // source "none" tidak boleh berpasangan dengan nilai.
  if (source === "none") {
    violations.push(`${key}: sumber none tapi nilai terisi.`);
    return null;
  }

  // Nilai harus benar-benar ada di sumber (anti-hallucination).
  const supported = isSupported(value, evidence, [
    context.telegramText ?? "",
    context.ocrText ?? "",
    context.combinedText ?? "",
  ]);
  if (!supported) {
    violations.push(`${key}: nilai tidak didukung sumber.`);
    return null;
  }

  return { value, evidence, source, confidence };
}

/**
 * Apakah nilai ini didukung oleh teks sumber (caption/OCR/combined)?
 *
 * Dipakai juga di luar validasi respons — mis. untuk deciding apakah
 * nilai extractor "terbukti salah" sehingga boleh dikoreksi Gemini
 * (TDD §Phase 5: hanya field kosong atau terbukti salah).
 */
export function isValueSupportedByText(
  value: string | number | null | undefined,
  text: string | null | undefined
): boolean {
  if (value === null || value === undefined) return false;
  const normValue = normalizeText(String(value));
  if (normValue === "") return false;
  const normText = normalizeText(text ?? "");
  if (normText === "") return false;

  if (normText.includes(normValue)) return true;

  if (typeof value === "number") {
    const textDigits = digitsOnly(text ?? "");
    const valueDigits = digitsOnly(String(value));
    if (valueDigits && textDigits.includes(valueDigits)) return true;
  }
  return false;
}

function coerceStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => (typeof item === "string" ? item : String(item)))
    .map((s) => s.trim())
    .filter((s) => s !== "")
    .slice(0, 20);
}

/**
 * Validasi respons mentah Gemini.
 * Field yang tidak valid dibuang, sisanya tetap dipakai.
 */
export function validateGeminiResponse(
  rawText: string,
  context: GeminiValidationContext
): GeminiValidationOutcome {
  const violations: string[] = [];
  const invalidFields: string[] = [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripCodeFence(rawText));
  } catch {
    return {
      ok: false,
      extraction: null,
      invalidFields: [],
      violations: ["Respons bukan JSON valid."],
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      ok: false,
      extraction: null,
      invalidFields: [],
      violations: ["Respons JSON bukan objek."],
    };
  }

  const rawFields = parsed["fields"];
  if (!isPlainObject(rawFields)) {
    return {
      ok: false,
      extraction: null,
      invalidFields: [],
      violations: ["Field 'fields' tidak ditemukan."],
    };
  }

  // Field di luar schema diabaikan, tapi tetap dicatat.
  for (const key of Object.keys(rawFields)) {
    if (!(GEMINI_FIELD_KEYS as readonly string[]).includes(key)) {
      violations.push(`Field di luar schema diabaikan: ${key}.`);
    }
  }

  const fields: Record<string, GeminiFieldValue> = {};
  for (const key of GEMINI_FIELD_KEYS) {
    if (!(key in rawFields)) continue;
    const validated = validateField(key, rawFields[key], context, violations);
    if (validated === null) {
      invalidFields.push(key);
      continue;
    }
    fields[key] = validated;
  }

  const statusRaw = parsed["extraction_status"];
  const extractionStatus =
    statusRaw === "success" || statusRaw === "partial" || statusRaw === "failed"
      ? statusRaw
      : "partial";
  if (statusRaw !== extractionStatus) {
    violations.push(`extraction_status tidak dikenal: ${String(statusRaw)}.`);
  }

  const extraction: GeminiExtraction = {
    schemaVersion:    typeof parsed["schema_version"] === "string"
                        ? parsed["schema_version"]
                        : GEMINI_SCHEMA_VERSION,
    extractionStatus,
    fields,
    conflicts: coerceStringArray(parsed["conflicts"]),
    warnings:  coerceStringArray(parsed["warnings"]),
  };

  return {
    ok: true,
    extraction,
    invalidFields,
    violations,
  };
}
