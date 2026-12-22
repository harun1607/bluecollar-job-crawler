/**
 * Penerapan hasil Gemini ke hasil ekstraksi.
 *
 * Aturan penting (TDD §5.3, §6.8):
 * - mode `shadow` → hasil final TIDAK berubah; konfliknya tetap dihitung
 *   untuk laporan benchmark.
 * - mode `active` → field kosong diisi dari Gemini, field yang berbeda
 *   ditandai konflik (tidak ditimpa), dan hasilnya dinormalisasi ulang.
 */

import { normalizeJob } from "../normalizer.ts";
import type { NormalizedJob } from "../normalizer.ts";
import { reconcileFields } from "./field-reconciler.ts";
import type { ExtractedJob } from "../extractor.ts";
import type { GeminiExtraction, GeminiMode } from "../ai/gemini-types.ts";

export interface ApplyAiParams {
  extracted:  ExtractedJob;
  normalized: NormalizedJob;
  mode:       GeminiMode;
  extraction: GeminiExtraction | null;
  rawText:    string;
}

export interface ApplyAiResult {
  normalized:    NormalizedJob;
  conflicts:     string[];
  appliedFields: string[];
  agreedFields:  string[];
}

export function applyAiResult(params: ApplyAiParams): ApplyAiResult {
  const { extracted, normalized, mode, extraction, rawText } = params;

  if (!extraction) {
    return {
      normalized,
      conflicts: [],
      appliedFields: [],
      agreedFields: [],
    };
  }

  const recon = reconcileFields(extracted, extraction, rawText);

  if (mode !== "active") {
    // Shadow: data final tetap hasil pipeline lama.
    return {
      normalized,
      conflicts: recon.conflicts,
      appliedFields: recon.appliedFields,
      agreedFields: recon.agreedFields,
    };
  }

  return {
    normalized: normalizeJob(recon.job, rawText),
    conflicts:  recon.conflicts,
    appliedFields: recon.appliedFields,
    agreedFields:  recon.agreedFields,
  };
}
