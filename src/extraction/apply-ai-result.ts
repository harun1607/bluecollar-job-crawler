/**
 * Penerapan hasil Gemini ke hasil ekstraksi.
 *
 * Aturan penting (TDD §5.3, §6.8):
 * - mode `shadow` → hasil final TIDAK berubah; konfliknya tetap dihitung
 *   untuk laporan benchmark.
 * - mode `active` → field kosong diisi dari Gemini, field yang berbeda
 *   ditandai konflik (tidak ditimpa), dan hasilnya dinormalisasi ulang.
 *
 * Konflik dibedakan dua tingkat (T-5): yang blocking (field inti berbeda
 * isi, satuan gaji berbeda, kontak berbeda) menurunkan status ke review;
 * yang kosmetik (beda format nomor, judul superset) hanya dicatat.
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
  blockingConflicts:  string[];
  cosmeticConflicts:  string[];
  appliedFields: string[];
  agreedFields:  string[];
}

/**
 * Apakah konflik Gemini boleh mengubah status final posting.
 *
 * Hanya mode `active` yang boleh mengubah hasil (TDD §6.6): pada mode
 * `shadow`/`disabled` hasil final wajib identik dengan baseline, konflik
 * hanya dicatat di audit JSONL.
 *
 * Hanya konflik BLOCKING yang menurunkan status. Konflik kosmetik tetap
 * masuk laporan tapi tidak menjatuhkan posting ke review.
 */
export function aiConflictsAffectStatus(
  mode: GeminiMode,
  result: { blockingConflicts: string[] }
): boolean {
  return mode === "active" && result.blockingConflicts.length > 0;
}

export function applyAiResult(params: ApplyAiParams): ApplyAiResult {
  const { extracted, normalized, mode, extraction, rawText } = params;

  if (!extraction) {
    return {
      normalized,
      conflicts: [],
      blockingConflicts: [],
      cosmeticConflicts: [],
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
      blockingConflicts: recon.blockingConflicts,
      cosmeticConflicts: recon.cosmeticConflicts,
      appliedFields: recon.appliedFields,
      agreedFields: recon.agreedFields,
    };
  }

  return {
    normalized: normalizeJob(recon.job, rawText),
    conflicts:  recon.conflicts,
    blockingConflicts: recon.blockingConflicts,
    cosmeticConflicts: recon.cosmeticConflicts,
    appliedFields: recon.appliedFields,
    agreedFields: recon.agreedFields,
  };
}
