/**
 * Field Reconciler — menggabungkan hasil extractor dengan hasil Gemini.
 *
 * Aturan (TDD §6.8):
 * - Extractor punya nilai, Gemini setuju      → pertahankan nilai extractor.
 * - Extractor null, Gemini punya bukti kuat  → pakai nilai Gemini.
 * - Extractor dan Gemini berbeda             → tandai conflict (tidak overwrite).
 * - Gemini null / tidak valid                → pertahankan hasil extractor.
 *
 * Output tetap memakai penamaan ExtractedJob (camelCase). Rename ke
 * snake_case dilakukan satu tempat di orchestrator (ADR-11).
 */

import type { ExtractedJob } from "../extractor.ts";
import type { GeminiExtraction } from "../ai/gemini-types.ts";
import type { ReconciliationResult } from "./extraction-types.ts";

function sameValue(a: unknown, b: unknown): boolean {
  if (a === null || a === undefined) return false;
  if (typeof a === "number" && typeof b === "number") return a === b;
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

function display(value: unknown): string {
  if (value === null || value === undefined) return "kosong";
  return String(value);
}

export function reconcileFields(
  extracted: ExtractedJob,
  extraction: GeminiExtraction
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

    // Berbeda → conflict, jangan overwrite otomatis.
    conflicts.push(
      `${key}: extractor="${display(current)}" vs gemini="${display(field.value)}"`
    );
  }

  return { job, conflicts, appliedFields, agreedFields };
}
