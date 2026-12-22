/**
 * Field Reconciler — menggabungkan hasil extractor dengan hasil Gemini.
 *
 * Aturan (TDD §6.8, TDD §Phase 5):
 * - Extractor punya nilai, Gemini setuju      → pertahankan nilai extractor.
 * - Extractor null, Gemini punya bukti kuat  → pakai nilai Gemini.
 * - Extractor dan Gemini berbeda             → tandai conflict (tidak overwrite).
 * - Gemini null / tidak valid                → pertahankan hasil extractor.
 *
 * Pengecualian "terbukti salah" (TDD §Phase 5: "hanya field yang kosong
 * atau terbukti salah yang boleh diusulkan"):
 * - Nilai extractor TIDAK didukung teks sumber, sementara nilai Gemini
 *   didukung → nilai extractor dianggap salah, diganti nilai Gemini.
 *   Dicatat di daftar `correctedFields`, BUKAN sebagai conflict.
 * - Selain itu tetap conflict dan tidak ditimpa.
 *
 * Output tetap memakai penamaan ExtractedJob (camelCase). Rename ke
 * snake_case dilakukan satu tempat di orchestrator (ADR-11).
 */

import type { ExtractedJob } from "../extractor.ts";
import type { GeminiExtraction } from "../ai/gemini-types.ts";
import type { ReconciliationResult } from "./extraction-types.ts";
import { isValueSupportedByText } from "../ai/gemini-response-validator.ts";

/** Samakan bentuk nilai sebelum dibandingkan (tanpa tanda baca). */
function normalizeForCompare(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === null || a === undefined) return false;
  if (typeof a === "number" && typeof b === "number") return a === b;
  return normalizeForCompare(a) === normalizeForCompare(b);
}

function display(value: unknown): string {
  if (value === null || value === undefined) return "kosong";
  return String(value);
}

export function reconcileFields(
  extracted: ExtractedJob,
  extraction: GeminiExtraction,
  /** Teks sumber (caption + OCR) — dipakai untuk mendeteksi "terbukti salah". */
  sourceText?: string | null
): ReconciliationResult {
  const job: ExtractedJob = { ...extracted };
  const conflicts: string[] = [];
  const appliedFields: string[] = [];
  const agreedFields: string[] = [];

  const target = job as unknown as Record<string, unknown>;

  for (const [key, field] of Object.entries(extraction.fields)) {
    // Gemini null → pertahankan hasil extractor.
    if (field.value === null || field.value === undefined) continue;

    const current = target[key] ?? null;

    if (current === null || current === undefined) {
      // Extractor kosong, Gemini punya bukti → pakai kandidat Gemini.
      target[key] = field.value;
      appliedFields.push(key);
      continue;
    }

    if (sameValue(current, field.value)) {
      agreedFields.push(key);
      continue;
    }

    // Berbeda. Kalau nilai extractor terbukti salah (tidak ada di sumber)
    // dan nilai Gemini didukung sumber → koreksi, bukan conflict.
    const extractorUnsupported =
      sourceText !== undefined &&
      !isValueSupportedByText(current as string | number | null, sourceText);
    const geminiSupported =
      sourceText === undefined ||
      isValueSupportedByText(field.value as string | number, sourceText);

    if (extractorUnsupported && geminiSupported) {
      target[key] = field.value;
      appliedFields.push(key);
      continue;
    }

    // Berbeda dan tidak bisa dibuktikan salah → conflict, jangan overwrite.
    conflicts.push(
      `${key}: extractor="${display(current)}" vs gemini="${display(field.value)}"`
    );
  }

  return { job, conflicts, appliedFields, agreedFields };
}
